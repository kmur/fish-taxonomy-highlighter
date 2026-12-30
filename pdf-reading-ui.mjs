// UI-only helpers. Never modify source documents or taxonomic identity.
import {isVisibleHit} from "./taxonomy.mjs";

export function pdfCounts(hits,records,page=null){
  const species=new Set(),taxa=new Set(),matchedPages=new Set(),reviewPages=new Set();
  let mentions=0,higher=0,review=0;
  for(const h of hits){
    if(page!==null&&h.page!==page)continue;
    if(h.uncertain){review++;reviewPages.add(h.page);continue;}
    const r=records[h.ids?.[0]];if(!r)continue;
    taxa.add(h.ids[0]);matchedPages.add(h.page);
    if(r.rank==="species"){species.add(h.ids[0]);mentions++;}else higher++;
  }
  return {species:species.size,mentions,higher,review,taxa:taxa.size,matchedPages:matchedPages.size,reviewPages:reviewPages.size};
}

export function normalizeExportRange(mode,current,total,start,end){
  const clamp=n=>Math.min(total,Math.max(1,Math.trunc(Number(n)||1)));
  if(mode==="all")return {start:1,end:total};
  if(mode==="current")return {start:clamp(current),end:clamp(current)};
  const first=clamp(start);return {start:first,end:Math.max(first,clamp(end))};
}

export function pdfExportHits(hits,records,opts){
  return hits.filter(h=>h.page>=opts.start&&h.page<=opts.end&&isVisibleHit(h,opts.filter,records)&&
    (!h.uncertain||opts.review)&&
    (!opts.speciesOnly||(h.uncertain?h.ids.some(id=>records[id]?.rank==="species"):records[h.ids[0]]?.rank==="species"))&&
    (h.uncertain||records[h.ids[0]]));
}

// A frozen current page at the moment the dialog opens; subsequent
// scrolling or a pinned reference sidebar must not change export scope.
export function createPdfExportControls(doc,getSnapshot){
  const $=id=>doc.getElementById(id);
  let current=1,total=1;
  const read=()=>{
    const source=getSnapshot(),format=$("export-format").value;
    const sidebar=format!=="csv"&&$("export-sidebar").checked;
    const csv=format==="csv";
    return {...normalizeExportRange($("export-range-mode").value,current,total,$("export-start").value,$("export-end").value),
      format,sidebar,csv,highlights:!csv&&$("export-highlights").checked,
      primaryProvider:$("export-primary-provider").value,
      names:$("export-names").checked,explanations:$("export-explanations").checked,traits:$("export-traits").checked,
      review:(sidebar||csv)&&$("export-review").checked,speciesOnly:$("export-species").checked,
      filter:$("export-filter").checked?source.filter:null,mentions:$("export-csv-mentions").checked,
      providers:[...doc.querySelectorAll("[data-export-provider]:checked")].map(el=>el.value)};
  };
  const t=(key,vars)=>doc.defaultView?.fthI18n?.t?.(key,vars)??key.replace(/\{(\w+)\}/g,(_,k)=>vars[k]);
  function paint(){
    const source=getSnapshot(),opts=read();
    $("export-range-fields").hidden=$("export-range-mode").value!=="range";
    $("export-start").disabled=$("export-end").disabled=$("export-range-fields").hidden;
    $("export-pdf-options").hidden=opts.csv;
    $("export-sidebar-options").hidden=!opts.sidebar;
    $("export-review-row").hidden=!opts.csv&&!opts.sidebar;
    $("export-csv-mentions-row").hidden=!opts.csv;
    $("export-range-note").hidden=opts.csv||(opts.start===1&&opts.end===total);
    $("export-preview-overflow").hidden=!opts.sidebar;
    const stats=pdfCounts(pdfExportHits(source.hits,source.records,opts),source.records);
    $("export-preview-pages").textContent=opts.start===opts.end?t("Source page {page}",{page:opts.start}):t("Source pages {start}–{end}",opts);
    $("export-preview-counts").textContent=stats.higher>0
      ?t("{species} species ({mentions} mentions) · {higher} higher-rank",stats)
      :t("{species} species · {mentions} mentions",stats);
    $("export-preview-review").textContent=opts.review?t("{review} review mentions included",stats):"Review candidates excluded";
    $("export-preview-provider").hidden=opts.csv;
    $("export-preview-provider").textContent=t("Primary reference: {provider}",{provider:$("export-primary-provider").selectedOptions[0]?.textContent??""});
  }
  function open(page,count){
    current=page;total=count;
    $("export-start").max=total;$("export-end").max=total;
    $("export-start").value=current;$("export-end").value=current;
    $("export-range-mode").value="current";
    $("export-advanced").open=false;
    paint();
  }
  $("export-format").addEventListener("change",()=>{
    const format=$("export-format").value;
    if(format!=="csv"){$("export-sidebar").checked=format==="research";$("export-highlights").checked=true;}
  });
  $("export-sidebar").addEventListener("change",()=>{$("export-format").value=$("export-sidebar").checked?"research":"linked";});
  $("export-range-mode").addEventListener("change",()=>{
    if($("export-range-mode").value==="range"){$("export-start").value=current;$("export-end").value=current;}
  });
  $("pdf-export-form").addEventListener("change",paint);
  $("pdf-export-form").addEventListener("input",paint);
  return {open,read,paint};
}

// Store a page-relative fraction rather than a raw scrollTop so a return
// survives fit-width and changes to the toolbar/sidebar size.
export function readingPosition(page,pageRect,viewportRect){
  if(!page||!pageRect?.height)return null;
  return {page,fraction:Math.min(1,Math.max(0,(viewportRect.top-pageRect.top)/pageRect.height))};
}
