// Names split where a page or a column ends: "Oxydoras" / "niger", "Oxy-" /
// "doras niger", "Oxydoras ni-" / "ger". The end of the earlier text is joined
// to the first lines of the later one, past running heads and page numbers,
// and only a confirmed species name that crosses the join is kept.
const LINES=4,TAIL=80,HEAD=80;

const lastLines=text=>text.trimEnd().split("\n").slice(-LINES).map(line=>line.trimEnd().slice(-TAIL));

// What a later page needs to know: line ends that can be the first part of a
// name (a capitalised word, an abbreviated genus or a broken word).
export function lineTails(text,genera=[]){
  return lastLines(text).filter(line=>
    /\p{L}[-‐‑\u00ad]$/u.test(line)||/(?:^|[\s(,;"“'‘])\p{Lu}(?:\p{Ll}*\.|\p{Ll}{2,})$/u.test(line))
    .map(line=>({line,genera:genera.slice(-12)}));
}

function lineHeads(text){
  const heads=[];
  for(const m of text.matchAll(/[^\n]+/gu)){
    if(heads.length===LINES)break;
    const lead=m[0].match(/^\s*/u)[0].length,line=m[0].slice(lead,lead+HEAD);
    if(line)heads.push({line,start:m.index+lead});
  }
  return heads.filter(head=>/^\p{Ll}/u.test(head.line));
}

// One hit on the later text, or none. `hits` are the names already found there.
export function nameAcrossBreak(scan,tails,text,hits,isSpecies){
  for(const head of lineHeads(text))for(const tail of [...tails].reverse()){
    const broken=/[-‐‑\u00ad]$/u.test(tail.line);
    // A hyphen may also belong to the name ("novem-" / "fasciatus" or not).
    const starts=broken?[tail.line.slice(0,-1),tail.line.slice(0,-1)+"-"]:[tail.line+" "];
    for(const first of starts){
      const join=first.length;
      const hit=scan(first+head.line,{pageGenera:tail.genera,genus:tail.genera.at(-1)})
        .find(h=>!h.uncertain&&h.ids.length===1&&isSpecies(h.ids[0])&&h.start<join&&h.end>join);
      if(!hit)continue;
      const start=head.start,end=start+hit.end-join;
      if(hits.some(h=>h.start<end&&h.end>start))continue;
      return {...hit,start,end,source_written:text.slice(start,end),across_break:true};
    }
  }
  return null;
}
