// Column and full-width regions are independent matching scopes. Preserve
// previous-page context for ordinary single-column pages, and only strict
// numbered-catalogue continuation across column or page boundaries. The ends of the last lines
// (tails) always go on, for names split between two pages.
const columnContext=context=>({...(context?.tails?{tails:context.tails}:{}),...(context?.catalogue?{catalogue:context.catalogue}:{})});
export function pdfMatchRequest(extracted,options,context={}){
  const blocks=extracted.blocks?.length?extracted.blocks:[{text:extracted.text||"",hyphens:[],offset:0}];
  const isolated=extracted.layout==="columns";
  const reqContext=isolated?columnContext(context):context;
  return {type:"match-text",blocks:blocks.map(b=>b.text),pdfHyphens:blocks.map(b=>b.hyphens||[]),
    options:{...options,pdfMode:options.pdfMode||"historical",sequence:!isolated,catalogueSequence:true},context:reqContext};
}
export function mergePdfMatch(extracted,response){
  const blocks=extracted.blocks?.length?extracted.blocks:[{offset:0}];
  const hits=response.results.flatMap((list,i)=>list.map(h=>({...h,start:h.start+blocks[i].offset,end:h.end+blocks[i].offset})));
  const nextCtx=extracted.layout==="columns"
    ?columnContext(response.context)
    :(response.context||{});
  return {hits,records:response.records,context:nextCtx};
}
