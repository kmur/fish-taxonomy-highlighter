// Compact switches above the side-panel tabs: highlighting on the current
// tab, and species codes when an enabled pack carries them (AKA). Codes are
// off by default; the switch flips the same per-pack option as Settings.
import {PACK_CHANGE,normalizePackLookup} from "./pack-schema.mjs";
import {FOLLOW_SETTING,BROAD_ORIGINS} from "./navigation-follow.mjs";
export const AKA_PACK_PREFIX="aka-kmi";
export function codePacks(metadata){
  return (metadata||[]).filter(m=>m?.enabled===true&&m.schema_version===2);
}
export function codeSwitchState(metadata){
  const packs=codePacks(metadata),withCodes=packs.filter(m=>(m.coverage?.species_codes||0)>0);
  const aka=packs.some(m=>String(m.pack_id).startsWith(AKA_PACK_PREFIX));
  return {
    visible:withCodes.length>0||aka,
    available:withCodes.length>0,
    on:withCodes.length>0&&withCodes.every(m=>normalizePackLookup(m.lookup_options).speciesCodes),
    label:aka?"AKA codes":"Species codes",
    packs:withCodes
  };
}
export function createQuickSwitches({doc=document,chrome:api=globalThis.chrome,store,notify,getTab,startScan,cancelScan=()=>{},onStatus=()=>{},onScope=()=>{}}){
  const $=id=>doc.getElementById(id);
  const highlight=$("switch-highlight"),codes=$("switch-codes"),codesRow=$("switch-codes-row"),codesNote=$("switch-codes-note");
  // With the AKA pack enabled the on/off switch becomes All fish / AKA only / Off.
  const scopeGroup=$("highlight-scope"),scopeButtons=scopeGroup?[...scopeGroup.querySelectorAll("button[data-scope]")]:[];
  let scope="all",pageOn=false,pageAvailable=true,akaMode=false;
  function paintScope(){
    if(!scopeGroup)return;
    scopeGroup.hidden=!akaMode;
    if(highlight)highlight.closest("label").hidden=akaMode||!pageAvailable;
    const current=pageAvailable&&!pageOn?"off":scope;
    for(const b of scopeButtons){
      b.setAttribute("aria-pressed",String(b.dataset.scope===current));
      if(b.dataset.scope==="off")b.hidden=!pageAvailable; // PDF reader and browser pages: no Off
    }
  }
  for(const b of scopeButtons)b.addEventListener("click",async()=>{
    const want=b.dataset.scope,tab=getTab();
    if(want==="off"){cancelScan();if(tab!=null)await api.tabs.sendMessage(tab,{type:"clear-page"}).catch(()=>{});pageOn=false;paintScope();return;}
    scope=want;paintScope();
    await api.storage?.local?.set?.({highlightScope:want});
    onScope(want);
    if(pageAvailable&&!pageOn&&tab!=null){try{await startScan(tab);}catch(error){onStatus(error?.message||"Scan unavailable.",true);}}
  });
  let state={visible:false,available:false,on:false,packs:[]},busy=false;
  async function refreshCodes(){
    let metadata=[];try{metadata=store.available?await store.list():[];}catch{}
    state=codeSwitchState(metadata);
    codesRow.hidden=!state.visible;
    codes.checked=state.on;codes.disabled=!state.available||busy;
    codesRow.querySelector("[data-label]").textContent=state.label;
    codesNote.hidden=state.available;
    akaMode=codePacks(metadata).some(m=>String(m.pack_id).startsWith(AKA_PACK_PREFIX));
    if(!akaMode&&scope==="aka"){scope="all";void api.storage?.local?.set?.({highlightScope:"all"});onScope("all");}
    paintScope();
    return state;
  }
  codes.addEventListener("change",async()=>{
    const want=codes.checked;busy=true;codes.disabled=true;
    try{
      for(const m of state.packs)await store.setLookupOptions(m.pack_id,{...normalizePackLookup(m.lookup_options),speciesCodes:want});
      await notify();
    }catch(error){codes.checked=!want;onStatus(error?.message||"Reference pack update failed.",true);}
    finally{busy=false;await refreshCodes();}
  });
  // Highlighting reflects the tab's scan state; off clears badges and stops
  // the page scanner on this tab until switched back on.
  function setHighlight(page){pageOn=Boolean(page&&page.state&&page.state!=="idle");paintScope();if(!highlight)return;highlight.checked=Boolean(page&&page.state&&page.state!=="idle");}
  highlight?.addEventListener("change",async()=>{
    const tab=getTab();if(tab==null){highlight.checked=false;return;}
    highlight.disabled=true;
    try{
      if(highlight.checked){
        const ok=await startScan(tab);
        if(ok===false&&tab===getTab())highlight.checked=pageOn;
      }else {cancelScan();await api.tabs.sendMessage(tab,{type:"clear-page"}).catch(()=>{});}
    }catch(error){
      if(tab===getTab()){highlight.checked=pageOn;onStatus(error?.message||"Scan unavailable.",true);}
    }finally{highlight.disabled=!pageAvailable;}
  });
  api.storage?.onChanged?.addListener((changes,area)=>{if(area==="local"&&changes[PACK_CHANGE])void refreshCodes();});
  // Keep on as I browse: highlighting follows links and navigation. Chrome
  // access to all sites is requested inside the click (a user gesture).
  const follow=$("switch-follow");
  async function paintFollow(){
    if(!follow)return;
    let on=false;
    try{on=(await api.storage.local.get(FOLLOW_SETTING))[FOLLOW_SETTING]===true&&await api.permissions.contains({origins:BROAD_ORIGINS});}catch{}
    follow.checked=on;
  }
  follow?.addEventListener("change",()=>{
    const want=follow.checked;
    if(!want){void api.storage.local.set({[FOLLOW_SETTING]:false}).then(paintFollow);return;}
    let asked;try{asked=api.permissions.request({origins:BROAD_ORIGINS});}catch(error){asked=Promise.reject(error);}
    Promise.resolve(asked).then(async granted=>{
      if(!granted){onStatus("Chrome access to all sites is needed to keep highlighting as you browse.",true);}
      await api.storage.local.set({[FOLLOW_SETTING]:Boolean(granted)});
    }).catch(error=>onStatus(error?.message||"Site access was not granted.",true)).finally(paintFollow);
  });
  void paintFollow();
  // Webpage highlighting only; hidden in the PDF reader and on browser pages.
  return {refreshCodes,setHighlight,setAvailable(ok){pageAvailable=Boolean(ok);paintScope();if(!highlight)return;highlight.disabled=!ok;highlight.closest("label").hidden=!ok||akaMode;},
    async loadScope(){try{scope=(await api.storage?.local?.get?.("highlightScope"))?.highlightScope==="aka"?"aka":"all";}catch{}paintScope();onScope(scope);return scope;},
    get scope(){return scope;}};
}
