// Document-only context. Original offsets remain untouched. No suggestions
// from this module are used during ordinary webpage matching.
import {spellingDistance} from "./quick-lookup.mjs";
const WORD=/[\p{L}\p{M}][\p{L}\p{M}-]*/gu;
const connector=/^(?:\s|[,;]|\b(?:and|or|possibly|perhaps|others|such|as|also|including)\b)*$/iu;
const tentative=/\b(?:possibly|perhaps)\b/i;
const normal=s=>s.normalize("NFC").replace(/æ/gi,"ae").replace(/œ/gi,"oe").toLowerCase();
const title=s=>s[0].toUpperCase()+s.slice(1).toLowerCase();
const STOP=new Set("and or possibly perhaps others such as also including the this these that of in on with from by genus species fishes fish types".split(" "));
const MAX_SCOPE=850;

export function isSmallCapsWord(word) {
  if (typeof word !== "string" || word.length < 4 || !/^\p{Lu}/u.test(word)) return false;
  const letters = word.match(/\p{L}/gu) || [];
  if (letters.length < 4) return false;
  const upper = letters.filter(ch => ch === ch.toUpperCase() && ch !== ch.toLowerCase()).length;
  return upper >= 2 && (upper === letters.length || upper / letters.length >= 0.6);
}
export function ocrFold(s) {
  return normal(String(s || "").replace(/U/g, "ll"))
    .replace(/^in/, "m")
    .replace(/rn/g, "m")
    .replace(/ri/g, "n")
    .replace(/ji/g, "n")
    .replace(/ii/g, "u")
    .replace(/li/g, "u")
    .replace(/ct/g, "d")
    .replace(/cl/g, "d")
    .replace(/vv/g, "w")
    .replace(/v/g, "u")
    .replace(/c/g, "e")
    .replace(/f/g, "t")
    .replace(/j/g, "i")
    .replace(/l/g, "i");
}

