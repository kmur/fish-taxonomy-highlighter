import {getPackStore,loadCorePackRelease,PRIMARY_PROVIDER} from "./reference-packs.mjs";
import {PACK_CHANGE,matchesPackRelease} from "./pack-schema.mjs";
import {
  BASINMAP_ENABLED_KEY,
  BASINMAP_TARGET_KEY,
  BASINMAP_CACHE_KEY,
  isBasinMapFeatureAvailable,
  buildMapsCatalogUrl,
  loadBasinMapState,
} from "./basinmap-bridge.mjs";
export function mountProvenanceFooter(root){
  if(!root)return null;
  const doc=root.ownerDocument,block=doc.createElement("div");block.className="provenance-footer";root.append(block);
  let serial=0,active=[],basinMap=null;
  function render(){
    block.replaceChildren();
    const version=chrome.runtime.getManifest().version;
    const line=doc.createElement("p");
    line.textContent="Fish Taxonomy Highlighter v"+version+" · "+(globalThis.fthI18n?.t("Offline-capable")||"Offline-capable");line.dataset.noI18n="";block.append(line);
    for(const pack of active){
      const p=doc.createElement("p");p.dataset.noI18n="";p.textContent=pack.title+" · "+pack.version;p.title=pack.license+" · "+pack.attribution;block.append(p);
    }
    if(isBasinMapFeatureAvailable()&&basinMap?.enabled&&basinMap?.doc){
      const bmDate=(basinMap.syncedAt||basinMap.doc.generated_at||"").slice(0,10)||"2026-12-25";
      const mapsCount=Array.isArray(basinMap.doc.maps)?basinMap.doc.maps.length:0;
      const bmLine=doc.createElement("p");
      bmLine.dataset.noI18n="";
      bmLine.append(doc.createTextNode((globalThis.fthI18n?.t("BasinMap coverage · {date} · {maps} groups mapped")||"BasinMap coverage · {date} · {maps} groups mapped")
        .replace("{date}",bmDate).replace("{maps}",String(mapsCount))+" · "));
      const bmMapsLink=doc.createElement("a");
      bmMapsLink.href=buildMapsCatalogUrl(basinMap.target);
      bmMapsLink.target="_blank";
      bmMapsLink.rel="noopener noreferrer";
      bmMapsLink.textContent=globalThis.fthI18n?.t("All maps & DOIs ↗")||"All maps & DOIs ↗";
      bmLine.append(bmMapsLink);
      bmLine.append(doc.createTextNode(" · "));
      const bmAlertsLink=doc.createElement("a");
      bmAlertsLink.href="https://data.basinmap.org/releases/alerts.atom";
      bmAlertsLink.target="_blank";
      bmAlertsLink.rel="noopener noreferrer";
      bmAlertsLink.textContent=globalThis.fthI18n?.t("New-record alerts ↗")||"New-record alerts ↗";
      bmLine.append(bmAlertsLink);
      block.append(bmLine);
    }
    const scopeDetails=doc.createElement("details");
    scopeDetails.className="scope-limits";
    const scopeSummary=doc.createElement("summary");
    scopeSummary.textContent=globalThis.fthI18n?.t("Scope & limits")||"Scope & limits";
    scopeDetails.append(scopeSummary);
    for(const bullet of [
      "Covers 44,230 fish species (ray-finned fishes, sharks & rays, lungfishes, coelacanths, hagfishes, and lampreys) via Catalogue of Life 2026-10-16 XR.",
      "Scanning runs locally offline with zero page telemetry; external links open only when you click them.",
      "Non-fish groups require an optional pack. Common-name search works in Quick Lookup and right-click search, not automatic page highlighting."
    ]){
      const p=doc.createElement("p");p.textContent=bullet;scopeDetails.append(p);
    }
    block.append(scopeDetails);
    const copy=doc.createElement("button");copy.type="button";copy.textContent="Copy citation";
    copy.addEventListener("click",async()=>{
      try{
        const lines=["Fish Taxonomy Highlighter v"+version,"Catalogue of Life · 2026-10-16 XR · CC BY 4.0 · https://doi.org/10.48580/dgzlf","FishBase · 2026-11-01 · https://doi.org/10.48580/d37v","IUCN Red List 2026-1 · https://doi.org/10.15468/0qnb58","iNaturalist taxonomy · 2026-11-01 · https://www.inaturalist.org/pages/developers",...active.map(p=>p.title+" · "+p.version+" · "+p.license+" · "+p.attribution)];
        if(isBasinMapFeatureAvailable()&&basinMap?.enabled&&basinMap?.doc){
          const bmDate=(basinMap.syncedAt||basinMap.doc.generated_at||"").slice(0,10)||"2026-12-25";
          lines.push("BasinMap · "+bmDate+" · "+(basinMap.siteOrigin||"https://basinmap.org"));
        }
        await navigator.clipboard.writeText(lines.join("\n"));
        copy.textContent="Copied";
      }catch{copy.textContent="Copy unavailable";}
    });block.append(copy);globalThis.fthI18n?.apply(block);
  }
  async function refresh(){
    const token=++serial;
    try{
      const store=getPackStore(),entries=store.available?(await store.list()).filter(p=>p.enabled):[];
      const release=entries.length?await loadCorePackRelease():null;
      const bm=isBasinMapFeatureAvailable()?await loadBasinMapState(globalThis.chrome).catch(()=>null):null;
      if(token!==serial)return;active=entries.filter(p=>matchesPackRelease(p,release));basinMap=bm;
    }catch{if(token!==serial)return;active=[];basinMap=null;}
    render();
  }
  const changed=(changes,area)=>{if(area==="local"&&(changes[PACK_CHANGE]||changes[PRIMARY_PROVIDER]||changes[BASINMAP_ENABLED_KEY]||changes[BASINMAP_TARGET_KEY]||changes[BASINMAP_CACHE_KEY])){active=[];basinMap=null;render();void refresh();}};
  chrome.storage.onChanged.addListener(changed);
  const off=globalThis.fthI18n?.onChange(render);
  render();void refresh();
  return {dispose(){serial++;chrome.storage.onChanged.removeListener(changed);off?.();}};
}
