// Optional, explicit browsing mode. Unlike global auto-scan, only the
// visible persistent side panel initiates new scans in this mode.
import {BROAD_ORIGINS} from "./navigation-follow.mjs";
export const PANEL_AUTO_SCAN="panelAutoScan";
export async function panelAutoScanEnabled(api){
  try{
    return (await api.storage.local.get(PANEL_AUTO_SCAN))[PANEL_AUTO_SCAN]===true &&
      (await api.permissions.contains({origins:BROAD_ORIGINS}))===true;
  }catch{return false;}
}
// Call directly from the user's toggle gesture, before any asynchronous
// work. Chrome owns consent; a locally stored preference is not a grant.
export async function setPanelAutoScanFromClick(api,enabled){
  if(!enabled){
    await api.storage.local.set({[PANEL_AUTO_SCAN]:false});
    return false;
  }
  const granted=await api.permissions.request({origins:BROAD_ORIGINS});
  await api.storage.local.set({[PANEL_AUTO_SCAN]:granted===true});
  return granted===true;
}