export function createHistoricalPdfMatcher({index,names,find,known}) {
  let byGenus,byEpithet,entriesByEpithet,longGenusByFold;
  function prepare(){
    if(byGenus)return;
    byGenus=new Map();byEpithet=new Map();entriesByEpithet=new Map();longGenusByFold=new Map();
    for(const [name,ids] of names){
      if(!name.includes(" ")){
        if(name.length>=10){
          const validG=ids.filter(id=>index.taxa[id][1]===2);
          if(validG.length){
            const key=ocrFold(name);
            if(!longGenusByFold.has(key))longGenusByFold.set(key,new Set());
            for(const id of validG)longGenusByFold.get(key).add(id);
          }
        }
        continue;
      }
      const [genus,epithet,...rest]=name.split(" ");if(rest.length)continue;
      const valid=ids.filter(id=>index.taxa[id][1]===3);if(!valid.length)continue;
      if(!byGenus.has(genus))byGenus.set(genus,[]);
      byGenus.get(genus).push({name,epithet,ids:valid});
      if(!byEpithet.has(epithet))byEpithet.set(epithet,[]);
      byEpithet.get(epithet).push(...valid);
      if(!entriesByEpithet.has(epithet))entriesByEpithet.set(epithet,[]);entriesByEpithet.get(epithet).push({genus,name,ids:valid});
    }
  }
  function resolveOcrEpithet(genus,rawEpithet,maxDist=1){
    if(!genus||!known(genus)||!rawEpithet||rawEpithet.length<5||STOP.has(normal(rawEpithet)))return null;
    prepare();
    const entries=byGenus.get(genus)||[];
    if(!entries.length)return null;
    const target=ocrFold(rawEpithet);
    if(target.length<5)return null;
    const cap=maxDist>=2&&rawEpithet.length>=8?2:maxDist>=1&&rawEpithet.length>=7?1:0;
    const buckets=[new Map(),new Map(),new Map()];
    for(const entry of entries){
      const foldedEp=ocrFold(entry.epithet);
      if(Math.abs(foldedEp.length-target.length)>cap)continue;
      const d=foldedEp===target?0:cap>0?spellingDistance(target,foldedEp,cap):cap+1;
      if(d<=cap)for(const id of entry.ids)if(!buckets[d].has(id))buckets[d].set(id,index.taxa[id][0]);
    }
    for(let d=0;d<=cap;d++){
      if(!buckets[d].size)continue;
      if(buckets[d].size===1){
        const [id,inferred]=[...buckets[d].entries()][0];
        return {ids:[id],inferred,review:true,method:"ocr-candidate",reason:"OCR candidate: "+inferred};
      }
      return null;
    }
    return null;
  }
  const family=id=>{for(let p=id;p>=0;p=index.taxa[p][2])if(index.taxa[p][1]===1)return p;return -1;};
  function resolve(genus,epithet,ocr){
    const inferred=genus+" "+epithet,ids=find(inferred,3);
    if(ids.length)return {ids,inferred};
    if(!ocr||epithet.length<5)return null;
    prepare();
    const cap=epithet.length<8?1:2,candidates=[];
    for(const entry of byGenus.get(genus)||[]){
      // Bounded edit-distance candidates within the author's genus.
      // Long epithets retain the same-initial guard.
      if(Math.abs(entry.epithet.length-epithet.length)>cap)continue;
      const dist=spellingDistance(epithet,entry.epithet,cap);
      if(dist>0&&dist<=cap)candidates.push({...entry,dist});
    }
    const best=Math.min(...candidates.map(c=>c.dist));
    const winners=candidates.filter(c=>c.dist===best);
    const possible=[...new Set(winners.flatMap(c=>c.ids))];
    if(possible.length)return {ids:possible,inferred,review:true,method:"ocr-candidate",reason:"OCR candidate: "+winners.map(c=>c.name).join(" / ")};
    // Only a unique epithet in the same documented family; not a synonym
    // assertion. Different historical combinations must be examined.
    const families=new Set((names.get(genus)||[]).filter(id=>index.taxa[id][1]===2).map(family).filter(id=>id>=0));
    const related=[...new Set((byEpithet.get(epithet)||[]).filter(id=>families.has(family(id))))];
    if(related.length===1)return {ids:related,inferred,review:true,method:"historical-candidate",reason:"Same epithet in the same family; historical combination not indexed"};
    return null;
  }
  function extend(text,masked,hits,push,options){
    const ocr=options.pdfMode==="ocr";
    const replacePartial=(start,end,ids,inferred,review,reason,method)=>{
      const overlaps=hits.filter(h=>h.start<end&&h.end>start);
      // Never overwrite a confirmed species or an unrelated overlapping name.
      if(overlaps.some(h=>h.start<start||h.end>end||(!h.uncertain&&h.ids.some(id=>index.taxa[id][1]===3))))return false;
      for(const h of overlaps)hits.splice(hits.indexOf(h),1);
      push(start,end,ids,"alternative",{inferred_name:inferred,review,reason,method});return true;
    };
    // Rejoin an exact indexed binomial when OCR inserted punctuation into
    // an uppercase heading. No edit-distance guess is needed.
    for(const m of masked.matchAll(/(?:^|\n)[ \t]*(?:\d{1,4}[.)]\s*)?([A-Z][A-Z-]{3,})[ \t]*[:;][ \t]*([A-Z][A-Z-]{3,})(?=[. ,;\n]|$)/g)){
      const genus=title(m[1]),epithet=normal(m[2]),ids=find(genus+" "+epithet,3);
      const start=m.index+m[0].indexOf(m[1]),end=m.index+m[0].length;
      if(ids.length)replacePartial(start,end,ids,genus+" "+epithet,false,undefined,"ocr-punctuation");
    }
    if(ocr){
      prepare();
      const initial=hits.slice();
      // Candidate binomials at the beginning of a printed synonym/name
      // line, including numbered headings. Limit fuzzy edits to one word.
      // Near an already resolved taxon, allow a slightly noisier genus
      // spelling only when its indexed epithet is exact.
      for(const m of masked.matchAll(/(?:^|\n)[ \t]*(?:\d{1,4}[.)]\s*)?([A-Z][a-zA-Z-]{4,})[ \t]+([a-zA-Z-]{4,})(?=[. ,;\n]|$)/g)){
        const genus=title(m[1]),epithet=normal(m[2]),start=m.index+m[0].indexOf(m[1]),end=m.index+m[0].length;
        if(STOP.has(epithet)||find(genus+" "+epithet,3).length)continue;
        if(hits.some(h=>h.start<end&&h.end>start&&!h.uncertain&&h.ids.some(id=>index.taxa[id][1]===3)))continue;
        if(known(genus)){
          const result=resolve(genus,epithet,true);
          if(result?.review&&result.method==="ocr-candidate")replacePartial(start,end,result.ids,result.inferred,true,result.reason,"ocr-candidate");
          // An OCR-mangled historical genus may itself be an indexed genus synonym.
        }
        const nearby=new Set(initial.filter(h=>!h.uncertain&&Math.abs(h.start-start)<900).flatMap(h=>h.ids));
        const candidates=[];
        for(const entry of entriesByEpithet.get(epithet)||[]){
          if(entry.genus===genus)continue;
          const supported=entry.ids.some(id=>nearby.has(id));
          const cap=supported&&genus.length>=7?3:genus.length>=7?2:1;
          const dist=spellingDistance(genus.toLowerCase(),entry.genus.toLowerCase(),cap);
          if(dist>0&&dist<=cap)candidates.push({...entry,dist,supported});
        }
        if(!candidates.length)continue;
        const minimum=Math.min(...candidates.map(c=>c.dist-(c.supported?1:0)));
        const winners=candidates.filter(c=>c.dist-(c.supported?1:0)===minimum);
        const ids=[...new Set(winners.flatMap(c=>c.ids))];
        if(ids.length<=4)replacePartial(start,end,ids,winners[0].name,true,"OCR genus candidate: "+winners.map(c=>c.name).join(" / "),"ocr-candidate");
      }
    }
    const base=hits.slice().sort((a,b)=>a.start-b.start);
    const overlaps=(s,e)=>hits.some(h=>h.start<e&&h.end>s);
    const anchor=h=>{
      if(h.uncertain&&h.form!=="former-genus")return "";
      const name=h.inferred_name||h.context_genus||h.written;
      const genus=name.split(" ")[0];
      return known(genus)?genus:"";
    };
    prepare();
    // OCR digit "0." for "O." and missing-period "G epithet" using earlier page anchors.
    for(const m of masked.matchAll(/\b0\.\s*([\p{Ll}]{4,})\b/gu)){
      const ep=normal(m[1]), start=m.index, end=m.index+m[0].length;
      if(STOP.has(ep)||overlaps(start,end))continue;
      for(let k=base.length-1;k>=0;k--){
        if(base[k].start>=start)continue;
        const g=anchor(base[k]);
        if(!g||!g.startsWith("O"))continue;
        const direct=find(g+" "+ep,3);
        if(direct.length===1){
          const inferred=index.taxa[direct[0]][0];
          push(start,end,direct,"alternative",{context_genus:g,inferred_name:inferred,review:true,method:"ocr-candidate",reason:"OCR candidate: "+inferred});
          break;
        }
        const ocrRes=resolveOcrEpithet(g,m[1],0);
        if(ocrRes){
          push(start,end,ocrRes.ids,"alternative",{context_genus:g,inferred_name:ocrRes.inferred,review:true,method:"ocr-candidate",reason:ocrRes.reason});
          break;
        }
      }
    }
    for(const m of masked.matchAll(/\b([B-HJ-Z])\s+([a-z]{6,})\b/g)){
      const ep=normal(m[2]), start=m.index, end=m.index+m[0].length;
      if(STOP.has(ep)||overlaps(start,end))continue;
      for(let k=base.length-1;k>=0;k--){
        if(base[k].start>=start)continue;
        const g=anchor(base[k]);
        if(!g||!g.startsWith(m[1]))continue;
        const ocrRes=resolveOcrEpithet(g,m[2],0);
        if(ocrRes){
          push(start,end,ocrRes.ids,"alternative",{context_genus:g,inferred_name:ocrRes.inferred,review:true,method:"ocr-candidate",reason:ocrRes.reason});
        }
        break;
      }
    }
    for(const m of masked.matchAll(/\b([\p{Lu}][\p{L}]{9,})\b/gu)){
      const w=m[1], start=m.index, end=m.index+w.length;
      if(known(w)||known(title(w))||overlaps(start,end))continue;
      const idSet=longGenusByFold.get(ocrFold(w));
      if(idSet?.size===1){
        const gid=[...idSet][0], gName=index.taxa[gid][0];
        push(start,end,[gid],"alternative",{inferred_name:gName,review:true,method:"ocr-candidate",reason:"OCR genus candidate: "+gName});
      }
    }
    // Strong explicit lists: genus (epithets...), genus: epithets, or
    // an established binomial followed immediately by a comma list.
    for(const hit of base){
      const genus=anchor(hit);
      if(!genus)continue;
      const tail=masked.slice(hit.end,hit.end+650);
      const opening=tail.match(/^\s*(?:[?²¹³⁴⁵⁶⁷⁸⁹⁰]|\d{1,2})?\s*([(:]|,)/u);
      const heading=tail.match(/^\s*\n\s*(?:\d{1,3}[.)]\s*)?(?=[a-z])/);
      if(!opening&&!heading)continue;
      const parenthetical=opening?.[1]==="(";
      let limit=parenthetical?tail.indexOf(")",opening[0].length):tail.search(heading?/(?<!\d)[.!?](?:\s|$)|\n\s*\n/:/[.!?](?:\s|$)|\n\s*\n/);
      if(limit<0)limit=tail.length;
      const prefix=(opening||heading)[0].length;
      const segment=tail.slice(prefix,limit);
      if(!segment||segment.includes("\u0000"))continue;
      const parsed=[];let end=0,uncertainPlacement=false;
      for(const item of segment.matchAll(WORD)){
        const gap=segment.slice(end,item.index),ep=item[0];
        if(!connector.test(gap)&&!(heading&&/^\s*\d{1,3}[.)]\s*$/.test(gap)))break;
        if(tentative.test(ep))uncertainPlacement=true;
        end=item.index+ep.length;
        if(STOP.has(normal(ep)))continue;
        if(ep!==normal(ep))break;
        const resolved=resolve(genus,ep,ocr);
        if(!resolved){
          // In a clearly parenthesized list an unmatched OCR token may sit
          // between two valid species; continue only across a comma.
          if(parenthetical&&/^\s*(?:,|and\b|or\b)/i.test(segment.slice(end)))continue;
          break;
        }
        const start=hit.end+prefix+item.index;
        parsed.push({start,end:start+ep.length,resolved,uncertainPlacement});
      }
      if(parsed.length<2)continue; // prohibit incidental lone words after a genus
      for(const item of parsed){
        if(overlaps(item.start,item.end))continue;
        const r=item.resolved;
        push(item.start,item.end,r.ids,"context",{context_genus:genus,inferred_name:r.inferred,
          method:r.method||"genus-list",review:r.review,reason:r.reason,author_tentative:item.uncertainPlacement});
      }
    }
    if(ocr){
      for(const m of masked.matchAll(/\b([A-Z])['’]([a-z]{2,})\b/g)){
        const genus=m[1]+m[2],ids=(names.get(genus)||[]).filter(id=>index.taxa[id][1]===2);
        if(ids.length===1&&!overlaps(m.index,m.index+m[0].length)&&
          /[,(]\s*$/.test(masked.slice(Math.max(0,m.index-6),m.index)))
          push(m.index,m.index+m[0].length,ids,"alternative",{inferred_name:genus,method:"ocr-candidate",review:true,reason:"Possible OCR punctuation in genus"});
      }
    }
    // Repeated bare epithet: require a previous confirmed species mention,
    // within the same local discussion, with no contradictory genus.
    const initial=hits.slice().sort((a,b)=>a.start-b.start);
    const active=new Map();let cursor=0,lastGenus="",lastBoundary=0;
    for(const t of masked.matchAll(WORD)){
      const start=t.index,end=start+t[0].length;
      while(cursor<initial.length&&initial[cursor].start<=start){
        const h=initial[cursor++],genus=anchor(h);
        if(genus&&genus!==lastGenus){active.clear();lastGenus=genus;lastBoundary=h.start;}
        if(genus&&!h.uncertain&&h.ids.length===1&&index.taxa[h.ids[0]][1]===3){
          const ep=(h.inferred_name||"").split(" ")[1];
          if(ep)active.set(ep,{hit:h,genus});
        }
      }
      if(overlaps(start,end)||t[0].length<5||t[0]!==normal(t[0]))continue;
      const established=active.get(t[0]);if(!established)continue;
      const gap=masked.slice(established.hit.end,start);
      if(start-established.hit.end>MAX_SCOPE||start<lastBoundary||/\n\s*\n|\u0000/.test(gap))continue;
      push(start,end,established.hit.ids,"context",{context_genus:established.genus,
        inferred_name:established.genus+" "+t[0],method:"repeated-epithet"});
    }
  }
  return {extend,resolve,resolveOcrEpithet};
}

export function pdfHeadingToken(word,known) {
  return isSmallCapsWord(word)&&known(title(word))?title(word):word;
}
