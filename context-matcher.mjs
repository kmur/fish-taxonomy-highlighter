import {resolveSubgenus,latinEndingForms} from "./subgenus-matcher.mjs";
import {createHistoricalPdfMatcher,pdfHeadingToken} from "./historical-pdf.mjs";
import {maskNonTaxonText} from "./non-taxon-text.mjs";
import {normalizeMatching} from "./matching-options.mjs";

const WORD = /[\p{L}\p{M}][\p{L}\p{M}-]*/gu;
const UPPER = /^\p{Lu}/u, LOWER = /^\p{Ll}/u;
const QUALIFIERS = new Set(["sp","cf","aff"]);
const STOP = new Set("a an and are as at be but by can do fish fishes for from genus genera good had has have in is it its many may more most new no not of on one or other our same so some species ssp subsp the their them there these they this those to two use very was were what which while will with would year years".split(" "));
const QUOTE = /["'“”‘’]/u;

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
const folded = text => text.normalize("NFC");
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

export function createContextScanner({index,names,aliasStatuses,formerGenera,reviewedSpellings=new Map()}) {
  const genera = new Set();
  for (const [name,ids] of names) {
    if (ids.some(id=>index.taxa[id][1]===2)) genera.add(name);
    else if (name.includes(" ") && ids.some(id=>index.taxa[id][1]===3)) genera.add(name.split(" ")[0]);
  }
  const find = (name,rank) => (names.get(folded(name))||[]).filter(id=>index.taxa[id][1]===rank);
  const known = name => genera.has(name);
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
  function spellingSuggestion(genus,epithet){
    if(!genus||!known(genus)||epithet.length<5)return {ids:[],variants:[]};
    const variants=new Set();
    for(let i=1;i<epithet.length;i++){
      if(epithet[i]===epithet[i-1])variants.add(epithet.slice(0,i)+epithet.slice(i+1));
      if(/[bcdfglmnprst]/.test(epithet[i]))variants.add(epithet.slice(0,i)+epithet[i]+epithet.slice(i));
    }
    if(epithet.includes("colour"))variants.add(epithet.replace("colour","color"));
    if(epithet.includes("color"))variants.add(epithet.replace("color","colour"));
    const found=new Map();
    for(const variant of variants){
      const ids=find(genus+" "+variant,3);
      if(ids.length)found.set(genus+" "+variant,ids);
    }
    const ids=[...new Set([...found.values()].flat())];
    if(ids.length===1)return {ids,variants:[...found.keys()]};
    if(found.size)return {ids:[],variants:[]};
    return looseSpelling(genus,epithet);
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
    return ids.length===1?{ids,variants:[...found.keys()]}:{ids:[],variants:[]};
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
  function headingGenus(text) {
    if (typeof text!=="string" || text.length>300) return "";
    const m=text.trim().match(/^(?:(?:the\s+)?genus\s+)?([\p{Lu}][\p{L}\p{M}-]+)(?:\s*[:.]|\s*)$/u) ||
      text.trim().match(/^(?:the\s+)?genus\s+([\p{Lu}][\p{L}\p{M}-]+)\s*$/iu);
    return m && known(m[1]) && (!geo.has(m[1])||/\bgenus\s+/i.test(text)) ? m[1] : "";
  }
  function nearestExplicit(text) {
    if(typeof text!=="string") return "";
    const tokens=[...text.slice(-1200).matchAll(WORD)];
    for(let i=tokens.length-1;i>=0;i--) {
      const word=tokens[i][0];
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
  function abbreviatedCandidates(abbrev, epithet, last, heading, seen) {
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
      hits.push({start,end,written,ids,form,uncertain:Boolean(details.review||ids.length>1||ids.some(id=>index.taxa[id][3]&1)),
        alias_status:alias,...(spelling?{spelling_variant:spelling}:{}),...(historical?{historical_combination:historical}:{}),...(details.context_genus?{context_genus:details.context_genus}:{}),
        ...(inferred?{inferred_name:inferred}:{}),...(quoted?{quoted:true}:{}),
        ...(details.reason?{review_reason:details.reason}:{}),...(details.method?{match_method:details.method}:{}),...(details.author_tentative?{author_tentative:true}:{})});
    }
    for(let i=0;i<tokens.length;i++) {
      const t=tokens[i], word=historical?pdfHeadingToken(t.word,known):t.word;
      if(headingPositions.has(t.start)&&options.context) heading=headingPositions.get(t.start);
      // A lower-case initial is only meaningful with an established compatible genus.
      const contextualInitial=word.length===1&&LOWER.test(word)&&masked[t.end]==="."&&[last,heading,...seen].some(g=>g&&matchesAbbrev(word,g));
      const explicit=UPPER.test(word)||contextualInitial;
      let used=false;
      // A name in capitals ("NOTHOBRANCHIUS RACHOVII"), as in some listing
      // titles: a review candidate only. Three-letter codes stay separate.
      if(/^\p{Lu}{5,}$/u.test(t.word)&&tokens[i+1]&&/^\p{Lu}{4,}$/u.test(tokens[i+1].word)&&pairGap(masked.slice(t.end,tokens[i+1].start))){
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
        const ep=historical&&word!==t.word&&originalEp&&originalEp.word===originalEp.word.toUpperCase()&&find(word+" "+originalEp.word.toLowerCase(),3).length
          ?{...originalEp,word:originalEp.word.toLowerCase()}:originalEp;
        if(ep&&LOWER.test(ep.word)&&!STOP.has(ep.word)&&(cursor===ep.start||pairGap(masked.slice(cursor,ep.start))||
          (/^\s*[/|]\s*$/.test(masked.slice(cursor,ep.start))&&shortRow(t.start)))) {
          let resolution=abbr?abbreviatedCandidates(word,ep.word,last,heading,seen):{genus:word,ids:find(word+" "+ep.word,3)};
          let ids=resolution.ids, genus=resolution.genus;
          let spellingReview=null;
          if(!ids.length&&!abbr&&!known(word)){
            const fixed=fuzzyGenus(word,ep.word);
            if(fixed){ids=fixed.ids;genus=fixed.genus;spellingReview={ids:fixed.ids,variants:[fixed.name]};}
          }
          if(!ids.length&&genus&&(known(genus)||abbr)){
            spellingReview=spellingSuggestion(genus,ep.word);
            if(spellingReview.ids.length)ids=spellingReview.ids;
          }
          if(alternate) ids=[...new Set([...ids,...find(alternate+" "+ep.word,3)])];
          if(ids.length) {
            let end=ep.end, reason=qualified?"Qualified name":resolution.ambiguous?"Ambiguous genus abbreviation":resolution.unanchored?"Genus not named on the page":"",review=qualified||resolution.ambiguous||resolution.unanchored;
            if(spellingReview?.ids.length){review=true;reason="Possible spelling variant of "+spellingReview.variants.join(" / ");}
            const next=tokens[j+1];
            // Three-part historical combinations must not silently reduce
            // to the middle species. Check a second indexed epithet or a
            // Latin-looking token following a quoted middle epithet.
            if(next&&LOWER.test(next.word)&&!STOP.has(next.word)&&pairGap(masked.slice(ep.end,next.start))) {
              const second=genus?find(genus+" "+next.word,3):[];
              const middleQuoted=quotedToken(text,ranges,ep);
              const latinLike=middleQuoted&&next.word.length>=5&&/(?:us|um|is|ii|ae|ensis|i|a)$/u.test(next.word);
              if(second.length||next.word===ep.word||latinLike) {
                end=next.end;j++;
                if(next.word!==ep.word) {
                  ids=[...new Set([...ids,...second])];review=true;reason="Historical three-part name; check taxon";
                }
              }
            }
            const inferred=(genus||word)+" "+ep.word;
            const form=abbr?"abbreviation":ids.length===1&&index.taxa[ids[0]][0]===inferred?"accepted":"alternative";
            push(t.start,end,ids,form,{inferred_name:inferred,context_genus:abbr?genus:undefined,review,reason});
            markGenus(genus||word,end);listEnd=end;previousSpecies=true;i=j;used=true;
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
        const ids=(names.get(word)||[]).filter(id=>index.taxa[id][1]<3);
        const related=formerGenera.get(word);
        const scientificContext=!geo.has(word)||explicitTaxonContext(text,t.start,t.end);
        if(scientificContext&&(ids.length||related?.size>1)) {
          const chosen=related?.size>1?[...related].sort((a,b)=>index.taxa[a][0].localeCompare(index.taxa[b][0])):ids;
          push(t.start,t.end,chosen,related?.size>1?"former-genus":chosen.length===1&&index.taxa[chosen[0]][0]===word?"accepted":"alternative",
            {inferred_name:word,review:related?.size>1});
          if(known(word)){markGenus(word,t.end);listEnd=t.end;previousSpecies=false;}
        } else if (word.includes("-")) {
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
      if(!options.context||blockedBareEpithets.has(t.start)||!LOWER.test(word)||word.length<3||STOP.has(word)||QUALIFIERS.has(word)) continue;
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
      let ids=find(context+" "+word,3);
      const spelling=ids.length?null:spellingSuggestion(context,word);
      if(!ids.length)ids=spelling.ids;
      if(!ids.length)continue;
      push(t.start,t.end,ids,"context",{context_genus:context,inferred_name:context+" "+word,
        ...(spelling?{review:true,reason:"Possible spelling variant of "+spelling.variants.join(" / ")}:{})});
      listEnd=t.end;previousSpecies=true;lastAt=t.end;
    }
    if(historical)historicalPdf.extend(text,masked,hits,push,{pdfMode});
    return {hits:hits.sort((a,b)=>a.start-b.start),context:{headingGenus:heading,
      genus:last&&text.length-lastAt<=250?last:"",listStart:Number.isFinite(listEnd)&&text.length-listEnd<=100}};
  }
  return {scan};
}
