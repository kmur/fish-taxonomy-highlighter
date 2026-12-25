// Column and full-width regions are independent matching scopes. Preserve
// previous-page context only for ordinary single-column pages. The ends of the
// last lines (tails) always go on, for names split between two pages.
export function pdfMatchRequest(extracted,options,context={}){
  const blocks=extracted.blocks?.length?extracted.blocks:[{text:extracted.text||"",hyphens:[],offset:0}];
  const isolated=extracted.layout==="columns";
  return {type:"match-text",blocks:blocks.map(b=>b.text),pdfHyphens:blocks.map(b=>b.hyphens||[]),
    options:{...options,pdfMode:options.pdfMode||"historical",sequence:!isolated},context:isolated?{tails:context?.tails}:context};
}
export function mergePdfMatch(extracted,response){
  const blocks=extracted.blocks?.length?extracted.blocks:[{offset:0}];
  const hits=response.results.flatMap((list,i)=>list.map(h=>({...h,start:h.start+blocks[i].offset,end:h.end+blocks[i].offset})));
  return {hits,records:response.records,context:extracted.layout==="columns"?{tails:response.context?.tails}:(response.context||{})};
}
