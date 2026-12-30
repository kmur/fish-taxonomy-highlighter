import {resolveSubgenus,latinEndingForms} from "./subgenus-matcher.mjs";
import {createHistoricalPdfMatcher,pdfHeadingToken,isSmallCapsWord} from "./historical-pdf.mjs";
import {maskNonTaxonText} from "./non-taxon-text.mjs";
import {normalizeMatching} from "./matching-options.mjs";

const WORD = /[\p{L}\p{M}][\p{L}\p{M}-]*/gu;
const UPPER = /^\p{Lu}/u, LOWER = /^\p{Ll}/u;
const QUALIFIERS = new Set(["sp","spec","cf","aff"]);
const STOP = new Set("a an and are as at be but by can do fish fishes for from genus genera good had has have in is it its many may more most new no not of on one or other our same so some species ssp subsp the their them there these they this those to two use very was were what which while will with would year years".split(" "));
const PROSE_NON_EPITHET = new Set("color cross delta east females forms group hybrid major males media minor morph north river south strain types water west white".split(" "));
const QUOTE = /["'“”‘’]/u;
export const INVERTED_ABBR_HINT = /[\p{Ll}]{3,}\s+(?:[\p{Lu}\p{L}'&.-]+\s+){0,3}[\p{Lu}][\p{L}\p{M}]{0,10}\./u;
export const INVERTED_ABBR_LINE = /^\s*(?:["“”„‟'‘’•·▪\-–—*]\s*)?([\p{Ll}][\p{L}\p{M}-]{2,})(?:\s+([\p{Lu}][\p{L}\p{M}'.-]{1,24}(?:\s+(?:&|and|et|de|da|del|di|van|von|le|la)\s+[\p{Lu}][\p{L}\p{M}'.-]{1,24}){0,2}))?\s+([\p{Lu}][\p{L}\p{M}]{0,10})\.(?:\s*(?:\([A-Za-z0-9]{1,4}\)|,\s*\d[\d,\s.–-]*\.?|[.;:])\s*)*$/u;
const NON_GENUS_ABBR = new Set("dr mr mrs ms st mt ave rd blvd ln ct pl hwy fig no vol ed eq pt ch sec inc ltd co corp jr sr jan feb mar apr aug sep sept oct nov dec mon tue wed thu fri sat sun rev prof gen col capt sgt lt gov sen rep pres vs etc".split(" "));

// Pair quotation marks without treating apostrophes embedded in words as quotes.
// Keep the original UTF-16 offsets for webpage ranges and PDF coordinates.
function quotesIn(text) {
  const stack = [], ranges = [];
  for (let i=0;i<text.length;i++) {
    const c=text[i];
    if (!QUOTE.test(c)) continue;
    if ((c==="'" || c==="’") && /[\p{L}\p{N}]/u.test(text[i-1]||"") && /[\p{L}\p{N}]/u.test(text[i+1]||"")) continue;
    const closer = c==="“" ? "”" : c==="‘" ? "’" : c;
    if (stack.length && stack.at(-1).close===c) {
      const start=stack.pop().start;
      ranges.push({start,end:i+1});
    } else if (c!=="”" && c!=="’") {
      // An apostrophe ending a possessive or plural is not an opening quote.
      if (c==="'" && /[\p{L}\p{N}]/u.test(text[i-1]||"")) continue;
      stack.push({start:i,close:closer});
    }
  }
  // Historical text often nests ordinary straight quotation marks inside
  // a quotation using the same marks. Recognize short quoted taxon tokens
  // independently, rather than losing "epithet" inside a long quotation.
  for(const m of text.matchAll(/["'“‘]\s*[\p{L}\p{M}-]+\.?\s*["'”’]/gu)) {
    const start=m.index,end=start+m[0].length;
    if((m[0][0]==="'"||m[0][0]==="‘")&&/[\p{L}\p{N}]/u.test(text[start-1]||""))continue;
    if(!ranges.some(r=>r.start===start&&r.end===end))ranges.push({start,end});
  }
  return ranges.sort((a,b)=>a.start-b.start);
}
function maskQuotes(text, ranges, include) {
  const chars=text.split("");
  if(include)for(let i=0;i<text.length;i++){
    if(!QUOTE.test(text[i]))continue;
    if((text[i]==="'"||text[i]==="’")&&/[\p{L}\p{N}]/u.test(text[i-1]||"")&&/[\p{L}\p{N}]/u.test(text[i+1]||""))continue;
    chars[i]=" ";
  }
  for (const range of ranges) {
    if (include) { chars[range.start]=" "; chars[range.end-1]=" "; }
    else for (let i=range.start;i<range.end;i++) chars[i]="\u0000";
  }
  return chars.join("");
}
const ligatureFold = text => text.replace(/æ/g,"ae").replace(/Æ/g,"Ae").replace(/œ/g,"oe").replace(/Œ/g,"Oe");
const folded = text => typeof text === "string" && text ? ligatureFold(text.normalize("NFC")) : "";
// Damerau-Levenshtein distance with early exit above `cap`.
function editDistance(a,b,cap=2){
  if(Math.abs(a.length-b.length)>cap)return cap+1;
  let prev2=null,prev=Array.from({length:b.length+1},(_,i)=>i);
  for(let i=1;i<=a.length;i++){
    const cur=[i];let best=i;
    for(let j=1;j<=b.length;j++){
      let v=Math.min(prev[j]+1,cur[j-1]+1,prev[j-1]+(a[i-1]===b[j-1]?0:1));
      if(prev2&&i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])v=Math.min(v,prev2[j-2]+1);
      cur.push(v);if(v<best)best=v;
    }
    if(best>cap)return cap+1;
    prev2=prev;prev=cur;
  }
  return prev[b.length];
}
const pairGap = gap => /^\s+$/u.test(gap);
const listGap = gap => /^(?:\s|[,;:/()\-–—]|\b(?:and|or|et)\b|\b[0-9]{2,4}(?:-[0-9]{2,4})?\b|["'“”‘’])+$/iu.test(gap) &&
  /[,;:/()\n]|\b(?:and|or|et)\b/i.test(gap);
const quotedToken = (text, ranges, token) => ranges.some(r => r.start<token.start && r.end>token.end &&
  text.slice(r.start+1,r.end-1).trim()===token.word);

export function createContextScanner({index,names,aliasStatuses,formerGenera,reviewedSpellings=new Map(),alsoSynonymOf=new Map()}) {
  const genera = new Set();
  for (const [name,ids] of names) {
    if (ids.some(id=>index.taxa[id][1]===2)) genera.add(name);
    else if (name.includes(" ") && ids.some(id=>index.taxa[id][1]===3)) genera.add(name.split(" ")[0]);
  }
  const find = (name,rank) => (names.get(folded(name))||[]).filter(id=>index.taxa[id][1]===rank);
  const known = name => genera.has(folded(name));
  const knownHeading = name => known(name) || (names.get(folded(name))||[]).some(id=>index.taxa[id][1]<=1);
  // epithet -> genera with that species name, for an initial with no genus
  // anywhere on the page ("F. gardneri p82"). Built on first use.
  let byEpithet=null;
  function initialOnly(initial,epithet){
    if(!byEpithet){
      byEpithet=new Map();
      for(const [name,ids] of names){
        const parts=name.split(" ");
        if(parts.length!==2||!ids.some(id=>index.taxa[id][1]===3))continue;
        const key=parts[1].toLowerCase(),list=byEpithet.get(key)||[];list.push(parts[0]);byEpithet.set(key,list);
      }
    }
    const a=initial.toLowerCase(),found=new Map();
    for(const g of byEpithet.get(epithet.toLowerCase())||[]){
      if(g.toLowerCase().slice(0,a.length)!==a)continue;
      for(const id of find(g+" "+epithet,3)){const key=index.taxa[id][0];if(!found.has(key))found.set(key,{id,genus:g});}
    }
    if(found.size!==1)return null;
    const [{id}]=found.values(),accepted=index.taxa[id][0];
    return {genus:accepted.split(" ")[0],ids:[id]};
  }
  const familyOf=id=>{for(let p=id;p>=0;p=index.taxa[p][2])if(index.taxa[p][1]===1)return p;return -1;};
  const familyCache=new Map();
  function genusFamilies(genus){
    if(!familyCache.has(genus))familyCache.set(genus,new Set(find(genus,2).map(familyOf).filter(id=>id>=0)));
    return familyCache.get(genus);
  }
  const orderOf=id=>{for(let p=id;p>=0;p=index.taxa[p][2])if(index.taxa[p][1]===0)return p;return -1;};
  const orderCache=new Map();
  function genusOrderOf(genus){
    if(!orderCache.has(genus)){
      const ord=find(genus,2).map(orderOf).find(id=>id>=0);
      orderCache.set(genus,ord??-1);
    }
    return orderCache.get(genus);
  }
  function dominantOrder(genusSet){
    if(genusSet.size<5)return -1;
    const counts=new Map();
    let total=0;
    for(const g of genusSet){
      const ord=genusOrderOf(g);
      if(ord<0)continue;
      total++;
      counts.set(ord,(counts.get(ord)||0)+1);
    }
    if(total<5)return -1;
    let bestOrd=-1,bestCount=0;
    for(const [ord,count] of counts)if(count>bestCount){bestOrd=ord;bestCount=count;}
    return bestCount>=5&&bestCount/total>=0.8?bestOrd:-1;
  }
  let invCache=null;
  function invertedIndex(){
    if(invCache)return invCache;
    const epMap=new Map(), seenTuples=new Set(), genusPrefixes=new Set();
    for(const g of genera){
      const gl=folded(g).toLowerCase();
      for(let k=1;k<=Math.min(12,gl.length);k++)genusPrefixes.add(gl.slice(0,k));
    }
    for(const [name,ids] of names){
      const parts=name.split(" ");
      if(parts.length!==2)continue;
      const wg=parts[0], ep=parts[1].toLowerCase();
      for(const id of ids){
        if(index.taxa[id][1]!==3)continue;
        const ag=index.taxa[id][0].split(" ")[0];
        const key=ep+"|"+wg+"|"+ag+"|"+id;
        if(seenTuples.has(key))continue;
        seenTuples.add(key);
        if(!epMap.has(ep))epMap.set(ep,[]);
        epMap.get(ep).push({writtenGenus:wg,acceptedGenus:ag,id,order:orderOf(id)});
      }
    }
    return invCache={byEpithet:epMap,genusPrefixes};
  }
  function subseqMatch(abbrLower,genus){
    const gl=genus.toLowerCase();
    if(abbrLower.length<2||abbrLower[0]!==gl[0])return false;
    let idx=0;
    for(let i=0;i<gl.length&&idx<abbrLower.length;i++)if(gl[i]===abbrLower[idx])idx++;
    return idx===abbrLower.length;
  }
  function resolveInvertedAbbrev(epNorm,abbrRaw,allPageGenera,pageOrder,indexLineCount){
    const a=folded(abbrRaw).toLowerCase();
    if(!a||STOP.has(epNorm))return null;
    const invIdx=invertedIndex();
    const isKnownPrefix=invIdx.genusPrefixes.has(a);
    const hasCorroboration=allPageGenera.size>0||pageOrder>=0||indexLineCount>=2;
    if(NON_GENUS_ABBR.has(a)&&!hasCorroboration)return null;
    if(a.length===1&&!hasCorroboration)return null;
    if(a.length===2&&a!=="fp"&&!hasCorroboration&&epNorm.length<5)return null;
    const forms=[epNorm,...latinEndingForms(epNorm)];
    const matchPrefix=g=>g.toLowerCase().startsWith(a);
    const matchSubseq=g=>!isKnownPrefix&&a.length>=2&&subseqMatch(a,g);
    const pick=(entries,useAcc,matchFn)=>{
      const matched=entries.filter(e=>matchFn(useAcc?e.acceptedGenus:e.writtenGenus));
      if(!matched.length)return null;
      const byId=new Map();
      for(const e of matched)if(!byId.has(e.id))byId.set(e.id,useAcc?e.acceptedGenus:e.writtenGenus);
      if(byId.size===1){
        const [id,genus]=[...byId.entries()][0];
        const e=matched[0];
        return {ids:[id],genus,onPage:allPageGenera.has(e.writtenGenus)||allPageGenera.has(e.acceptedGenus),orderMatched:pageOrder>=0&&e.order===pageOrder};
      }
      const onPage=matched.filter(e=>allPageGenera.has(e.writtenGenus)||allPageGenera.has(e.acceptedGenus));
      if(onPage.length){
        const pIds=new Map();
        for(const e of onPage)if(!pIds.has(e.id))pIds.set(e.id,useAcc?e.acceptedGenus:e.writtenGenus);
        if(pIds.size===1){
          const [id,genus]=[...pIds.entries()][0];
          return {ids:[id],genus,onPage:true,orderMatched:true};
        }
        return {ids:[...pIds.keys()],genus:"",ambiguous:true,onPage:true,orderMatched:true};
      }
      if(pageOrder>=0){
        const inOrder=matched.filter(e=>e.order===pageOrder);
        if(inOrder.length){
          const oIds=new Map();
          for(const e of inOrder)if(!oIds.has(e.id))oIds.set(e.id,useAcc?e.acceptedGenus:e.writtenGenus);
          if(oIds.size===1){
            const [id,genus]=[...oIds.entries()][0];
            return {ids:[id],genus,onPage:false,orderMatched:true};
          }
          return {ids:[...oIds.keys()],genus:"",ambiguous:true,onPage:false,orderMatched:true};
        }
      }
      return {ids:[...byId.keys()],genus:"",ambiguous:true,onPage:false,orderMatched:false};
    };
    let res=null,ending=false,matchedEpithet=epNorm;
    for(let fi=0;fi<forms.length;fi++){
      const entries=invIdx.byEpithet.get(forms[fi]);
      if(!entries?.length)continue;
      res=pick(entries,false,matchPrefix)||pick(entries,true,matchPrefix)||
        (!isKnownPrefix&&a.length>=2?(pick(entries,false,matchSubseq)||pick(entries,true,matchSubseq)):null);
      if(res){ending=fi>0;matchedEpithet=forms[fi];break;}
    }
    if(!res||res.ids.length>4)return null;
    if(NON_GENUS_ABBR.has(a)&&!res.onPage&&!res.orderMatched&&indexLineCount<3)return null;
    let unanchored=false;
    if(a.length===1&&!res.onPage&&!res.orderMatched){
      if(epNorm.length<5||res.ids.length!==1)return null;
      unanchored=true;
    }
    const review=Boolean(res.ambiguous||ending||unanchored);
    const reason=res.ambiguous?"Ambiguous genus abbreviation":ending?"Possible Latin gender-ending variation":unanchored?"Genus not named on the page":"";
    return {ids:res.ids,genus:res.genus,epithet:matchedEpithet,review,reason};
  }
  function filterGenera(words){
    const out=new Set();
    if(!Array.isArray(words))return [];
    const limit=Math.min(words.length,4000);
    for(let i=0;i<limit;i++){
      const w=folded(words[i]);
      if(!w||!known(w)||geo.has(w))continue;
      out.add(w);
      for(const id of find(w,2))out.add(index.taxa[id][0]);
    }
    return [...out];
  }
  function collectGeneraFromTexts(texts){
    const words=new Set();
    if(!Array.isArray(texts))return [];
    for(const t of texts){
      if(typeof t!=="string"||!t)continue;
      for(const m of t.matchAll(/\b[\p{Lu}][\p{Ll}\p{M}-]{2,}\b/gu)){
        words.add(m[0]);
        if(words.size>=4000)return filterGenera([...words]);
      }
    }
    return filterGenera([...words]);
  }
  function spellingSuggestion(genus,epithet){
    const g=folded(genus), e=folded(epithet).toLowerCase();
    if(!g||!known(g)||e.length<5)return {ids:[],variants:[]};
    const variants=new Set();
    for(let i=1;i<e.length;i++){
      if(e[i]===e[i-1])variants.add(e.slice(0,i)+e.slice(i+1));
      if(/[bcdfglmnprst]/.test(e[i]))variants.add(e.slice(0,i)+e[i]+e.slice(i));
    }
    if(e.includes("colour"))variants.add(e.replace("colour","color"));
    if(e.includes("color"))variants.add(e.replace("color","colour"));
    const found=new Map();
    for(const variant of variants){
      const ids=find(g+" "+variant,3);
      if(ids.length)found.set(g+" "+variant,ids);
    }
    const ids=[...new Set([...found.values()].flat())];
    if(ids.length===1)return {ids,variants:[...found.keys()]};
    if(found.size)return {ids:[],variants:[]};
    return looseSpelling(g,e);
  }
  // Wider spelling help, always a review candidate and only when exactly one
  // species results: one-letter slips within the genus (viridie -> viridis),
  // Latin gender endings including synonyms filed under another genus
  // (Fundulopanchax nigerianus -> Aphyosemion nigerianum, now Fundulopanchax),
  // and subspecies epithets written as species (A. ottogartneri).
  let fuzzy;
  function fuzzyIndex(){
    if(fuzzy)return fuzzy;
    const byGenus=new Map(),byEpithet=new Map();
    for(const [name,ids] of names){
      if(!ids.some(id=>index.taxa[id][1]===3))continue;
      const w=name.split(" ");if(w.length<2||w.length>3)continue;
      if(w.length===2){if(!byGenus.has(w[0]))byGenus.set(w[0],[]);byGenus.get(w[0]).push(name);}
      const e=w.at(-1);if(!byEpithet.has(e))byEpithet.set(e,[]);byEpithet.get(e).push(name);
    }
    return fuzzy={byGenus,byEpithet};
  }
  const acceptedGenus=id=>index.taxa[id][0].split(" ")[0];
  function looseSpelling(genus,epithet){
    const {byGenus,byEpithet}=fuzzyIndex(),found=new Map();
    const add=(name,ids)=>{if(ids.length)found.set(name,ids);};
    if(epithet.length>=6)for(const name of byGenus.get(genus)||[]){
      const e=name.split(" ")[1];if(e!==epithet&&editDistance(e,epithet,1)<=1)add(name,find(name,3));
    }
    for(const form of [epithet,...latinEndingForms(epithet)])for(const name of byEpithet.get(form)||[]){
      if(name===genus+" "+epithet)continue;
      add(name,find(name,3).filter(id=>acceptedGenus(id)===genus));
    }
    const ids=[...new Set([...found.values()].flat())];
    if(ids.length!==1)return {ids:[],variants:[]};
    const variants=[...found.keys()];
    const kind=variants.every(v=>v.split(" ")[0]!==genus)?"combination":"spelling";
    return {ids,variants,kind};
  }
  function familyCombination(genus,epithet){
    const g=folded(genus), e=folded(epithet).toLowerCase();
    if(!g||!known(g)||e.length<6||STOP.has(e)||PROSE_NON_EPITHET.has(e))return {ids:[],variants:[]};
    const fams=genusFamilies(g);
    if(!fams.size)return {ids:[],variants:[]};
    const {byEpithet}=fuzzyIndex();
    for(const phase of [[e],latinEndingForms(e)]){
      const found=new Map();
      for(const form of phase){
        for(const name of byEpithet.get(form)||[]){
          for(const id of find(name,3)){
            if(!fams.has(familyOf(id)))continue;
            if(!found.has(id))found.set(id,index.taxa[id][0]);
          }
        }
      }
      if(found.size===1)return {ids:[...found.keys()],variants:[...found.values()],kind:"combination"};
      if(found.size>1)return {ids:[],variants:[]};
    }
    return {ids:[],variants:[]};
  }
  // Misspelled genus ("Simsonichythys santanae" -> Simpsonichthys): only
  // genera that actually carry this epithet are compared.
  function fuzzyGenus(word,epithet){
    if(word.length<6||epithet.length<5)return null;
    const limit=word.length>=8?2:1,hits=new Map();
    for(const name of fuzzyIndex().byEpithet.get(epithet)||[]){
      const g=name.split(" ")[0];if(name.split(" ").length!==2||g===word)continue;
      if(editDistance(g.toLowerCase(),word.toLowerCase(),limit)<=limit)for(const id of find(name,3))hits.set(id,name);
    }
    return hits.size===1?{ids:[...hits.keys()],name:[...hits.values()][0],genus:[...hits.values()][0].split(" ")[0]}:null;
  }
  const prefixes=new Map();
  for(const genus of genera) for(let n=3;n<=Math.min(6,genus.length);n++) {
    const key=genus.slice(0,n).toLowerCase();
    if(!prefixes.has(key))prefixes.set(key,[]);
    prefixes.get(key).push(genus);
  }
  prefixes.set("fp",genera.has("Fundulopanchax")?["Fundulopanchax"]:[]);
  const geo = new Set([
    "Angola","Argentina","Columbia","Ego","Liza","Lotus","Mars","Media","Morocco",
    "Niger","Oman","Patagonia","Peter","Rita","Satan","Sierra","Ucla","Victor","Yoga","Zeus",
  ]);
  const explicitTaxonContext=(text,start,end)=>/\b(?:genus|genera|taxon|synonym)\s+(?:of\s+)?$/i.test(text.slice(Math.max(0,start-50),start))||/^\s*\(\s*(?:genus|taxon|synonym)\s*\)/i.test(text.slice(end,end+40));
  function catalogueHeadingGenus(line) {
    if (typeof line!=="string") return "";
    const trimmed=line.trim();
    if (!trimmed || trimmed.length>120) return "";
    const m=trimmed.match(/^(?:[|•·▪◦–—\-*.;,\\/]\s*)*(?:(?:\d{1,3}|[A-Za-z])\s*[.),:;]{0,3}\s*)?(?:(?:[Tt]he\s+)?[Gg]enus\s+)?([\p{Lu}][\p{L}\p{M}-]+)(.*)$/u);
    if (!m) return "";
    const rawGenus=m[1], genus=folded(rawGenus), tail=m[2]||"";
    if (!known(genus) || (geo.has(genus) && !/\bgenus\s+/i.test(trimmed))) return "";
    // Reject bare binomial / prose sentences directly after the genus word.
    if (/^\s+[\p{Ll}][\p{L}\p{M}-]{2,}/u.test(tail) && !/^\s+(?:con\.|cont\.|continued)\b/i.test(tail)) return "";
    if (/\b(?:is|are|was|were|has|have|had|the|that|which|from|with|into|found|occurs|described|belongs|includes|comprises|lives|inhabit)\b/i.test(tail)) return "";
    if (tail.trim() && !/^(?:\s*(?:\(\s*con(?:t|tinued)?\.?\s*\)|\(\s*=[^)]+\)|\([^)]*species\)|[:,.;\-–—·]|\bpage\b|\d+))/.test(tail.trim().toLowerCase()) &&
      !/^\s*,\s*[\p{L}&.\s-]{1,40}(?:[.·\s]+\d*)?$/u.test(tail)) {
      const lowerWords=(tail.match(/\b[\p{Ll}]{3,}\b/gu)||[]).length;
      if (lowerWords>=3) return "";
    }
    return genus;
  }
  function headingGenus(text) {
    if (typeof text!=="string" || text.length>300) return "";
    const m=text.trim().match(/^(?:(?:the\s+)?genus\s+)?([\p{Lu}][\p{L}\p{M}-]+)(?:\s*[:.]|\s*)$/u) ||
      text.trim().match(/^(?:the\s+)?genus\s+([\p{Lu}][\p{L}\p{M}-]+)\s*$/iu);
    if (m && known(m[1]) && (!geo.has(folded(m[1]))||/\bgenus\s+/i.test(text))) return folded(m[1]);
    return catalogueHeadingGenus(text);
  }
  function nearestExplicit(text) {
    if(typeof text!=="string") return "";
    const lines=text.split(/\r?\n/);
    for(let i=lines.length-1;i>=0;i--) {
      const cg=catalogueHeadingGenus(lines[i]);
      if(cg) return cg;
    }
    const tokens=[...text.slice(-1200).matchAll(WORD)];
    for(let i=tokens.length-1;i>=0;i--) {
      const word=folded(tokens[i][0]);
      if(known(word)&&!geo.has(word)) return word;
    }
    return "";
  }
  function matchesAbbrev(abbrev,genus) {
    const a=abbrev.toLowerCase();
    if(a==="chrom")return genus==="Chromaphyosemion";
    return genus.toLowerCase().startsWith(a) ||
      (a==="fp" && genus==="Fundulopanchax");
  }
  function abbreviatedCandidates(abbrev, rawEpithet, last, heading, seen) {
    const epithet=folded(rawEpithet);
    if(abbrev.toLowerCase()==="chrom"&&known("Chromaphyosemion"))return {genus:"Chromaphyosemion",ids:find("Chromaphyosemion "+epithet,3)};
    const preferred=[last,heading,...seen.slice().reverse()].filter((g,i,a)=>g&&a.indexOf(g)===i&&matchesAbbrev(abbrev,g));
    // A nearby compatible genus wins: a historical list must not jump to
    // newly accepted genera introduced by earlier synonym resolutions.
    if(preferred.length) {
      const genus=preferred[0], ids=find(genus+" "+epithet,3);
      if(ids.length) return {genus,ids};
      const fallbacks=preferred.slice(1).map(g=>({genus:g,ids:find(g+" "+epithet,3)})).filter(x=>x.ids.length);
      if(fallbacks.length===1) return fallbacks[0];
      if(fallbacks.length>1){
        const union=[...new Set(fallbacks.flatMap(x=>x.ids))];
        return union.length===1?{genus:fallbacks[0].genus,ids:union}:{genus:"",ids:union,ambiguous:true};
      }
      return {genus,ids:[]};
    }
    if(abbrev.length<3 && abbrev.toLowerCase()!=="fp") {
      // No genus on the page fits: an initial whose species name belongs to
      // exactly one fish becomes a review candidate, never a confirmed match.
      const only=abbrev.length===1&&epithet.length>=4?initialOnly(abbrev,epithet):null;
      return only?{...only,unanchored:true}:{genus:"",ids:[]};
    }
    const possible=[];
    const lower=abbrev.toLowerCase();
    for(const genus of prefixes.get(lower)||(abbrev.length>6?[...genera].filter(g=>g.toLowerCase().startsWith(lower)):[])) {
      const ids=find(genus+" "+epithet,3);
      if(ids.length) possible.push({genus,ids});
    }
    const ids=[...new Set(possible.flatMap(p=>p.ids))];
    const canonicalGenus=ids.length===1?index.taxa[ids[0]][0].split(" ")[0]:"";
    return {genus:possible.length===1?possible[0].genus:possible.some(p=>p.genus===canonicalGenus)?canonicalGenus:"",ids,ambiguous:ids.length>1};
  }
  const historicalPdf=createHistoricalPdfMatcher({index,names,find,known});
  function scan(text, settings, incoming={}) {
    const options=normalizeMatching(settings);
    const pdfMode=settings?.pdfMode;
    const historical=options.context&&(pdfMode==="historical"||pdfMode==="ocr");
    if(pdfMode==="strict")options.context=false;
    const ranges=quotesIn(text), nonTaxonMasked=maskNonTaxonText(text);
    // Hobby strain markers between genus and epithet ("Poecilia (g)
    // reticulata" for guppy, "(m)" for molly) are blanked, same length.
    const masked=maskQuotes(nonTaxonMasked,ranges,options.quotes).replace(/(?<=[\p{Lu}][\p{Ll}]+\.?[ \t]*)\([a-z]{1,2}\)(?=[ \t]+[\p{L}])/gu,m=>" ".repeat(m.length));
    const hintText=value=>typeof value==="string" ? maskQuotes(maskNonTaxonText(value),quotesIn(value),options.quotes) : "";
    // A common name hyphen-joined to a genus ("Kribensis-Pelvicachromis
    // pulcher") is split so the genus starts its own token.
    const tokens=[...masked.matchAll(WORD)].flatMap(m=>{
      const word=m[0],whole={word,start:m.index,end:m.index+word.length};
      if(!word.includes("-")||known(word))return [whole];
      const parts=[];let at=m.index;
      for(const part of word.split("-")){if(part)parts.push({word:part,start:at,end:at+part.length});at+=part.length+1;}
      return parts.slice(1).some(p=>UPPER.test(p.word)&&known(p.word))?parts:[whole];
    });
    // Genera already named on the page (earlier blocks, the page title) are
    // fallbacks for abbreviations such as "N. rachovii" when the nearest
    // genus does not fit the initial (Wikispecies: a subgenus list sits
    // between "Genus: Nothobranchius" and the species list).
    const titleGenus=(()=>{const m=String(incoming.pageTitle||"").match(/^\s*([\p{Lu}][\p{L}\p{M}-]+)/u);return m&&known(m[1])&&!geo.has(m[1])?m[1]:"";})();
    const seen=options.context?[...new Set([titleGenus,...(Array.isArray(incoming.pageGenera)?incoming.pageGenera:[])].filter(g=>typeof g==="string"&&known(g)))]:[];
    const hits=[],blockedBareEpithets=new Set();
    let heading=options.context ? (headingGenus(hintText(incoming.headingText))|| (known(incoming.headingGenus)?incoming.headingGenus:"")) : "";
    let last=options.context ? (nearestExplicit(hintText(incoming.previousText))|| (known(incoming.genus)?incoming.genus:"")) : "";
    let lastAt=last?0:-Infinity, listEnd=last?0:-Infinity;
    let previousSpecies=false;
    const headingPositions=new Map();
    for(const m of masked.matchAll(/(?:^|\n)[ \t]*(?:the\s+)?genus\s+([\p{Lu}][\p{L}\p{M}-]+)/giu)) {
      if(known(m[1])) headingPositions.set(m.index+m[0].lastIndexOf(m[1]),m[1]);
    }
    // Separator rows ("BER / Aphyosemion / bertholdi") only on short lines,
    // so slashes in ordinary prose keep their usual meaning.
    const shortRow=at=>{const from=text.lastIndexOf("\n",at)+1,to=text.indexOf("\n",at);return (to<0?text.length:to)-from<=160;};
    const markGenus=(genus,at) => {
      if(!genus) return;
      last=genus;lastAt=at;if(!seen.includes(genus))seen.push(genus);
    };
    function push(start,end,ids,form,details={}) {
      if(!ids.length) return;
      // Include a balanced quote adjacent to the name but never extend into
      // an entire quoted paragraph. Original spelling remains unchanged.
      if(options.quotes) {
        for(const r of ranges) {
          if(r.start===start-1 && r.end<=end+1) start=r.start;
          if(r.end===end+1 && r.start>=start-1) end=r.end;
        }
      }
      const inferred=details.inferred_name;
      const written=text.slice(start,end);
      const alias=ids.length===1 && inferred && index.taxa[ids[0]][0]!==inferred
        ? aliasStatuses.get(inferred+"|"+ids[0])||"synonym" : undefined;
      const spelling=reviewedSpellings.get(inferred);
      let historical="";
      if(spelling&&ids.length===1){
        const candidate=spelling.split(" ")[0]+" "+index.taxa[ids[0]][0].split(" ").slice(1).join(" ");
        if(candidate!==index.taxa[ids[0]][0]&&find(candidate,3).includes(ids[0]))historical=candidate;
      }
      const quoted=ranges.some(r=>r.start<end&&r.end>start);
      const others=ids.length===1&&inferred===index.taxa[ids[0]][0]?alsoSynonymOf.get(inferred):undefined;
      hits.push({start,end,written,ids,form,uncertain:Boolean(details.review||ids.length>1||ids.some(id=>(index.taxa[id][3]&1)&&index.taxa[id][1]!==3)),
        alias_status:alias,...(spelling?{spelling_variant:spelling}:{}),...(historical?{historical_combination:historical}:{}),...(details.context_genus?{context_genus:details.context_genus}:{}),
        ...(inferred?{inferred_name:inferred}:{}),...(quoted?{quoted:true}:{}),...(others?{also_synonym_of:others}:{}),
        ...(details.reason?{review_reason:details.reason}:{}),...(details.method?{match_method:details.method}:{}),...(details.author_tentative?{author_tentative:true}:{})});
    }
    for(let i=0;i<tokens.length;i++) {
      const t=tokens[i], word=historical?pdfHeadingToken(t.word,knownHeading):t.word;
      if(headingPositions.has(t.start)&&options.context) heading=headingPositions.get(t.start);
      // A lower-case initial is only meaningful with an established compatible genus.
      const contextualInitial=word.length===1&&LOWER.test(word)&&masked[t.end]==="."&&[last,heading,...seen].some(g=>g&&matchesAbbrev(word,g));
      const explicit=UPPER.test(word)||contextualInitial;
      let used=false;
      // A name in capitals ("NOTHOBRANCHIUS RACHOVII"), as in some listing
      // titles: a review candidate only. Three-letter codes stay separate.
      if(!(historical&&word!==t.word)&&/^\p{Lu}{5,}$/u.test(t.word)&&tokens[i+1]&&/^\p{Lu}{4,}$/u.test(tokens[i+1].word)&&pairGap(masked.slice(t.end,tokens[i+1].start))){
        const genus=t.word[0]+t.word.slice(1).toLowerCase(),ep=tokens[i+1].word.toLowerCase();
        const ids=known(genus)&&!STOP.has(ep)?find(genus+" "+ep,3):[];
        if(ids.length&&ids.length<=3){
          push(t.start,tokens[i+1].end,ids,"alternative",{inferred_name:genus+" "+ep,review:true,reason:"Name written in capitals"});
          markGenus(genus,tokens[i+1].end);listEnd=tokens[i+1].end;i++;continue;
        }
      }
      if(explicit) {
        // Genus abbreviations can be multi-letter, or a quoted initial.
        // Genus abbreviations of any length ("Aphyo.", "Epiplat.", "Fundulop."),
        // with or without a space before the epithet.
        const abbr=masked[t.end]==="." && !known(word) && (word.length<=6 || (word.length<=12 && [...genera].some(g=>g.startsWith(word))));
        let genusEnd=t.end+(abbr?1:0), j=i+1, alternate="";
        // A parenthesized subgenus is part of the scientific name, not
        // a second independent genus mention. Do not absorb other lists,
        // authorities or unrelated parentheses.
        const sub=masked.slice(genusEnd,genusEnd+180).match(/^\s*\(\s*([\p{Lu}][\p{L}\p{M}-]+)\s*\)\s+([\p{Ll}][\p{L}\p{M}-]+)/u);
        if(sub&&known(sub[1])&&!STOP.has(sub[2])&&(!abbr?known(word):true)){
          const preferred=abbr?[...new Set([last,heading,...seen.slice().reverse()].filter(g=>g&&matchesAbbrev(word,g)))]:[];
          const subFam=genusFamilies(sub[1]);
          const famPreferred=preferred.filter(g=>[...genusFamilies(g)].some(f=>subFam.has(f)));
          const parents=abbr?(famPreferred.length?[famPreferred[0]]:[...genera].filter(g=>matchesAbbrev(word,g))):[word];
          const result=resolveSubgenus({parents,subgenus:sub[1],epithet:sub[2],find:name=>find(name,3),genusFamilies});
          if(result){
            let end=genusEnd+sub[0].length;
            const next=tokens[j+2];
            // Preserve an explicit repeated subspecies epithet at species rank.
            if(next&&next.word===sub[2]&&pairGap(masked.slice(end,next.start)))end=next.end;
            push(t.start,end,result.ids,abbr?"abbreviation":"alternative",{inferred_name:result.inferred,context_genus:abbr?result.genus:undefined,
              review:result.review,reason:result.reason,method:"parenthesized-subgenus"});
            markGenus(result.genus,end);listEnd=end;previousSpecies=true;
            while(i+1<tokens.length&&tokens[i+1].end<=end)i++;
            continue;
          }
          // An unresolved subgenus is not an ordinary genus-led epithet list.
          if(tokens[j+1])blockedBareEpithets.add(tokens[j+1].start);
        }
        // Abbreviated or uncertain subgenus, possibly in a separator row:
        // "Aphyosemion (Scr.) bertholdi", "BER / Aphyosemion / (Scr.) / bertholdi",
        // "Epiplatys (Ep.?) ansorgii", "A. (Arch.) guineense". The abbreviation
        // resolves from the bundled taxonomy: the parent itself (nominotypical,
        // "(A.)" under Aphyosemion), else a genus of the same family with that
        // prefix ("Scr." -> Scriptaphyosemion). An abbreviation that is not a
        // genus (e.g. "Mes.") is ignored and genus + epithet is matched. More
        // than one resulting taxon goes to review.
        const subAbbr=!(sub&&known(sub[1]))&&masked.slice(genusEnd,genusEnd+70).match(/^(\s*(?:[/|]\s*)?)\(\s*([\p{Lu}][\p{L}\p{M}]{0,15})[\s.?]{0,4}\)(\s*(?:[/|]\s*)?)([\p{Ll}][\p{L}\p{M}-]+)/u);
        if(subAbbr&&!STOP.has(subAbbr[4])&&(abbr||known(word))&&(!/[/|]/.test(subAbbr[1]+subAbbr[3])||shortRow(t.start))){
          const preferred=abbr?[...new Set([last,heading,...seen.slice().reverse()].filter(g=>g&&matchesAbbrev(word,g)))]:[word];
          const a=subAbbr[2],epithet=subAbbr[4];
          let matchedSubAbbr=false;
          for(const parent of preferred){
            const families=genusFamilies(parent);
            const expansions=known(a)?[a]:parent.toLowerCase().startsWith(a.toLowerCase())?[parent]:
              [...genera].filter(g=>g!==parent&&matchesAbbrev(a,g)&&[...genusFamilies(g)].some(f=>families.has(f)));
            const ids=[...new Set([...expansions,parent].flatMap(g=>find(g+" "+epithet,3)))];
            if(ids.length){
              const end=genusEnd+subAbbr[0].length;
              const sg=expansions.length===1&&find(expansions[0]+" "+epithet,3).length?expansions[0]:parent;
              push(t.start,end,ids,abbr?"abbreviation":"alternative",{inferred_name:sg+" "+epithet,context_genus:abbr?parent:undefined,
                review:ids.length>1,reason:ids.length>1?"Ambiguous subgenus abbreviation":undefined,method:"abbreviated-subgenus"});
              markGenus(parent,end);listEnd=end;previousSpecies=true;
              while(i+1<tokens.length&&tokens[i+1].end<=end)i++;
              matchedSubAbbr=true;
              break;
            }
          }
          if(matchedSubAbbr)continue;
        }
        const parenthetical=masked.slice(genusEnd).match(/^\s*\(\s*=\s*([\p{Lu}][\p{L}\p{M}-]+)\s*\)\s*/u);
        if(parenthetical&&known(parenthetical[1])) {
          alternate=parenthetical[1];
          genusEnd+=parenthetical[0].length;
          if(tokens[j]?.word===alternate)j++;
        }
        let qualified=false, cursor=genusEnd;
        while(j<tokens.length && QUALIFIERS.has(tokens[j].word) && masked[tokens[j].end]==="." &&
          (cursor===tokens[j].start||pairGap(masked.slice(cursor,tokens[j].start)))) {
          qualified=true;cursor=tokens[j].end+1;j++;
        }
        const originalEp=tokens[j];
        const foldedWord=folded(word);
        const ep=historical&&word!==t.word&&originalEp&&isSmallCapsWord(originalEp.word)&&find(foldedWord+" "+folded(originalEp.word).toLowerCase(),3).length
          ?{...originalEp,word:originalEp.word.toLowerCase()}:originalEp;
        const epFolded=ep?folded(ep.word):"";
        if(ep&&LOWER.test(ep.word)&&!STOP.has(epFolded)&&(cursor===ep.start||pairGap(masked.slice(cursor,ep.start))||
          (/^\s*[/|]\s*$/.test(masked.slice(cursor,ep.start))&&shortRow(t.start)))) {
          let resolution=abbr?abbreviatedCandidates(word,epFolded,last,heading,seen):{genus:foldedWord,ids:find(foldedWord+" "+epFolded,3)};
          let ids=resolution.ids, genus=resolution.genus;
          let spellingReview=null, synonymGenusResolved=false;
          const lookupGenus=abbr?genus:foldedWord;
          if(!ids.length&&lookupGenus&&(abbr||pdfMode!=="ocr")){
            const gIds=find(lookupGenus,2);
            if(gIds.length===1&&index.taxa[gIds[0]][0]!==lookupGenus&&!(formerGenera.get(lookupGenus)?.size>1)){
              const accGenus=index.taxa[gIds[0]][0];
              const epLower=epFolded.toLowerCase();
              const exactIds=find(accGenus+" "+epLower,3);
              if(exactIds.length){
                ids=exactIds;genus=accGenus;synonymGenusResolved=true;
              }else{
                const formHits=new Map();
                for(const form of latinEndingForms(epLower)){
                  for(const id of find(accGenus+" "+form,3))formHits.set(id,accGenus+" "+form);
                }
                if(formHits.size===1){
                  const [[singleId,variant]]=[...formHits.entries()];
                  ids=[singleId];genus=accGenus;synonymGenusResolved=true;
                  spellingReview={ids:[singleId],variants:[variant],kind:"combination"};
                }
              }
            }
          }
          if(!ids.length&&!abbr&&!known(foldedWord)){
            const fixed=fuzzyGenus(foldedWord,epFolded);
            if(fixed){ids=fixed.ids;genus=fixed.genus;spellingReview={ids:fixed.ids,variants:[fixed.name]};}
          }
          if(!ids.length&&genus&&(known(genus)||abbr)){
            spellingReview=spellingSuggestion(genus,epFolded);
            if(spellingReview.ids.length)ids=spellingReview.ids;
          }
          if(!ids.length&&!resolution.ambiguous&&genus&&known(genus)){
            const famCombo=familyCombination(genus,epFolded);
            if(famCombo.ids.length){ids=famCombo.ids;spellingReview=famCombo;}
          }
          if(!ids.length&&historical&&genus&&(known(genus)||abbr)){
            const ocrEp=historicalPdf.resolveOcrEpithet(genus,ep.word,abbr?2:1);
            if(ocrEp?.ids?.length){
              ids=ocrEp.ids;
              spellingReview={ids:ocrEp.ids,variants:[ocrEp.inferred],kind:"ocr",reason:ocrEp.reason,method:ocrEp.method};
            }
          }
          if(alternate) ids=[...new Set([...ids,...find(folded(alternate)+" "+epFolded,3)])];
          if(ids.length) {
            let end=ep.end, reason=qualified?"Qualified name":resolution.ambiguous?"Ambiguous genus abbreviation":resolution.unanchored?"Genus not named on the page":"",review=qualified||resolution.ambiguous||resolution.unanchored;
            if(spellingReview?.ids.length){
              review=true;
              reason=spellingReview.kind==="ocr"
                ?spellingReview.reason
                :spellingReview.kind==="combination"
                  ?"Possible genus combination (indexed as "+spellingReview.variants.join(" / ")+")"
                  :"Possible spelling variant of "+spellingReview.variants.join(" / ");
            }
            const rawNext=tokens[j+1];
            const next=historical&&word!==t.word&&rawNext&&isSmallCapsWord(rawNext.word)&&
              ((genus&&find(genus+" "+folded(rawNext.word).toLowerCase(),3).length)||(ids.length===1&&find(acceptedGenus(ids[0])+" "+folded(rawNext.word).toLowerCase(),3).length))
              ?{...rawNext,word:rawNext.word.toLowerCase()}:rawNext;
            const nextFolded=next?folded(next.word):"";
            // Three-part historical combinations must not silently reduce
            // to the middle species. Check a second indexed epithet or a
            // Latin-looking token following a quoted middle epithet.
            if(next&&LOWER.test(next.word)&&!STOP.has(nextFolded)&&pairGap(masked.slice(ep.end,next.start))) {
              const trinomialGenera=[...new Set([genus,...(ids.length===1?[acceptedGenus(ids[0])]:[])].filter(Boolean))];
              let second=[...new Set(trinomialGenera.flatMap(g=>find(g+" "+nextFolded,3)))];
              if(!second.length){
                const forms=latinEndingForms(nextFolded);
                second=[...new Set(trinomialGenera.flatMap(g=>forms.flatMap(f=>find(g+" "+f,3))))];
              }
              const middleQuoted=quotedToken(text,ranges,ep);
              const latinLike=middleQuoted&&nextFolded.length>=5&&/(?:us|um|is|ii|ae|ensis|i|a)$/u.test(nextFolded);
              if(second.length||nextFolded===epFolded||latinLike) {
                end=next.end;j++;
                if(nextFolded!==epFolded) {
                  const merged=[...new Set([...ids,...second])];
                  ids=merged;
                  if(merged.length>1||!second.length){
                    review=true;reason="Historical three-part name; check taxon";
                  }
                }
              }
            }
            const inferred=(genus||foldedWord)+" "+epFolded;
            const form=abbr?"abbreviation":!synonymGenusResolved&&ids.length===1&&index.taxa[ids[0]][0]===inferred?"accepted":"alternative";
            push(t.start,end,ids,form,{inferred_name:inferred,context_genus:abbr?genus:undefined,review,reason,
              ...(spellingReview?.method?{method:spellingReview.method}:{})});
            markGenus(genus||foldedWord,end);listEnd=end;previousSpecies=true;i=j;used=true;
          }
        }
        // Capitalised epithet ("Geophagus Altifrons", "Simsonichythys Santanae"):
        // accepted when the lower-case name exists; a misspelled genus is a
        // review candidate.
        if(!used&&ep&&UPPER.test(ep.word)&&ep.word.length>=4&&!known(ep.word)&&(cursor===ep.start||pairGap(masked.slice(cursor,ep.start)))){
          const lower=ep.word[0].toLowerCase()+ep.word.slice(1);
          if(!STOP.has(lower)&&LOWER.test(lower)){
            let ids=known(word)?find(word+" "+lower,3):[],genus=word,review=false,reason="";
            if(!ids.length&&!known(word)&&!abbr){const fixed=fuzzyGenus(word,lower);if(fixed){ids=fixed.ids;genus=fixed.genus;review=true;reason="Possible spelling variant of "+fixed.name;}}
            // Several candidates (a synonym shared by two species, as with
            // "Nothobranchius Eggersi") become a review entry.
            if(ids.length>=1&&ids.length<=3){
              push(t.start,ep.end,ids,"alternative",{inferred_name:genus+" "+lower,review:review||ids.length>1,reason});
              markGenus(genus,ep.end);listEnd=ep.end;previousSpecies=true;i=j;continue;
            }
          }
        }
        if(used) continue;
        const wordFolded=folded(word);
        let ids=(names.get(wordFolded)||[]).filter(id=>index.taxa[id][1]<3);
        let famRepaired="";
        if(!ids.length&&historical&&/^\p{Lu}[\p{Ll}]{3,}idee?$/u.test(wordFolded)){
          const fam=wordFolded.replace(/idee?$/,"idae");
          const fIds=(names.get(fam)||[]).filter(id=>index.taxa[id][1]===1);
          if(fIds.length===1){ids=fIds;famRepaired=fam;}
        }
        const related=formerGenera.get(wordFolded);
        const scientificContext=!geo.has(wordFolded)||explicitTaxonContext(text,t.start,t.end);
        const inPostTaxonLocalityQuote=(()=>{
          const prevHit=hits.at(-1);
          if(!prevHit)return false;
          const qRange=ranges.find(r=>r.start<t.start&&r.end>t.end&&r.start>=prevHit.end);
          if(!qRange)return false;
          const between=text.slice(prevHit.end,qRange.start);
          if(between.includes("\n"))return false;
          return /^\s+(?:(?:sp|spec|spp|cf|aff|ssp|subsp)\.\s+)*$/i.test(between);
        })();
        if(!inPostTaxonLocalityQuote&&scientificContext&&(ids.length||related?.size>1)) {
          const chosen=related?.size>1?[...related].sort((a,b)=>index.taxa[a][0].localeCompare(index.taxa[b][0])):ids;
          push(t.start,t.end,chosen,related?.size>1?"former-genus":famRepaired?"alternative":chosen.length===1&&index.taxa[chosen[0]][0]===wordFolded?"accepted":"alternative",
            {inferred_name:famRepaired||wordFolded,review:related?.size>1||Boolean(famRepaired),...(famRepaired?{method:"ocr-candidate",reason:"OCR ligature variant of "+famRepaired}:{})});
          if(known(wordFolded)){markGenus(wordFolded,t.end);listEnd=t.end;previousSpecies=false;}
        } else if (!inPostTaxonLocalityQuote&&word.includes("-")) {
          const hy = /^([A-Z][a-z]{2,})-([A-ZÄÖÜ][a-zäöüß]{2,})$/u.exec(word);
          const prefix = hy?.[1] || "";
          if (prefix && known(prefix) && !geo.has(prefix)) {
            const gIds = (names.get(prefix) || []).filter(id => index.taxa[id][1] === 2);
            if (gIds.length) {
              const pEnd = t.start + prefix.length;
              push(t.start, pEnd, gIds, gIds.length === 1 && index.taxa[gIds[0]][0] === prefix ? "accepted" : "alternative", { inferred_name: prefix });
              markGenus(prefix, pEnd); listEnd = pEnd; previousSpecies = false;
            }
          }
        }
        continue;
      }
      if(!options.context||blockedBareEpithets.has(t.start)) continue;
      const wordFolded=folded(word);
      const wordLower=wordFolded.toLowerCase();
      if(!LOWER.test(word)||wordLower.length<3||STOP.has(wordLower)||QUALIFIERS.has(wordLower)) continue;
      const context=last&&t.start-lastAt<=1200?last:heading;
      if(!context) continue;
      let gap=Number.isFinite(listEnd)&&t.start-listEnd<=100?text.slice(listEnd,t.start):"";
      if(Number.isFinite(listEnd)&&nonTaxonMasked.slice(listEnd,t.start).includes("\u0000"))continue;
      if(!options.quotes&&Number.isFinite(listEnd)){
        gap=gap.replace(/["'“‘]\s*[\p{L}\p{M}-]+\.?\s*["'”’]/gu," ");
      }
      const localList=Number.isFinite(listEnd)&&t.start-listEnd<=100&&listGap(gap);
      const strongQuote=options.quotes&&quotedToken(text,ranges,t);
      // A section heading can seed a list at a new line or block, not arbitrary
      // prose. Unquoted words after an explicit species require list punctuation.
      const following=tokens[i+1];
      const atListStart=i===0&&(incoming.listStart===true||
        (Boolean(heading)&&following&&listGap(text.slice(t.end,following.start))));
      const inlineList=!previousSpecies&&Number.isFinite(listEnd)&&t.start-listEnd<=35&&/^\s*[:(]\s*$/.test(text.slice(listEnd,t.start));
      if(!localList&&!strongQuote&&!atListStart&&!inlineList)continue;
      let ids=find(context+" "+wordLower,3);
      const spelling=ids.length?null:spellingSuggestion(context,wordLower);
      if(!ids.length)ids=spelling.ids;
      if(!ids.length)continue;
      push(t.start,t.end,ids,"context",{context_genus:context,inferred_name:context+" "+wordLower,
        ...(spelling?{review:true,reason:"Possible spelling variant of "+spelling.variants.join(" / ")}:{})});
      listEnd=t.end;previousSpecies=true;lastAt=t.end;
    }
    // Structured genus-led numbered/bulleted catalogues and alphabetical back
    // indexes ("abbreviata (Polycentropsis), 100.", "„ bicolor, 9.").
    let catalogueGenus="", catalogueLastNumber=0;
    if(options.context){
      const allPageGenera=new Set(seen);
      if(Array.isArray(incoming.allPageGenera)){
        for(const rawG of incoming.allPageGenera){
          const g=folded(rawG);
          if(g&&known(g)&&!geo.has(g))allPageGenera.add(g);
        }
      }
      let pageOrderCache;
      const getPageOrder=()=>pageOrderCache!==undefined?pageOrderCache:(pageOrderCache=dominantOrder(allPageGenera));
      let invLineCountCache;
      const getInvLineCount=()=>{
        if(invLineCountCache!==undefined)return invLineCountCache;
        let c=0;
        for(const ln of masked.split("\n"))if(INVERTED_ABBR_LINE.test(ln))c++;
        return invLineCountCache=Math.max(c,Number(incoming.invertedBlockCount)||0);
      };
      let pending=incoming.catalogue?.genus&&known(incoming.catalogue.genus)?{...incoming.catalogue}:null;
      let blankRun=0, lastUnrecognizedHeading="", potentialHeading="", unanchoredRun=[], indexEpithet="";
      const runningHeader=/^\s*(?:systematic\s+index\.?|i\s*n\s*d\s*e\s*x\.?|page|[ivxlcdm]+|\d{1,4}(?:\s*,\s*\d{1,4})+\.?)\s*$/i;
      const proseVerbTail=/^\s+(?:is|are|was|were|has|have|had|can|may|will|would|could|should|do|does|did|in|on|at|to|for|of|with|from|by|as|or|and|the|that|which|being|found|occurs|rivers?|streams?|lakes?|mentioned)\b/i;
      const itemRegex=historical
        ?/^\s*(?:(\d{1,3})(?!\+)\s*[.,:;)-]{1,2}|[.,;•·▪\-–—=»›\\/|]|(?:[A-Za-z]\d{1,2}|\d{1,2}[A-Za-z+]|[IlL]{1,2}|[A-Za-z]{1,2})[.,:;)+-]{1,2})\s*[‘'“"–—-]?([\p{L}\p{M}][\p{L}\p{M}-]{2,})(.*)$/u
        :/^\s*(?:(\d{1,3})\s*[.),:;]|[-•·▪◦*–—])\s+([\p{L}\p{M}][\p{L}\p{M}-]{2,})(.*)$/u;
      const overlapsExisting=(s,e)=>hits.some(h=>h.start<e&&h.end>s);
      const hasSpeciesOverlap=(s,e)=>hits.some(h=>h.start<e&&h.end>s&&h.ids.some(id=>index.taxa[id][1]===3));
      const replaceGenusOnlyOverlaps=(s,e)=>{
        for(let k=hits.length-1;k>=0;k--){
          const h=hits[k];
          if(h.start<e&&h.end>s&&h.ids.every(id=>index.taxa[id][1]<3))hits.splice(k,1);
        }
      };
      const repairHistoricalGenus=raw=>{
        const g=folded(raw);
        if(known(g)&&!geo.has(g))return {genus:g,repaired:false};
        if(!historical||g.length<5)return null;
        const found=new Set();
        const tryAll=(re,rep)=>{for(const m of g.matchAll(new RegExp(re.source,"g"))){const c=g.slice(0,m.index)+rep+g.slice(m.index+m[0].length);if(known(c)&&!geo.has(c))found.add(c);}};
        tryAll(/ee/,"oe");tryAll(/ee/,"ae");tryAll(/e/,"ae");tryAll(/e/,"oe");tryAll(/a/,"ae");
        if(found.size===1)return {genus:[...found][0],repaired:true};
        return null;
      };
      const repairHistoricalEpithet=(genus,epNorm)=>{
        if(!historical||epNorm.length<4)return null;
        const cands=[];
        if(epNorm.endsWith("e"))cands.push(epNorm.slice(0,-1)+"ae");
        if(epNorm.startsWith("z"))cands.push("ae"+epNorm.slice(1));
        for(const [re,rep] of [[/ee/g,"ae"],[/ee/g,"oe"],[/e/g,"ae"],[/e/g,"oe"]]){
          for(const m of epNorm.matchAll(re))cands.push(epNorm.slice(0,m.index)+rep+epNorm.slice(m.index+m[0].length));
        }
        for(const cand of cands){
          const ids=find(genus+" "+cand,3);
          if(ids.length)return {ids,epithet:cand,review:true,reason:"OCR ligature variant of "+genus+" "+cand};
        }
        return null;
      };
      const resolveCataloguePair=(genus,epNorm,repairedGenus)=>{
        let ids=find(genus+" "+epNorm,3),review=Boolean(repairedGenus),reason=repairedGenus?"OCR ligature variant in genus "+genus:"",method="",epithet=epNorm;
        if(!ids.length){
          const sp=spellingSuggestion(genus,epNorm);
          if(sp.ids.length){ids=sp.ids;review=true;reason="Possible spelling variant of "+sp.variants.join(" / ");}
        }
        if(!ids.length){
          const lig=repairHistoricalEpithet(genus,epNorm);
          if(lig){ids=lig.ids;epithet=lig.epithet;review=true;reason=lig.reason;method="ocr-candidate";}
        }
        if(!ids.length&&historical){
          const res=historicalPdf.resolve(genus,epNorm,pdfMode==="ocr");
          if(res?.ids?.length){ids=res.ids;review=Boolean(res.review);reason=res.reason||"";method=res.method||"";}
        }
        return ids.length?{ids,review,reason,method,epithet}:null;
      };
      const recoverGenusFromHeading=(rawHeading,run)=>{
        if(!rawHeading||!run.length)return "";
        const stripped=rawHeading.trim().replace(/^(?:[|•·▪◦–—\-*.;,\\/]\s*)*(?:\d{1,3}|[A-Za-z]{1,3})\s*[.,:;)]{1,3}\s*/,"");
        const headPart=stripped.split(/[,:;]|[.·]{2,}/)[0]||"";
        const candWords=[...headPart.matchAll(/[\p{L}\p{M}-]{6,}/gu)].map(x=>folded(x[0]).toLowerCase()).slice(0,2);
        if(!candWords.length)return "";
        const cands=new Set();
        for(const rw of candWords){
          const cap=rw.length>=8?2:1;
          for(const g of genera){
            if(geo.has(g)||g.length<5)continue;
            const gl=g.toLowerCase();
            if((gl.length>=6&&rw.startsWith(gl))||editDistance(rw,gl,cap)<=cap)cands.add(g);
          }
        }
        if(!cands.size)return "";
        const scored=[];
        for(const g of cands){
          let score=0;
          for(const it of run){
            if(find(g+" "+it.epNorm,3).length||spellingSuggestion(g,it.epNorm).ids.length)score++;
          }
          if(score>0)scored.push({g,score});
        }
        scored.sort((a,b)=>b.score-a.score);
        if(!scored.length)return "";
        if(run.length===1)return scored.length===1?scored[0].g:"";
        return scored.length===1||scored[0].score>scored[1].score?scored[0].g:"";
      };
      const recoverGenusFromConsensus=run=>{
        if(run.length<3)return "";
        const {byEpithet}=fuzzyIndex();
        const counts=new Map();
        for(const it of run){
          const matchedHere=new Set();
          for(const name of byEpithet.get(it.epNorm)||[]){
            const g=name.split(" ")[0];
            if(!g||geo.has(g)||matchedHere.has(g))continue;
            if(find(g+" "+it.epNorm,3).length){matchedHere.add(g);counts.set(g,(counts.get(g)||0)+1);}
          }
        }
        const ranked=[...counts.entries()].sort((a,b)=>b[1]-a[1]);
        if(!ranked.length)return "";
        const [bestGenus,bestCount]=ranked[0], secondCount=ranked[1]?.[1]||0;
        return bestCount>=3&&bestCount>=secondCount*2?bestGenus:"";
      };
      const flushUnanchored=()=>{
        if(!historical||!unanchoredRun.length){unanchoredRun=[];lastUnrecognizedHeading="";return;}
        const recovered=recoverGenusFromHeading(lastUnrecognizedHeading,unanchoredRun)||recoverGenusFromConsensus(unanchoredRun);
        if(recovered){
          const reason="Inferred genus "+recovered+" from numbered species list; heading unreadable in OCR";
          for(const it of unanchoredRun){
            if(overlapsExisting(it.epStart,it.epEnd))continue;
            let ids=find(recovered+" "+it.epNorm,3), method="genus-list";
            if(!ids.length)ids=spellingSuggestion(recovered,it.epNorm).ids;
            if(!ids.length){
              const res=historicalPdf.resolve(recovered,it.epNorm,pdfMode==="ocr");
              if(res?.ids?.length){ids=res.ids;method=res.method||"genus-list";}
            }
            if(ids.length){
              push(it.epStart,it.epEnd,ids,"context",{context_genus:recovered,inferred_name:recovered+" "+it.epNorm,method,review:true,reason});
            }
          }
        }
        unanchoredRun=[];lastUnrecognizedHeading="";
      };
      let lineStart=0;
      while(lineStart<=masked.length){
        const curStart=lineStart;
        const nl=masked.indexOf("\n",curStart);
        const lineEnd=nl<0?masked.length:nl;
        const rawLine=masked.slice(curStart,lineEnd);
        lineStart=lineEnd+1;
        const trimmed=rawLine.trim();
        if(!trimmed||rawLine.includes("\u0000")){
          if(rawLine.includes("\u0000")){flushUnanchored();catalogueGenus="";catalogueLastNumber=0;pending=null;potentialHeading="";indexEpithet="";}
          else if(++blankRun>=2){flushUnanchored();catalogueGenus="";catalogueLastNumber=0;pending=null;potentialHeading="";indexEpithet="";}
          continue;
        }
        blankRun=0;
        if(/^\s*(?:subord|ord|fam|subfam|tribe|class|section|key\s+to)\b/i.test(trimmed)){
          flushUnanchored();catalogueGenus="";catalogueLastNumber=0;pending=null;potentialHeading="";indexEpithet="";continue;
        }
        if((pending||catalogueGenus||indexEpithet)&&runningHeader.test(trimmed))continue;

        // Pass 1A: Inverted alphabetical index entry: "abbreviata (Polycentropsis), 100."
        const inv=rawLine.match(/^\s*(?:["“”„‟'‘’.,;•·▪\-–—=»›\\/|]\s*)?([\p{Ll}][\p{L}\p{M}-]{2,})\s*\(\s*([\p{Lu}][\p{L}\p{M}-]{2,})\s*\)\s*(?:,\s*\d|[.,;:]?\s*$)/u);
        if(inv){
          const epRaw=inv[1], genusRaw=inv[2], epNorm=folded(epRaw).toLowerCase();
          if(!STOP.has(epNorm)){
            indexEpithet=epNorm;
            catalogueGenus="";catalogueLastNumber=0;pending=null;potentialHeading="";
            const gInfo=repairHistoricalGenus(genusRaw);
            if(gInfo){
              const res=resolveCataloguePair(gInfo.genus,epNorm,gInfo.repaired);
              if(res){
                const epOffset=rawLine.indexOf(epRaw);
                const closeParen=rawLine.indexOf(")",epOffset+epRaw.length);
                const sStart=curStart+epOffset, sEnd=curStart+(closeParen>=0?closeParen+1:epOffset+epRaw.length);
                if(!hasSpeciesOverlap(sStart,sEnd)){
                  replaceGenusOnlyOverlaps(sStart,sEnd);
                  const inferred=gInfo.genus+" "+res.epithet;
                  const form=!res.review&&res.ids.length===1&&index.taxa[res.ids[0]][0]===inferred?"accepted":"alternative";
                  push(sStart,sEnd,res.ids,form,{context_genus:gInfo.genus,inferred_name:inferred,method:res.method||"inverted-index",review:res.review,reason:res.reason});
                }
              }
            }
            continue;
          }
        }

        // Pass 1B: Ditto-epithet alphabetical index entry: "„ (Pelmatochromis), 406."
        const dittoEp=indexEpithet&&rawLine.match(/^\s*(?:["“”„‟'‘’»›.,;:*\-–—=•·]{1,3}\s*|(?:[A-Za-z0-9]{1,3}[.,:;'"”]?)\s+)?\(\s*([\p{Lu}][\p{L}\p{M}-]{2,})\s*\)\s*(?:,\s*\d|[.,;:]?\s*$)/u);
        if(dittoEp){
          const openParen=rawLine.indexOf("("), pre=rawLine.slice(0,openParen).trim();
          if(!/[\p{L}\p{M}]{4,}/u.test(pre)){
            const gInfo=repairHistoricalGenus(dittoEp[1]);
            if(gInfo){
              const res=resolveCataloguePair(gInfo.genus,indexEpithet,gInfo.repaired);
              if(res){
                const closeParen=rawLine.indexOf(")",openParen);
                const sStart=curStart+openParen, sEnd=curStart+(closeParen>=0?closeParen+1:openParen+dittoEp[1].length+2);
                if(!hasSpeciesOverlap(sStart,sEnd)){
                  replaceGenusOnlyOverlaps(sStart,sEnd);
                  const inferred=gInfo.genus+" "+res.epithet;
                  push(sStart,sEnd,res.ids,"context",{context_genus:gInfo.genus,inferred_name:inferred,method:res.method||"inverted-index",review:res.review,reason:res.reason});
                }
              }
            }
            continue;
          }
        }

        // Pass 1E: Inverted abbreviated-genus checklist/index entry: "abacinum A. (O)", "caeruleum Meinken A.", "amieti Fp. (O)"
        const invAbbr=rawLine.match(INVERTED_ABBR_LINE);
        if(invAbbr){
          const epRaw=invAbbr[1], abbrRaw=invAbbr[3], epNorm=folded(epRaw).toLowerCase();
          const res=resolveInvertedAbbrev(epNorm,abbrRaw,allPageGenera,getPageOrder(),getInvLineCount());
          if(res){
            const epOffset=rawLine.indexOf(epRaw);
            const abbrToken=abbrRaw+".";
            let abbrOffset=rawLine.lastIndexOf(abbrToken);
            if(abbrOffset<epOffset+epRaw.length)abbrOffset=rawLine.indexOf(abbrToken,epOffset+epRaw.length);
            if(epOffset>=0&&abbrOffset>=epOffset+epRaw.length){
              const sStart=curStart+epOffset, sEnd=curStart+abbrOffset+abbrToken.length;
              if(!hasSpeciesOverlap(sStart,sEnd)){
                replaceGenusOnlyOverlaps(sStart,sEnd);
                const inferred=res.genus?res.genus+" "+res.epithet:undefined;
                push(sStart,sEnd,res.ids,"abbreviation",{context_genus:res.genus||undefined,inferred_name:inferred,method:"inverted-abbreviation",review:res.review,reason:res.reason});
              }
              catalogueGenus="";catalogueLastNumber=0;pending=null;potentialHeading="";indexEpithet="";
              continue;
            }
          }
        }

        // Pass 1C: Binomial-led alphabetical index starter: "Anguilla bengalensis, 7."
        const binHead=rawLine.match(/^\s*([\p{Lu}][\p{L}\p{M}-]{2,})\s+([\p{Ll}][\p{L}\p{M}-]{2,})\s*,\s*\d[\d,\s.]*$/u);
        if(binHead){
          const gInfo=repairHistoricalGenus(binHead[1]);
          if(gInfo){
            flushUnanchored();
            catalogueGenus=gInfo.genus;catalogueLastNumber=0;pending=null;potentialHeading="";indexEpithet="";
            const epNorm=folded(binHead[2]).toLowerCase();
            const gOffset=rawLine.indexOf(binHead[1]);
            const epOffset=rawLine.indexOf(binHead[2],gOffset+binHead[1].length);
            const sStart=curStart+gOffset, sEnd=curStart+epOffset+binHead[2].length;
            if(!hasSpeciesOverlap(sStart,sEnd)&&!STOP.has(epNorm)){
              const res=resolveCataloguePair(gInfo.genus,epNorm,gInfo.repaired);
              if(res){
                replaceGenusOnlyOverlaps(sStart,sEnd);
                const inferred=gInfo.genus+" "+res.epithet;
                const form=!res.review&&res.ids.length===1&&index.taxa[res.ids[0]][0]===inferred?"accepted":"alternative";
                push(sStart,sEnd,res.ids,form,{context_genus:gInfo.genus,inferred_name:inferred,method:res.method||"inverted-index",review:res.review,reason:res.reason});
              }
            }
            continue;
          }
        }

        const hg=catalogueHeadingGenus(rawLine) || (historical && (() => {
          const gm=rawLine.match(/^\s*([\p{Lu}][\p{L}\p{M}-]{3,})\s*,\s*\d/u);
          return gm?repairHistoricalGenus(gm[1])?.genus||"":"";
        })());
        if(hg){
          flushUnanchored();
          catalogueGenus=hg;catalogueLastNumber=0;pending=null;potentialHeading="";indexEpithet="";continue;
        }
        // Any non-ditto capitalized heading (e.g. "Anguillidae, 3.", "Acanthopterygii, 89.") clears index state.
        if(/^\s*[\p{Lu}][\p{L}\p{M}-]{3,}\s*,\s*\d/u.test(rawLine)){
          indexEpithet="";catalogueGenus="";catalogueLastNumber=0;pending=null;continue;
        }
        const m=rawLine.match(itemRegex);
        if(m){
          const num=m[1]?Number(m[1]):0;
          const epRaw=m[2], tail=m[3]||"";
          const epNorm=folded(epRaw).toLowerCase();
          const canCapHistorical=historical&&/^\p{Lu}[\p{Ll}\p{M}-]{2,}$/u.test(epRaw)&&!known(epRaw);
          if(catalogueGenus&&num===1&&(catalogueLastNumber>=3||potentialHeading)){
            flushUnanchored();catalogueGenus="";catalogueLastNumber=0;pending=null;
            if(potentialHeading){lastUnrecognizedHeading=potentialHeading;potentialHeading="";}
          }
          if((catalogueGenus||pending)&&(LOWER.test(epRaw)||canCapHistorical)&&!STOP.has(epNorm)&&!proseVerbTail.test(tail)){
            const useGenus=catalogueGenus||((num>0&&num>pending.lastNumber&&num<=pending.lastNumber+5)?pending.genus:"");
            if(useGenus){
              const epStart=curStart+rawLine.length-epRaw.length-tail.length;
              const epEnd=epStart+epRaw.length;
              if(!overlapsExisting(epStart,epEnd)){
                let ids=find(useGenus+" "+epNorm,3), review=false, reason="", method="genus-list";
                if(!ids.length){
                  const sp=spellingSuggestion(useGenus,epNorm);
                  if(sp.ids.length){ids=sp.ids;review=true;reason="Possible spelling variant of "+sp.variants.join(" / ");}
                }
                if(!ids.length&&historical){
                  const res=historicalPdf.resolve(useGenus,epNorm,pdfMode==="ocr");
                  if(res?.ids?.length){ids=res.ids;review=Boolean(res.review);reason=res.reason||"";method=res.method||"genus-list";}
                }
                if(ids.length){
                  if(!catalogueGenus&&pending){catalogueGenus=pending.genus;pending=null;}
                  potentialHeading="";
                  push(epStart,epEnd,ids,"context",{context_genus:catalogueGenus,inferred_name:catalogueGenus+" "+epNorm,method,review,reason});
                  catalogueLastNumber=num>0?num:(catalogueLastNumber+1);
                  continue;
                }
              }
            }
          }
          if(historical&&!catalogueGenus&&!pending&&(LOWER.test(epRaw)||(canCapHistorical&&unanchoredRun.length>0))&&!STOP.has(epNorm)&&!proseVerbTail.test(tail)){
            if(num===1&&unanchoredRun.length>=2){
              const prevHeading=potentialHeading;
              flushUnanchored();
              lastUnrecognizedHeading=prevHeading;
            }
            if(!lastUnrecognizedHeading&&potentialHeading)lastUnrecognizedHeading=potentialHeading;
            potentialHeading="";
            const epStart=curStart+rawLine.length-epRaw.length-tail.length;
            const epEnd=epStart+epRaw.length;
            unanchoredRun.push({epRaw,epNorm,epStart,epEnd,num});
            continue;
          }
          if(historical&&!catalogueGenus&&!pending&&unanchoredRun.length>0&&num>1&&num<=(unanchoredRun.at(-1).num||0)+2){
            continue;
          }
        }
        // Pass 1D: Alphabetical ditto-genus lines: "„ bicolor, 9.", "te desfontainesi, 303.", "livingstonii, 286."
        const dittoGen=catalogueGenus&&rawLine.match(/^\s*(?:["“”„‟'‘’»›.,;:*\-–—=•·]{1,3}\s+|(?:[A-Za-z0-9]{1,3}[.,:;'"”]?)\s+)?([\p{Ll}][\p{L}\p{M}-]{2,})\s*,\s*\d[\d,\s.]*(?:[.,;]|["”'.)\d]{0,3})?\s*$/u);
        if(dittoGen){
          const epRaw=dittoGen[1], epNorm=folded(epRaw).toLowerCase();
          if(!STOP.has(epNorm)){
            const epOffset=rawLine.lastIndexOf(epRaw,rawLine.indexOf(","));
            const epStart=curStart+epOffset, epEnd=epStart+epRaw.length;
            if(!overlapsExisting(epStart,epEnd)){
              const res=resolveCataloguePair(catalogueGenus,epNorm,false);
              if(res){
                push(epStart,epEnd,res.ids,"context",{context_genus:catalogueGenus,inferred_name:catalogueGenus+" "+res.epithet,method:res.method||"genus-list",review:res.review,reason:res.reason});
              }
            }
            continue;
          }
        }
        pending=null;
        if(historical&&/^(?:[|•·▪◦–—\-*.;,\\/]\s*)*(?:\d{1,3}\s*[.,:;)]{1,3}\s*|[A-Za-z]{1,3}\s*[.,:;)]{1,3}\s*)?[\p{Lu}][\p{L}\p{M}-]{4,}/u.test(trimmed)&&trimmed.length<=120){
          if(!catalogueGenus){
            if(unanchoredRun.length)flushUnanchored();
            lastUnrecognizedHeading=rawLine;
          } else {
            potentialHeading=rawLine;
          }
        } else if(trimmed.length>120&&(trimmed.match(/\b[\p{Ll}]{3,}\b/gu)||[]).length>=10){
          flushUnanchored();catalogueGenus="";catalogueLastNumber=0;potentialHeading="";
        }
      }
      flushUnanchored();
    }
    if(historical)historicalPdf.extend(text,masked,hits,push,{pdfMode});
    return {hits:hits.sort((a,b)=>a.start-b.start),context:{headingGenus:heading,
      genus:last&&text.length-lastAt<=250?last:"",listStart:Number.isFinite(listEnd)&&text.length-listEnd<=100,
      catalogue:catalogueGenus?{genus:catalogueGenus,lastNumber:catalogueLastNumber}:null}};
  }
  return {scan,filterGenera,collectGeneraFromTexts};
}
