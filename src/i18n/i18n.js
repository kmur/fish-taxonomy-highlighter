/* Runtime locale service, isolated to extension-owned UI. No network
 * translation service; content scripts request packaged dictionaries from
 * the extension worker rather than expose them to the host website. */
(()=>{
  if(globalThis.fthI18n) return;
  const LOCALES=Object.freeze({en:"English",es:"Español",fr:"Français",de:"Deutsch",pt_BR:"Português (BR)",pt_PT:"Português (PT)",zh_CN:"简体中文",zh_TW:"繁體中文",ru:"Русский"});
  const valid=value=>value==="auto"||Object.hasOwn(LOCALES,value)?value:"en";
  function resolve(value,browser=globalThis.navigator?.language||"en"){
    if(value!=="auto")return valid(value);
    const code=String(browser).replaceAll("-","_").toLowerCase();
    if(code.startsWith("zh"))return /(?:hant|tw|hk|mo)/.test(code)?"zh_TW":"zh_CN";
    if(code.startsWith("pt"))return /(?:_pt|_ao|_mz)/.test(code)?"pt_PT":"pt_BR";
    return valid(code.split("_")[0]);
  }
  let preference="en",locale="en",dictionary={},english={},revision=0,templates=[],initialized;
  const cache=new Map(),listeners=new Set(),roots=new Map();
  const nodes=new WeakMap(),attributes=new WeakMap();
  const esc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
  const interpolate=(pattern,vars)=>String(pattern).replace(/\{(\w+)\}/g,(all,key)=>Object.hasOwn(vars||{},key)?String(vars[key]):all);
  const t=(key,vars={})=>interpolate(dictionary[key]??english[key]??key,vars);
  const number=value=>Number(value).toLocaleString(locale.replace("_","-"));
  const date=value=>new Date(value).toLocaleString(locale.replace("_","-"));
  async function load(code){
    if(!cache.has(code)){
      const promise=(async()=>{
        if(!globalThis.chrome?.runtime) return {};
        if(globalThis.location?.protocol==="http:"||globalThis.location?.protocol==="https:"){
          const response=await chrome.runtime.sendMessage({type:"fth-localization",locale:code});
          if(!response?.dictionary) throw Error("Local dictionary unavailable");
          return response.dictionary;
        }
        const response=await fetch(chrome.runtime.getURL("src/i18n/locales/"+code+".json"));
        if(!response.ok)throw Error("Local dictionary unavailable");
        return response.json();
      })();
      cache.set(code,promise);
      promise.catch(()=>cache.delete(code));
    }
    return cache.get(code);
  }
  function compile(){
    templates=Object.keys(english).filter(key=>/\{\w+\}/.test(key)).map(key=>{
      const names=[];
      const segments=key.split(/(\{\w+\})/g).map(s=>{
        const m=s.match(/^\{(\w+)\}$/);
        if(!m)return esc(s);
        names.push(m[1]);
        return ["n","total","end"].includes(m[1])?"([\\d.,\\u00a0\\u202f]+|—)":"(.+?)";
      });
      return {key,names,regex:new RegExp("^"+segments.join("")+"$")};
    }).sort((a,b)=>b.key.replace(/\{\w+\}/g,"").length-a.key.replace(/\{\w+\}/g,"").length);
  }
  function exact(s,ctx){
    const {english,templates,t,number}=ctx;
    if(Object.hasOwn(english,s))return t(s);
    if(Object.hasOwn(english,s.replaceAll("’","'")))return t(s.replaceAll("’","'"));
    for(const {key,names,regex} of templates){
      const match=regex.exec(s);
      if(match){
        const vars=Object.fromEntries(names.map((name,i)=>[name,match[i+1]]));
        // Count formatting never touches identifiers or scientific text.
        for(const n of ["n","total","end"])if(/^\d+$/.test(vars[n]||"")) vars[n]=number(Number(vars[n]));
        return t(key,vars);
      }
    }
    return undefined;
  }
  function localize(value,ctx={english,templates,t,number,locale}){
    const {english,t,locale}=ctx;
    if(typeof value!=="string"||locale==="en"||!value.trim())return value;
    const raw=value.trim(),leading=value.slice(0,value.indexOf(raw)),trailing=value.slice(value.indexOf(raw)+raw.length);
    let result;
    // Exact phrases take precedence, including phrases containing slashes.
    // Multi-field strings recurse on known UI separators; a slash is only
    // used for an environment list, never to split scientific expressions.
    if(Object.hasOwn(english,raw))result=t(raw);
    else{
      const parts=raw.split(/( · | \| |; )/);
      if(parts.length>1){
        const mapped=parts.map((part,i)=>i%2?part:localize(part,ctx));
        if(mapped.some((part,i)=>part!==parts[i]))result=mapped.join("");
      }
      if(result===undefined)result=exact(raw,ctx);
      if(result===undefined){
        const environments=raw.split(" / ");
        if(environments.length>1&&environments.every(part=>["Freshwater","Brackish","Marine","Terrestrial"].includes(part)))result=environments.map(part=>t(part)).join(" / ");
      }
    }
    return result===undefined?value:leading+result+trailing;
  }
  function snapshot(){
    const dict=dictionary,en=english,lang=locale,compiled=templates;
    const ctx={english:en,locale:lang,templates:compiled,t:(key,vars={})=>interpolate(dict[key]??en[key]??key,vars),number:value=>Number(value).toLocaleString(lang.replace("_","-"))};
    return {locale:lang,t:ctx.t,localize:value=>localize(value,ctx)};
  }
  // Localize only UI, never webpage content or OCR/source-body/Latin name
  // nodes. Callers may mark any author/user data with data-no-i18n.
  const protectedSelector="[data-no-i18n],.source-body,.ocr-layer,.pdf-ocr-layer,.species-name,.lookup-name,.lookup-lineage,.lineage,.source-title,#pdf-bookmark-list,[contenteditable],script,style,textarea,code,pre";
  const protectedNode=el=>!!el?.closest?.(protectedSelector);
  const attrs=["title","aria-label","placeholder","alt"];
  function updateText(node){
    if(protectedNode(node.parentElement))return;
    const current=node.nodeValue,previous=nodes.get(node);
    const source=previous&&previous.rendered===current?previous.source:current;
    const rendered=localize(source);
    nodes.set(node,{source,rendered});
    if(current!==rendered)node.nodeValue=rendered;
  }
  function updateAttributes(el){
    if(protectedNode(el))return;
    let saved=attributes.get(el);
    if(!saved){saved={};attributes.set(el,saved);}
    for(const name of attrs){
      const current=el.getAttribute(name);
      if(current===null){delete saved[name];continue;}
      const prev=saved[name],source=prev?.rendered===current?prev.source:current,rendered=localize(source);
      saved[name]={source,rendered};
      if(rendered!==current)el.setAttribute(name,rendered);
    }
  }
  function apply(root){
    if(!root)return;
    if(root.nodeType===3){updateText(root);return;}
    if(root.nodeType===1&&protectedNode(root))return;
    if(root.nodeType===1)updateAttributes(root);
    for(const child of root.childNodes||[]) apply(child);
  }
  function originalText(el){
    if(!el)return "";
    return [...el.childNodes].map(n=>n.nodeType===3?(nodes.get(n)?.rendered===n.nodeValue?nodes.get(n).source:n.nodeValue):n.textContent).join("");
  }
  function observe(root){
    if(!root||roots.has(root))return;
    apply(root);
    if(!globalThis.MutationObserver)return;
    const observer=new MutationObserver(mutations=>{
      for(const change of mutations){
        if(change.type==="characterData")updateText(change.target);
        else if(change.type==="attributes")updateAttributes(change.target);
        else for(const node of change.addedNodes)apply(node);
      }
    });
    observer.observe(root,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:attrs});
    roots.set(root,observer);
  }
  function onChange(callback){listeners.add(callback);return ()=>listeners.delete(callback);}
  async function select(value){
    const request=++revision;preference=valid(value);
    const desired=resolve(preference);
    let en={},next={};
    try{en=await load("en");next=desired==="en"?en:await load(desired);}
    catch{next=en;}
    if(request!==revision)return;
    english=en;dictionary=next;locale=next===en&&desired!=="en"?"en":desired;compile();
    for(const root of roots.keys())apply(root);
    for(const callback of listeners)try{callback(locale,preference);}catch(error){console.warn(error);}
  }
  function start(){
    if(initialized)return initialized;
    if(!globalThis.chrome?.storage?.local)return Promise.resolve();
    const before=revision;
    chrome.storage.onChanged?.addListener((changes,area)=>{
      if(area==="local"&&changes.uiLanguage)void select(changes.uiLanguage.newValue);
    });
    initialized=chrome.storage.local.get("uiLanguage").then(v=>{
      if(before===revision)return select(v.uiLanguage||"en");
    }).catch(()=>select("en"));
    return initialized;
  }
  function mountPicker(container){
    const doc=container.ownerDocument,label=doc.createElement("label"),caption=doc.createElement("span"),picker=doc.createElement("select");
    label.className="fth-language-picker";caption.textContent="🌐";caption.setAttribute("aria-hidden","true");
    picker.setAttribute("aria-label","Language");picker.title="Language";
    const auto=doc.createElement("option");auto.value="auto";auto.textContent="Browser language";picker.append(auto);
    for(const [code,name] of Object.entries(LOCALES)){const opt=doc.createElement("option");opt.value=code;opt.textContent=name;opt.dataset.noI18n="";picker.append(opt);}
    picker.value=preference;label.append(caption,picker);container.append(label);
    picker.addEventListener("change",async()=>{
      const value=valid(picker.value);
      await select(value); // immediate local switch; broadcast persisted preference
      try{if(globalThis.chrome?.storage?.local)await chrome.storage.local.set({uiLanguage:value});}catch{picker.value=preference;}
    });
    onChange(()=>{picker.value=preference;});
    return picker;
  }
  globalThis.fthI18n={LOCALES,valid,resolve,t,localize,snapshot,number,date,apply,observe,originalText,onChange,select,start,mountPicker,get locale(){return locale;},get preference(){return preference;}};
})();
