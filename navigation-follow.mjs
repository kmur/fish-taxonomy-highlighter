// "Keep highlighting as I browse": highlighting follows the user's own
// navigation. A tab whose page is highlighted stays highlighted when it
// loads another page (any site), and a tab opened from it by a link starts
// highlighted too. Choosing Off on a page stops it for that tab. Needs
// Chrome access to all sites (asked once, from the side panel switch).
export const FOLLOW_SETTING="followNavigation";
export const FOLLOW_TABS="fthFollowTabs";
export const BROAD_ORIGINS=["http://*/*","https://*/*"];
const web=url=>/^https?:\/\//i.test(String(url||""));
export function createNavigationFollow({api,startPage,skip=async()=>false}){
  let tabs=null,chain=Promise.resolve();
  const load=async()=>{if(!tabs){let saved={};try{saved=(await api.storage.session.get(FOLLOW_TABS))[FOLLOW_TABS]||{};}catch{}tabs=new Map(Object.entries(saved).map(([k,v])=>[Number(k),v]));}return tabs;};
  const save=()=>api.storage.session.set({[FOLLOW_TABS]:Object.fromEntries(tabs)}).catch(()=>{});
  const serial=work=>(chain=chain.then(work,work));
  async function enabled(){
    try{
      if((await api.storage.local.get(FOLLOW_SETTING))[FOLLOW_SETTING]!==true)return false;
      return await api.permissions.contains({origins:BROAD_ORIGINS});
    }catch{return false;}
  }
  return {
    // From the page script: is highlighting on in this tab right now?
    report(tabId,active){return serial(async()=>{const t=await load();if(active)t.set(tabId,true);else t.delete(tabId);await save();});},
    created(tab){return serial(async()=>{
      const t=await load();
      if(tab?.id==null||tab.openerTabId==null||!t.has(tab.openerTabId)||!(await enabled()))return;
      t.set(tab.id,true);await save();
    });},
    async updated(tabId,info,tab){
      if(info?.status!=="complete"||!web(tab?.url))return false;
      const t=await serial(load);
      if(!t.has(tabId)||!(await enabled())||await skip(tab))return false;
      try{await startPage(tabId);return true;}catch{return false;}
    },
    removed(tabId){return serial(async()=>{const t=await load();if(t.delete(tabId))await save();});},
    has:async tabId=>(await serial(load)).has(tabId)
  };
}
