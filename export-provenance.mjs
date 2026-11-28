// Provenance for webpage exports (PDF and interactive HTML): the use
// notice, the sources actually used, and the page-fit scale.
import {referencePresentation} from "./taxon-external-links.mjs";
// Every export says what it is and how it may be used.
export const USE_NOTICE="Personal use only. This copy may contain material owned by others, including text and images. Check the source's terms and get permission before sharing or redistributing.";
// Sources actually used by this export: CoL always; other providers only
// when their links are included; packs and the species-code list when used.
export function sourcesUsed(payload,options){
 const used=new Set(),packs=new Map();let codes=false,iucn=false;
 const providers=options.providers||[];
 for(const h of payload.hits||[]){
  if(!h||(h.uncertain&&!options.review))continue;
  if(h.code||h.code_only)codes=true;
  for(const id of h.ids||[]){
   const r=payload.records?.[id];if(!r)continue;
   if(r.iucn_category)iucn=true;
   let links=[];try{links=referencePresentation(r,"preferred",[h]).links;}catch{}
   for(const l of links){
    if(l.isPack){if(providers.includes("packs")&&l.ref)packs.set(l.ref.pack_id,l.ref);}
    else if(providers.includes(l.sourceKey))used.add(l.sourceKey);
   }
  }
 }
 const out=[{label:"Catalogue of Life 2026-10-16 XR (CC BY 4.0)",url:"https://doi.org/10.48580/dgzlf"}];
 if(used.has("gbif"))out.push({label:"GBIF Backbone Taxonomy (CC BY 4.0)",url:"https://doi.org/10.15468/39omei"});
 if(used.has("fishbase"))out.push({label:"FishBase · 2026-11-01 (CC BY 4.0)",url:"https://doi.org/10.48580/d37v"});
 if(used.has("inat"))out.push({label:"iNaturalist · 2026-11-01",url:"https://www.inaturalist.org/pages/developers"});
 if(used.has("iucn")||iucn&&providers.includes("iucn"))out.push({label:"IUCN Red List (CC BY 4.0)",url:"https://doi.org/10.15468/0qnb58"});
 for(const ref of packs.values()){
  const aka=ref.pack_id==="aka-kmi-local-review";
  out.push({label:(aka?"American Killifish Association, AKA KMI":ref.title)+(ref.version?" · "+ref.version:"")+(ref.license?" ("+String(ref.license).split(/[.;]/)[0]+")":""),url:ref.reference_origin});
 }
 if(codes)out.push({label:"Three-letter species codes: Jørgen Scheel code list",url:null});
 return out;
}
// Full-colour PDFs keep the page's proportions: content captured from a
// wider window is scaled down to the A4 text width (never enlarged, and not
// below 65% so text stays readable) instead of being reflowed at full size.
export const A4_TEXT_WIDTH_PX=Math.floor(186*96/25.4)-24;
export function fitZoom(sourceWidth,available=A4_TEXT_WIDTH_PX){
 const w=Number(sourceWidth);
 if(!(w>0)||w<=available)return 1;
 return Math.max(0.65,Math.round(available/w*100)/100);
}
