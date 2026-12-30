/* Loaded only on extension-owned pages. The content script never observes
 * the host document; its preview invokes observe on a private shadow root. */
(()=>{
  const applyTheme=v=>{
    if(v==="light"||v==="dark")document.documentElement.dataset.theme=v;
    else delete document.documentElement.dataset.theme;
  };
  const applyTempUnit=v=>{globalThis.fthTempUnit=v==="f"?"f":"c";};
  try{
    if(globalThis.chrome?.storage?.local){
      void chrome.storage.local.get(["uiTheme","tempUnit"]).then(s=>{applyTheme(s?.uiTheme);applyTempUnit(s?.tempUnit);}).catch(()=>{});
      chrome.storage.onChanged?.addListener((changes,area)=>{
        if(area!=="local")return;
        if(changes.uiTheme)applyTheme(changes.uiTheme.newValue);
        if(changes.tempUnit)applyTempUnit(changes.tempUnit.newValue);
      });
    }
  }catch{}
  const i=globalThis.fthI18n;
  if(!i)return;
  const setup=()=>{
    const nav=document.querySelector("[data-fth-language-nav]");
    if(nav)i.mountPicker(nav);
    i.observe(document.documentElement);
    i.onChange(locale=>{document.documentElement.lang=locale.replace("_","-");});
    void i.start();
  };
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",setup,{once:true});
  else setup();
})();
