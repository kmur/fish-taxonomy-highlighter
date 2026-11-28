// Shared webpage research-capture logic for the service worker and
// web-export.html. No top-level chrome.* access: every function receives the
// extension API object so it can be exercised with fakes in tests.

export const CAPTURE_SCRIPTS=["src/i18n/i18n.js","reference-links.js","research-export.js","selection-export.js"];

export const CAPTURE_MESSAGES={
  "invalid-tab":"No source tab was provided. Use Export webpage… from the side panel.",
  "tab-closed":"Source tab was closed. Reopen the webpage and try again.",
  "restricted":"This browser page cannot be captured.",
  "permission":"Access to this website is needed. Select Capture preview to allow it.",
  "permission-reopen":"Access to this website is needed. Reopen the webpage and use Export webpage… from the side panel.",
  "permission-denied":"Access to this website was not granted, so it cannot be captured.",
  "no-response":"The webpage did not respond. Reload the source tab and try again.",
  "unavailable":"Capture unavailable. Keep the source webpage open."
};

export class CaptureError extends Error{
  constructor(code,message){super(message||CAPTURE_MESSAGES[code]||CAPTURE_MESSAGES.unavailable);this.code=code;}
}

// Tab IDs arrive as query-string text. Accept only plain positive integers.
export function parseTabId(raw){
  const text=String(raw??"");
  if(!/^[1-9][0-9]{0,9}$/.test(text))return null;
  const id=Number(text);
  return Number.isSafeInteger(id)?id:null;
}

export function restrictedUrl(url){
  if(!url)return false; // unknown URL (no host access yet): let injection decide
  let parsed;try{parsed=new URL(url);}catch{return true;}
  if(!/^https?:$/.test(parsed.protocol))return true;
  const host=parsed.hostname;
  return host==="chromewebstore.google.com"
    ||(host==="chrome.google.com"&&parsed.pathname.startsWith("/webstore"))
    ||(host==="microsoftedge.microsoft.com"&&parsed.pathname.startsWith("/addons"));
}

export function classifyCaptureError(error){
  const text=String(error?.message??error??"");
  if(/No tab with id|tab was closed|Tabs cannot be edited/i.test(text))return "tab-closed";
  if(/chrome:\/\/|edge:\/\/|about:|devtools:|chrome-extension:\/\/|extensions gallery|cannot be scripted|webstore/i.test(text))return "restricted";
  if(/Cannot access|permission|host/i.test(text))return "permission";
  if(/Receiving end does not exist|message port closed|Could not establish connection|Frame with ID/i.test(text))return "no-response";
  return null;
}
const wrap=(error,fallback)=>{const code=classifyCaptureError(error)||fallback;return new CaptureError(code,code?undefined:error?.message);};

// Ask the selection/research content script in a frame for a payload,
// injecting it on demand. A scanned page already runs page.js, whose
// onMessage listener ignores "research-selection" without responding; Chrome
// then resolves sendMessage with undefined rather than rejecting. Both
// "no receiver" (rejection) and "no response" (undefined) must inject.
export async function requestSelection(api,tabId,frameId,message){
  const request={type:"research-selection",...message},options={frameId};
  let result=await api.tabs.sendMessage(tabId,request,options).catch(()=>undefined);
  if(result===undefined){
    try{await api.scripting.executeScript({target:{tabId,frameIds:[frameId]},files:CAPTURE_SCRIPTS});}
    catch(error){throw wrap(error,null);}
    try{result=await api.tabs.sendMessage(tabId,request,options);}
    catch(error){throw wrap(error,"no-response");}
  }
  if(result==null)throw new CaptureError("no-response");
  if(result.error)throw new Error(result.error); // content-level message, e.g. no readable text
  return result;
}

export async function captureWebResearch(api,message){
  const tabId=message?.tabId;
  if(!Number.isSafeInteger(tabId)||tabId<=0)throw new CaptureError("invalid-tab");
  const tab=await api.tabs.get(tabId).catch(()=>null);
  if(!tab)throw new CaptureError("tab-closed");
  if(restrictedUrl(tab.url))throw new CaptureError("restricted");
  return requestSelection(api,tabId,0,{source:"web-pdf",scope:message.scope,options:message.options,copy:false});
}

// web-export.html controller. DOM-free: the page supplies callbacks.
export function createCaptureController({api,tabId,origin,readOptions,render,setStatus,setBusy,setPrintable}){
  let serial=0,needsPermission=false,ready=false;
  async function capture({gesture=false}={}){
    const token=++serial;
    if(tabId==null){setPrintable(false);setStatus(CAPTURE_MESSAGES["invalid-tab"]);return {ok:false,code:"invalid-tab"};}
    // chrome.permissions.request must be the first await inside the click.
    if(gesture&&needsPermission&&origin){
      let granted=false;
      try{granted=await api.permissions.request({origins:[origin]});}catch{}
      if(token!==serial)return {ok:false,stale:true};
      if(!granted){setStatus(CAPTURE_MESSAGES["permission-denied"]);return {ok:false,code:"permission"};}
      needsPermission=false;
    }
    const {scope,options}=readOptions();
    setBusy(true);setPrintable(false);setStatus("Capturing and matching readable text…");
    let response;
    try{response=await api.runtime.sendMessage({type:"capture-web-research",tabId,scope,options});}
    catch(error){response={error:error?.message,code:classifyCaptureError(error)};}
    if(token!==serial)return {ok:false,stale:true};
    setBusy(false);
    if(response?.payload){
      let notes;
      try{notes=await render(response.payload,options);}
      catch(error){setStatus(error?.message||CAPTURE_MESSAGES.unavailable);return {ok:false,code:"render"};}
      if(token!==serial)return {ok:false,stale:true};
      ready=true;setPrintable(true);
      setStatus("Preview ready. Review the captured material before printing or sharing.",Array.isArray(notes)?notes:[]);
      return {ok:true,notes};
    }
    const code=response?.code||null;
    if(code==="permission")needsPermission=true;
    const text=code==="permission"?CAPTURE_MESSAGES[origin?"permission":"permission-reopen"]
      :CAPTURE_MESSAGES[code]||response?.error||CAPTURE_MESSAGES.unavailable;
    setStatus(text);
    return {ok:false,code};
  }
  return {capture,get ready(){return ready;},get needsPermission(){return needsPermission;}};
}

export const exportHandoffKey=tabId=>"fth-web-export:"+tabId;
export function originPattern(url){
  try{const u=new URL(url);return /^https?:$/.test(u.protocol)?u.origin+"/*":null;}catch{return null;}
}
