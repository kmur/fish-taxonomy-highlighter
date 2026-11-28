import {getPackStore,loadCorePackRelease,PRIMARY_PROVIDER} from "./reference-packs.mjs";
import {PACK_CHANGE,matchesPackRelease} from "./pack-schema.mjs";
export function mountProvenanceFooter(root){
  if(!root)return null;
  const doc=root.ownerDocument,block=doc.createElement("div");block.className="provenance-footer";root.append(block);
  let serial=0,active=[];
  function render(){
    block.replaceChildren();
    const version=chrome.runtime.getManifest().version;
    const line=doc.createElement("p");
    line.textContent="Fish Taxonomy Highlighter v"+version+" · "+(globalThis.fthI18n?.t("Offline-capable")||"Offline-capable");line.dataset.noI18n="";block.append(line);
    for(const pack of active){
      const p=doc.createElement("p");p.dataset.noI18n="";p.textContent=pack.title+" · "+pack.version;p.title=pack.license+" · "+pack.attribution;block.append(p);
    }
    const copy=doc.createElement("button");copy.type="button";copy.textContent="Copy citation";
    copy.addEventListener("click",async()=>{
      try{
        await navigator.clipboard.writeText(["Fish Taxonomy Highlighter v"+version,"Catalogue of Life · 2026-10-16 XR · CC BY 4.0 · https://doi.org/10.48580/dgzlf","FishBase · 2026-11-01 · https://doi.org/10.48580/d37v","IUCN Red List 2026-1 · https://doi.org/10.15468/0qnb58","iNaturalist taxonomy · 2026-11-01 · https://www.inaturalist.org/pages/developers",...active.map(p=>p.title+" · "+p.version+" · "+p.license+" · "+p.attribution)].join("\n"));
        copy.textContent="Copied";
      }catch{copy.textContent="Copy unavailable";}
    });block.append(copy);globalThis.fthI18n?.apply(block);
  }
  async function refresh(){
    const token=++serial;
    try{
      const store=getPackStore(),entries=store.available?(await store.list()).filter(p=>p.enabled):[];
      const release=entries.length?await loadCorePackRelease():null;
      if(token!==serial)return;active=entries.filter(p=>matchesPackRelease(p,release));
    }catch{if(token!==serial)return;active=[];}
    render();
  }
  const changed=(changes,area)=>{if(area==="local"&&(changes[PACK_CHANGE]||changes[PRIMARY_PROVIDER])){active=[];render();void refresh();}};
  chrome.storage.onChanged.addListener(changed);
  const off=globalThis.fthI18n?.onChange(render);
  render();void refresh();
  return {dispose(){serial++;chrome.storage.onChanged.removeListener(changed);off?.();}};
}
