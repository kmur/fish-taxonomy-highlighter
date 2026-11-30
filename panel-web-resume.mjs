import {webPdfUrl} from "./pdf-navigation.mjs";

export function webOrigin(url){
  try {
    const parsed=new URL(url);
    if(!/^https?:$/.test(parsed.protocol)||webPdfUrl(url))return "";
    return parsed.origin;
  }catch{return "";}
}

// Remember only a panel-observed active scan, not a missing URL or an
// idle/explicitly stopped page. This allows same-site reading continuity
// while the panel is open without requesting another host permission.
export function createWebPanelResume({request,refresh,onRecovered=()=>{}}){
  const origins=new Map();
  let attempted="";
  const inFlight=new Set();
  return {
    observe(tab,result){
      if(!Number.isInteger(tab?.id)||!result)return;
      if(result.state==="idle")origins.delete(tab.id);
      else if(result.state&&webOrigin(tab.url))origins.set(tab.id,webOrigin(tab.url));
    },
    forget(id){origins.delete(id);},
    invalidate(){attempted="";},
    get busy(){return inFlight.size>0;},
    async check(tab,result,generation,isCurrent){
      // A present idle page is an explicit Off, not a missing scanner.
      // Unknown/restricted URLs and PDFs never go down this path.
      if(result||tab?.status!=="complete"||!webOrigin(tab.url)||!isCurrent())return false;
      const key=JSON.stringify([tab.id,tab.url,generation]);
      if(attempted===key||inFlight.has(key))return false;
      attempted=key;inFlight.add(key);
      try{
        const reply=await request({tabId:tab.id,expectedUrl:tab.url,
          previousOrigin:origins.get(tab.id)||""});
        if(!isCurrent()||!reply?.ok||!reply.resumed)return false;
        onRecovered();
        await refresh();
        return true;
      }catch{return false;}
      finally{inFlight.delete(key);}
    }
  };
}

// Run in the worker. Never treat a panel's remembered origin as authority:
// re-read the active tab and rely on Chrome's existing script access.
export async function resumeAuthorizedWebPage({api,tabId,expectedUrl,previousOrigin,
    autoSettings,shouldAuto,pageOrigin,followEnabled,startPage,panelAutoEnabled=async()=>false,cancelled=()=>false}){
  if(!Number.isInteger(tabId)||tabId<=0||!webOrigin(expectedUrl))return {ok:true,resumed:false};
  const eligible=tab=>!cancelled()&&tab?.active!==false&&tab?.status==="complete"&&
    tab?.url===expectedUrl&&Boolean(webOrigin(tab.url));
  const tab=await api.tabs.get(tabId);
  if(!eligible(tab))return {ok:true,resumed:false};
  const settings=await autoSettings(),origin=pageOrigin(tab.url);
  if(settings.pausedSites.includes(origin))return {ok:true,resumed:false};
  const automatic=shouldAuto(settings,origin);
  const sameSite=previousOrigin&&previousOrigin===webOrigin(tab.url);
  if(!automatic&&!sameSite&&!await panelAutoEnabled()&&!await followEnabled(tabId))return {ok:true,resumed:false};
  // Do not race a navigation or restart explicitly stopped highlighting.
  if(!eligible(await api.tabs.get(tabId)))return {ok:true,resumed:false};
  let status;
  try{status=await api.tabs.sendMessage(tabId,{type:"get-page"});}catch{}
  if(status)return {ok:true,resumed:false};
  // startPage uses Chrome's actual existing authority; denial is handled
  // quietly. No permission request or attempt to bypass Chrome access.
  if(!eligible(await api.tabs.get(tabId)))return {ok:true,resumed:false};
  const reply=await startPage(tabId,automatic?"auto":"manual",true);
  return {ok:Boolean(reply?.ok),resumed:Boolean(reply?.ok)};
}
