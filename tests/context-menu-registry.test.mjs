import test from "node:test";
import assert from "node:assert/strict";
import {createContextMenuRegistry} from "../context-menu-registry.mjs";

const menus={
  "fth-lookup-selection":{title:"Lookup",lookup:true},
  "fth-copy-rich":{title:"Rich"},
  "fth-copy-html":{title:"HTML"},
  "fth-copy-markdown":{title:"Markdown"},
  "fth-copy-species-markdown":{title:"Table"}
};
const origins=["https://*/*","http://*/*"];
function fixture(existing=[],race=false) {
  const items=new Map(existing.map(id=>[id,{title:"Previous"}]));
  const errors=[],created=[];
  let lang="en",activeError=null,racing=race,unchecked=0;
  const chrome={runtime:{get lastError(){const e=activeError;activeError=null;return e;}},contextMenus:{}};
  function complete(cb,message) {
    queueMicrotask(()=>{
      activeError=message?{message}:null;
      if(message)errors.push(message);
      cb();
      if(activeError)unchecked++;
      activeError=null;
    });
  }
  chrome.contextMenus.update=(id,p,cb)=>{
    if(!items.has(id))return complete(cb,"Cannot find menu item "+id);
    items.set(id,{...items.get(id),...p});complete(cb);
  };
  chrome.contextMenus.create=(p,cb)=>{
    created.push(p.id);
    if(racing){racing=false;items.set(p.id,{title:"Other registration"});}
    if(items.has(p.id))return complete(cb,"Cannot create item with duplicate id "+p.id);
    items.set(p.id,p);complete(cb);
  };
  const i18n={start:async()=>{},select:async v=>{lang=v;},t:v=>lang+":"+v};
  return {items,created,errors,unchecked:()=>unchecked,registry:createContextMenuRegistry(chrome,menus,origins,i18n)};
}
test("clean install creates five selection menus and reload updates in place",async()=>{
 const f=fixture();
 await f.registry.install();await f.registry.install();
 assert.equal(f.items.size,5);assert.equal(f.created.length,5);
 assert.deepEqual(f.items.get("fth-copy-rich").documentUrlPatterns,origins);
 assert.equal(f.items.get("fth-lookup-selection").documentUrlPatterns,undefined);
 assert.equal(f.unchecked(),0);
});
test("repeated installs and simultaneous locale changes serialize and preserve IDs",async()=>{
 const f=fixture(Object.keys(menus));
 await Promise.all([f.registry.install(),f.registry.languageChanged("de"),f.registry.install(),f.registry.languageChanged("fr")]);
 assert.equal(f.items.size,5);assert.equal(f.created.length,0);
 for(const [id,p] of f.items)assert.equal(p.title,"fr:"+menus[id].title);
 assert.equal(f.unchecked(),0);
});
test("duplicate ID race safely updates the winning item without an unchecked callback error",async()=>{
 const f=fixture([],true);
 await f.registry.install();
 assert.equal(f.items.size,5);assert.equal(f.items.get("fth-lookup-selection").title,"en:Lookup");
 assert.ok(f.errors.some(e=>e.includes("duplicate id")));
 assert.equal(f.unchecked(),0);
});
