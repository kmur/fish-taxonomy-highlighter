import {pdfOrigin,webPdfUrl} from "./pdf-navigation.mjs";

// Cache only current, Chrome-verified permission results in this UI's
// lifetime. Never use stored preferences as proof of a browser grant.
export function createPdfAccessState(api) {
  const allowed=new Set(), revisions=new Map();
  const bump=origin=>{const next=(revisions.get(origin)||0)+1;revisions.set(origin,next);return next;};
  function invalidate(){
    for(const origin of revisions.keys())bump(origin);
    allowed.clear();
  }
  async function check(url) {
    const origin=pdfOrigin(url);
    if(!origin)return false;
    const revision=bump(origin);
    let granted=false;
    try{granted=await api.permissions.contains({origins:[origin]});}catch{}
    if(revisions.get(origin)===revision){
      if(granted)allowed.add(origin);else allowed.delete(origin);
    }
    return granted;
  }
  function requestOnClick(url) {
    const origin=pdfOrigin(url);
    if(!origin)return Promise.reject(Error("Use an HTTP or HTTPS PDF URL without embedded credentials."));
    if(allowed.has(origin))return Promise.resolve(true);
    const revision=bump(origin);
    // This must be invoked directly from the user gesture, not after an await.
    return Promise.resolve(api.permissions.request({origins:[origin]})).then(async granted=>{
      if(granted)await check(url); // onAdded may have invalidated the first revision
      if(revisions.get(origin)===revision){
        if(granted)allowed.add(origin);else allowed.delete(origin);
      }
      return granted;
    });
  }
  api.permissions.onAdded?.addListener(invalidate);
  api.permissions.onRemoved?.addListener(invalidate);
  return {check,requestOnClick,invalidate};
}

// Known native PDF: start the worker intent and browser consent in the same
// click, before awaiting either. The worker independently verifies the source
// tab and actual permission, then launches at most one reader.
export async function openKnownPdfFromClick(api,access,tabId,value) {
  const url=webPdfUrl(value);
  if(!Number.isInteger(tabId)||!url)throw Error("The active PDF changed; open it again.");
  let prepare,permission;
  try{
    prepare=api.runtime.sendMessage({type:"prepare-pdf-open",tabId,url});
    permission=access.requestOnClick(url);
    const [prepared,granted]=await Promise.allSettled([prepare,permission]);
    if(prepared.status==="rejected")throw prepared.reason;
    if(prepared.value?.error)throw Error(prepared.value.error);
    if(granted.status==="rejected")throw granted.reason;
    if(!granted.value)throw Error("Site access declined; open a local copy instead.");
    const done=await api.runtime.sendMessage({type:"finish-pdf-open"});
    if(done?.error)throw Error(done.error);
    if(done?.pending){
      // A cached grant was revoked (or Chrome withheld it) while this UI
      // remained open. Do not open a blank reader or auto-prompt on reload.
      access.invalidate();
      throw Error("Choose Open to grant access to this PDF site.");
    }
    return {ok:true};
  }catch(error){
    // Wait for preparation to settle before cancelling the worker intent;
    // a declined/failed permission cannot leave a pending automatic launch.
    await Promise.resolve(prepare).catch(()=>{});
    if(permission)await Promise.resolve(permission).catch(()=>{});
    await api.runtime.sendMessage({type:"cancel-pdf-open"}).catch(()=>{});
    throw error;
  }
}
