import {mountPackManager} from "./pack-manager.mjs";
import {normalizeMatching} from "./matching-options.mjs";
import {TOOLBAR_MODE,normalizeToolbarMode} from "./toolbar-mode.mjs";
import {LOOKUP_SETTING} from "./quick-lookup.mjs";
import {
 BASINMAP_ENABLED_KEY,
 BASINMAP_SYNC_KEY,
 BASINMAP_TARGET_KEY,
 BASINMAP_CACHE_KEY,
 BASINMAP_ORIGIN,
 isBasinMapFeatureAvailable,
 normalizeBasinMapTarget,
 buildMapsCatalogUrl,
 loadBasinMapState,
 loadBundledSnapshot,
 syncBasinMapSnapshot,
} from "./basinmap-bridge.mjs";
const $=id=>document.getElementById(id), i=globalThis.fthI18n;
const make=(tag,text)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;return el;};
const raw=(tag,text)=>{const el=make(tag,text);el.dataset.noI18n="";return el;};
const fetchLocal=path=>fetch(chrome.runtime.getURL(path)).then(r=>{if(!r.ok)throw Error("File unavailable");return r;});
const path=()=>["settings","help","about"].includes(location.hash.slice(1))?location.hash.slice(1):"settings";
function tab(){
 const active=path();
 for(const item of document.querySelectorAll("[data-tab]"))item.setAttribute("aria-pressed",String(item.dataset.tab===active));
 for(const id of ["settings","help","about"])$(id).hidden=id!==active;
}
for(const node of document.querySelectorAll("[data-tab]"))node.addEventListener("click",()=>{location.hash=node.dataset.tab;});
window.addEventListener("hashchange",tab);tab();
i.mountPicker($("settings-language"));
const packManager=mountPackManager($("reference-packs-settings"));
window.addEventListener("pagehide",()=>packManager.dispose(),{once:true});
$("version").textContent="Version "+chrome.runtime.getManifest().version;
function sync(settings){
 $("settings-toolbar-mode").value=normalizeToolbarMode(settings[TOOLBAR_MODE]);
 if($("settings-theme"))$("settings-theme").value=["system","light","dark"].includes(settings.uiTheme)?settings.uiTheme:"system";
 if($("settings-temp-unit"))$("settings-temp-unit").value=settings.tempUnit==="f"?"f":"c";
 const m=normalizeMatching(settings.matchingSettings);
 $("settings-quotes").checked=m.quotes;$("settings-context").checked=m.context;if($("settings-common-names"))$("settings-common-names").checked=m.commonNames;$("settings-lookup").checked=settings[LOOKUP_SETTING]!==false;
}
const keys=["matchingSettings",LOOKUP_SETTING,TOOLBAR_MODE,"uiTheme","tempUnit",BASINMAP_ENABLED_KEY,BASINMAP_SYNC_KEY,BASINMAP_TARGET_KEY,BASINMAP_CACHE_KEY];
chrome.storage.local.get(keys).then(async settings=>{sync(settings);await syncBasinMapUi(settings);});
chrome.storage.onChanged.addListener((changes,area)=>{if(area==="local"&&keys.some(k=>changes[k]))chrome.storage.local.get(keys).then(async settings=>{sync(settings);await syncBasinMapUi(settings);});});
async function syncBasinMapUi(settings){
 const sectionEl=$("settings-basinmap-section"),enabledEl=$("settings-basinmap"),targetEl=$("settings-basinmap-target"),mapsLinkEl=$("settings-basinmap-maps-link"),syncEl=$("settings-basinmap-sync"),nowBtn=$("settings-basinmap-now"),statusEl=$("settings-basinmap-status");
 if(sectionEl)sectionEl.hidden=!isBasinMapFeatureAvailable();
 if(!isBasinMapFeatureAvailable()||!enabledEl||!syncEl||!statusEl)return;
 const state=await loadBasinMapState(chrome).catch(()=>null);
 const enabled=state?state.enabled:settings[BASINMAP_ENABLED_KEY]!==false;
 const syncEnabled=settings[BASINMAP_SYNC_KEY]===true;
 const target=normalizeBasinMapTarget(settings[BASINMAP_TARGET_KEY]);
 const host=target==="production"?"basinmap.org":"staging.basinmap.org";
 enabledEl.checked=enabled;
 if(targetEl){targetEl.value=target;targetEl.disabled=!enabled;}
 if(mapsLinkEl)mapsLinkEl.href=buildMapsCatalogUrl(target);
 syncEl.checked=syncEnabled;syncEl.disabled=!enabled;
 if(nowBtn)nowBtn.hidden=!enabled;
 try{
  const doc=enabled?state?.doc:await loadBundledSnapshot(chrome);
  const date=(state?.syncedAt||doc?.generated_at||"").slice(0,10);
  const mapsCount=Array.isArray(doc?.maps)?doc.maps.length:0;
  const speciesCount=doc?.species?Object.keys(doc.species).length:0;
  const fmtNum=v=>i.number?i.number(v):Number(v).toLocaleString();
  if(enabled&&doc){
   statusEl.textContent=i.t("BasinMap active ({host}) · {date} · {maps} freshwater groups mapped ({species} species)")
    .replace("{host}",host).replace("{date}",date||"2026-12-25").replace("{maps}",String(mapsCount)).replace("{species}",fmtNum(speciesCount));
  }else if(doc){
   statusEl.textContent=i.t("Disabled. Bundled snapshot ready: {date} · {species} species across {maps} groups.")
    .replace("{date}",date||"2026-12-25").replace("{species}",fmtNum(speciesCount)).replace("{maps}",String(mapsCount));
  }
 }catch{}
}
if(isBasinMapFeatureAvailable()){
 $("settings-basinmap")?.addEventListener("change",async()=>{
  await chrome.storage.local.set({[BASINMAP_ENABLED_KEY]:$("settings-basinmap").checked});
 });
 $("settings-basinmap-target")?.addEventListener("change",async()=>{
  await chrome.storage.local.set({[BASINMAP_TARGET_KEY]:normalizeBasinMapTarget($("settings-basinmap-target").value)});
 });
 $("settings-basinmap-sync")?.addEventListener("change",async()=>{
  const el=$("settings-basinmap-sync"),statusEl=$("settings-basinmap-status");
  if(!el.checked){await chrome.storage.local.set({[BASINMAP_SYNC_KEY]:false});return;}
  const granted=await chrome.permissions.request({origins:[BASINMAP_ORIGIN]}).catch(()=>false);
  if(!granted){el.checked=false;await chrome.storage.local.set({[BASINMAP_SYNC_KEY]:false});if(statusEl)statusEl.textContent=i.t("Permission for data.basinmap.org was not granted.");return;}
  await chrome.storage.local.set({[BASINMAP_SYNC_KEY]:true});
  try{await syncBasinMapSnapshot(chrome);}catch{if(statusEl)statusEl.textContent=i.t("Could not reach data.basinmap.org; using bundled snapshot.");}
 });
 $("settings-basinmap-now")?.addEventListener("click",async()=>{
  const btn=$("settings-basinmap-now"),statusEl=$("settings-basinmap-status");
  btn.disabled=true;
  try{
   const granted=await chrome.permissions.request({origins:[BASINMAP_ORIGIN]}).catch(()=>false);
   if(!granted){if(statusEl)statusEl.textContent=i.t("Permission for data.basinmap.org was not granted.");return;}
   const res=await syncBasinMapSnapshot(chrome);
   if(res?.ok)await syncBasinMapUi(await chrome.storage.local.get(keys));
   else if(statusEl)statusEl.textContent=i.t("Could not reach data.basinmap.org; using bundled snapshot.");
  }catch{
   if(statusEl)statusEl.textContent=i.t("Could not reach data.basinmap.org; using bundled snapshot.");
  }finally{btn.disabled=false;}
 });
}
for(const [id,key] of [["settings-quotes","quotes"],["settings-context","context"],["settings-common-names","commonNames"]])$(id)?.addEventListener("change",async()=>{
 const stored=await chrome.storage.local.get("matchingSettings");await chrome.storage.local.set({matchingSettings:{...normalizeMatching(stored.matchingSettings),[key]:$(id).checked}});
});
$("settings-toolbar-mode").addEventListener("change",()=>chrome.storage.local.set({[TOOLBAR_MODE]:$("settings-toolbar-mode").value}));
$("settings-theme")?.addEventListener("change",()=>chrome.storage.local.set({uiTheme:$("settings-theme").value}));
$("settings-temp-unit")?.addEventListener("change",()=>chrome.storage.local.set({tempUnit:$("settings-temp-unit").value==="f"?"f":"c"}));
$("settings-lookup").addEventListener("change",()=>chrome.storage.local.set({[LOOKUP_SETTING]:$("settings-lookup").checked}));
const help=await fetchLocal("src/i18n/help-sections.json").then(r=>r.json());
for(const s of help){
 if(!isBasinMapFeatureAvailable()&&/basinmap/i.test(String(s.heading||"")))continue;
 const el=make("article");el.className="help-section";el.dataset.guideKey=s.heading;el.append(make("h3",s.heading),...s.paragraphs.map(t=>make("p",t)));$("help-content").append(el);
}
function filterHelp(){
 const q=$("help-search").value.trim().toLocaleLowerCase();let count=0;
 for(const el of $("help-content").children){
  const s=help.find(item=>item.heading===el.dataset.guideKey);
  const haystack=[s.heading,...s.paragraphs,...[s.heading,...s.paragraphs].map(k=>i.t(k))].join(" ").toLocaleLowerCase();
  el.hidden=!!q&&!haystack.includes(q);if(!el.hidden)count++;
 }$("help-empty").hidden=count!==0;
}
$("help-search").addEventListener("input",filterHelp);i.onChange(filterHelp);
const provenance=await fetchLocal("DATA_SOURCES.json").then(r=>r.json());
const summary=provenance.index;
$("dataset-stats").textContent=summary.taxon_records+" taxon records · "+summary.alias_mappings+" synonym mappings";
const descriptions={col:"Primary taxonomy and synonyms; adapted into a local index.",fishbase:"Accepted-name cross-references, not full species profiles.",iucn:"Global assessment categories and identifiers from the GBIF-hosted checklist.",inat:"Taxonomic identifiers only; no observations or photos.",gbif:"Outbound links and optional verified ID lookup; no occurrence records bundled."};
const titles={col:"Catalogue of Life",fishbase:"FishBase",iucn:"IUCN Red List",inat:"iNaturalist",gbif:"GBIF"};
for(const source of provenance.sources.filter(s=>titles[s.key])){
 const card=make("article");card.className="source-card";
 const link=raw("a",titles[source.key]);link.href=source.doi_url||source.url;link.target="_blank";link.rel="noopener noreferrer";
 card.append(make("strong"),make("p",descriptions[source.key]));card.firstChild.append(link);
 if(source.version)card.append(raw("p",source.version+(source.license_url?" · CC BY 4.0":"")));
 if(source.doi_url){const a=raw("a",source.doi);a.href=source.doi_url;a.target="_blank";a.rel="noopener noreferrer";card.append(a);}
 if(source.license_url){const a=raw("a","CC BY 4.0");a.href=source.license_url;a.target="_blank";a.rel="noopener noreferrer";card.append(" · ",a);}
 if(source.key==="col"){const b=make("button","Source creators");b.dataset.notice="data/source-creators.txt";card.append(make("p"),b);}
 if(source.count!=null&&source.count>0)card.append(make("p",source.count+" taxon records"));
 $("data-sources").append(card);
}
const col="Bánki, O., Roskov, Y., Döring, M., et al. (2026). Catalogue of Life, 2026-10-16 XR. https://doi.org/10.48580/dgzlf. CC BY 4.0. Adapted into local fish taxonomy matching index.";
const software="Murch, K. (2026). Fish Taxonomy Highlighter (v"+chrome.runtime.getManifest().version+"). MIT.";
const all=[software,col,"IUCN (2026). The IUCN Red List of Threatened Species. Version 2026-1. https://doi.org/10.15468/0qnb58. CC BY 4.0.","FishBase, ChecklistBank dataset 1010, 2026-11-01. https://doi.org/10.48580/d37v. CC BY 4.0.","iNaturalist taxonomy archive snapshot 2026-11-01. https://www.inaturalist.org/pages/developers (taxon identifiers).","GBIF (reference links and optional verified identifier lookup): https://www.gbif.org/."].join("\n");
for(const [id,text] of [["software-cite",software],["data-cite",col],["all-cite",all]])$(id).addEventListener("click",async()=>{
 try{await navigator.clipboard.writeText(text);$("cite-status").textContent="Copied";}catch{$("cite-status").textContent="Copy unavailable";}
});
const allowed=new Set(["LICENSE","vendor/pdfjs/LICENSE","vendor/pdf-lib/LICENSE.md","THIRD_PARTY_NOTICES.md","SOFTWARE_DEPENDENCIES.json","DATA-ATTRIBUTION.md","DATA_SOURCES.json","PRIVACY.md","CITATION.cff","data/source-creators.txt"]);
for(const button of document.querySelectorAll("[data-notice]"))button.addEventListener("click",async()=>{
 const file=button.dataset.notice;if(!allowed.has(file))return;
 try{$("notice-text").textContent=await fetchLocal(file).then(r=>r.text());$("notice-heading").textContent=file;$("notice-view").hidden=false;$("notice-view").open=true;$("notice-view").scrollIntoView({block:"start"});}catch{$("cite-status").textContent="File unavailable";}
});
