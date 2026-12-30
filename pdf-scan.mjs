// Column and full-width regions are independent matching scopes. Preserve
// previous-page context for ordinary single-column pages, and only strict
// numbered-catalogue continuation across column or page boundaries.
export function pdfMatchRequest(extracted,options,context={}){
  const blocks=extracted.blocks?.length?extracted.blocks:[{text:extracted.text||"",hyphens:[],offset:0}];
  const isolated=extracted.layout==="columns";
  const reqContext=isolated?(context?.catalogue?{catalogue:context.catalogue}:{}):context;
  return {type:"match-text",blocks:blocks.map(b=>b.text),pdfHyphens:blocks.map(b=>b.hyphens||[]),
    options:{...options,pdfMode:options.pdfMode||"historical",sequence:!isolated,catalogueSequence:true},context:reqContext};
}
export function mergePdfMatch(extracted,response){
  const blocks=extracted.blocks?.length?extracted.blocks:[{offset:0}];
  const hits=response.results.flatMap((list,i)=>list.map(h=>({...h,start:h.start+blocks[i].offset,end:h.end+blocks[i].offset})));
  const nextCtx=extracted.layout==="columns"
    ?(response.context?.catalogue?{catalogue:response.context.catalogue}:{})
    :(response.context||{});
  return {hits,records:response.records,context:nextCtx};
}
