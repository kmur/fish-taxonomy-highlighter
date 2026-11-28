import "./reference-links.js";
import "./research-export.js";
export const researchExport=globalThis.fthResearchExport;

// The same compact controls serve the popup and the PDF/web summary.
export function createExportTools({load,allowSelection=false,selectionAvailable=true,filename=null}){
  const panel=document.createElement("details");
  panel.className="export-tools settings-card";
  const title=document.createElement("summary");title.textContent="Export tools";panel.append(title);
  const content=document.createElement("div");content.className="export-controls";panel.append(content);
  const create=(tag,text)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;return node;};
  const field=(label,control)=>{const row=create("label");row.className="export-field";row.append(create("span",label),control);content.append(row);return row;};
  const select=values=>{const el=create("select");for(const [value,label] of values){const o=create("option",label);o.value=value;el.append(o);}return el;};
  const source=select(allowSelection?[["selection","Selected webpage text"],["selectionTable","Species in selection"],["table","Current page species"]]:[["table","Displayed species"]]);
  if(allowSelection&&!selectionAvailable){source.options[0].disabled=true;source.options[1].disabled=true;source.value="table";}
  field("Source",source).hidden=!allowSelection;
  const format=select([["rich","Rich text (linked)"],["html","Clean HTML"],["markdown","Markdown"],["text","Plain text"],["csv","CSV"]]);
  field("Format",format);
  const name=select([["original","Keep names as written"],["accepted","Use accepted names"]]);field("Names",name);
  const checkboxes={},rows={};
  for(const [key,label] of [["references","Include GBIF, FishBase, iNaturalist and IUCN links"],["deduplicate","Deduplicate species"],["classification","Include order, family and genus"],["environment","Include environment"],["conservation","Include conservation status"]]){
    const check=create("input");check.type="checkbox";checkboxes[key]=check;
    const row=create("label");row.className="setting-check";row.append(check,create("span",label));content.append(row);rows[key]=row;
  }
  const actions=create("div");actions.className="actions";
  const copy=create("button","Copy export");copy.type="button";copy.className="primary";
  const download=create("button","Download");download.type="button";
  actions.append(copy,download);content.append(actions);
  const status=create("p","");status.className="notice";status.setAttribute("role","status");content.append(status);
  const options=()=>researchExport.normalize({names:name.value,...Object.fromEntries(Object.entries(checkboxes).map(([k,v])=>[k,v.checked]))});
  function sync(raw){
    const next=researchExport.normalize(raw);name.value=next.names;
    for(const [key,check] of Object.entries(checkboxes))check.checked=next[key];
  }
  function showMode(){
    const linked=source.value==="selection";
    for(const key of ["deduplicate","classification","environment","conservation"])rows[key].hidden=linked;
    status.textContent=linked?"Preserves selected formatting and authored hyperlinks. Filters limit added taxon links.":"Only confirmed species are included; the active show-only filter is respected.";
    if(linked&&format.value==="csv")status.textContent="CSV contains a taxonomic table for the selected text.";
  }
  sync();showMode();
  chrome.storage.local.get("exportSettings").then(value=>sync(value.exportSettings)).catch(()=>{});
  for(const control of [name,...Object.values(checkboxes)])control.addEventListener("change",()=>chrome.storage.local.set({exportSettings:options()}).catch(()=>{}));
  source.addEventListener("change",showMode);format.addEventListener("change",showMode);
  chrome.storage.onChanged.addListener((changes,area)=>{if(area==="local"&&changes.exportSettings)sync(changes.exportSettings.newValue);});
  async function run(save){
    copy.disabled=download.disabled=true;status.textContent="Preparing export…";
    try{
      const payload=await load(source.value,options());
      if(!payload)throw new Error("Nothing to export.");
      if(source.value!=="selection"&&!payload.count&&!(format.value==="csv"&&payload.csvCount))throw new Error("No confirmed species match the current selection/filter.");
      if(save){
        const ext={rich:"html",html:"html",markdown:"md",text:"txt",csv:"csv"}[format.value];
        const value=format.value==="rich"?payload.html:researchExport.formatValue(payload,format.value);
        const url=URL.createObjectURL(new Blob([value],{type:ext==="html"?"text/html;charset=utf-8":ext==="csv"?"text/csv;charset=utf-8":"text/plain;charset=utf-8"}));
        const anchor=create("a");anchor.href=url;anchor.download=filename?.(ext)||"fish-taxonomy-export."+ext;anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
        status.textContent="Export downloaded.";
      }else{
        await researchExport.copyPayload(payload,format.value);
        status.textContent="Copied "+(source.value==="selection"?payload.count+" linked names":payload.count+" species")+".";
      }
    }catch(error){status.textContent=error.message;}
    finally{copy.disabled=download.disabled=false;}
  }
  copy.addEventListener("click",()=>run(false));download.addEventListener("click",()=>run(true));
  return panel;
}
