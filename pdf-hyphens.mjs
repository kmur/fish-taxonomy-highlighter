// Repair only discretionary line-break joins supported by the same local
// taxonomic matcher. Never remove a hard hyphen in a recognized name.
export function scanWithPdfHyphens(scanner,text,options,context,positions=[]) {
  const normalized=text.replace(/[‐‑]/gu,"-");
  const points=[...new Set(positions)].filter(p=>Number.isInteger(p)&&p>0&&p<text.length-1&&
    /[-‐‑\u00ad]/u.test(text[p])&&/\p{L}/u.test(text[p-1])&&/\p{Ll}/u.test(text[p+1])).sort((a,b)=>a-b);
  if(!points.length)return scanner.scan(normalized,options,context);
  const baseline=scanner.scan(normalized,options,context);
  const protects=p=>baseline.hits.some(h=>h.start<=p&&h.end>p&&!h.review_reason?.startsWith("Possible spelling variant"));
  const soft=points.filter(p=>text[p]==="\u00ad");
  const hard=points.filter(p=>text[p]!=="\u00ad"&&!protects(p));
  function remove(removed){
    let value="",map=[];
    for(let i=0;i<normalized.length;i++){if(removed.has(i))continue;map.push(i);value+=normalized[i];}
    return {value,map};
  }
  const all=new Set([...soft,...hard]);
  const trial=remove(all),candidate=scanner.scan(trial.value,options,context);
  const supported=new Set(soft);
  for(const hit of candidate.hits){
    if(hit.end<=hit.start)continue;
    if(hit.uncertain&&!(hit.ids.length===1&&(hit.match_method==="ocr-candidate"||hit.review_reason?.startsWith("Possible spelling variant"))))continue;
    const start=trial.map[hit.start],end=trial.map[hit.end-1]+1;
    for(const p of hard)if(start<p&&p<end)supported.add(p);
  }
  if(!supported.size)return baseline;
  const repaired=remove(supported),result=scanner.scan(repaired.value,options,context);
  result.hits=result.hits.map(h=>{
    const start=repaired.map[h.start],end=repaired.map[h.end-1]+1;
    const joined=[...supported].some(p=>start<p&&p<end);
    return {...h,start,end,...(joined?{source_written:text.slice(start,end),rejoined_line_break:true}:{})};
  });
  return result;
}
