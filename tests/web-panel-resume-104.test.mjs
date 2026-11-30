import test from "node:test";
import assert from "node:assert/strict";
import {createWebPanelResume,resumeAuthorizedWebPage,webOrigin} from "../panel-web-resume.mjs";
const first="https://killifishcollections.net/collectors/francisco-malumbres/";
const second="https://killifishcollections.net/collectors/feitor-frederico/";
const tab=(url=second,extras={})=>({id:9,active:true,status:"complete",url,...extras});
function worker({current=tab(),settings={},page=null,follow=false,reject=false}={}){
  let currentTab=current,scanner=page;
  const calls=[];
  const api={tabs:{get:async()=>currentTab,sendMessage:async()=>{if(!scanner)throw Error("No receiving end");return scanner;}}};
  const config={autoAll:false,autoSites:[],pausedSites:[],...settings};
  const origin=url=>webOrigin(url)+"/*";
  const run=message=>resumeAuthorizedWebPage({
    api,...message,autoSettings:async()=>config,pageOrigin:origin,
    shouldAuto:(s,o)=>s.autoAll||s.autoSites.includes(o),
    followEnabled:async()=>follow,
    startPage:async(id,mode,missing)=>{calls.push([id,mode,missing]);if(reject)throw Error("Cannot access contents of url");scanner={state:"scanning"};return {ok:true};}
  });
  return {run,calls,setTab(t){currentTab=t;},get scanner(){return scanner;}};
}
test("persistent panel: highlighted collector page -> another collector page; no toolbar click",async()=>{
 const w=worker(),requests=[];let refreshed=0,recovered=0;
 const p=createWebPanelResume({request:m=>{requests.push(m);return w.run(m);},refresh:async()=>refreshed++,onRecovered:()=>recovered++});
 p.observe(tab(first),{state:"ready"});p.invalidate();
 assert.equal(await p.check(tab(second,{status:"loading"}),undefined,2,()=>true),false);
 assert.equal(await p.check(tab(),undefined,2,()=>true),true);
 assert.deepEqual(w.calls,[[9,"manual",true]]);
 assert.equal(requests[0].previousOrigin,"https://killifishcollections.net");
 assert.equal(refreshed,1);assert.equal(recovered,1);
 assert.equal(await p.check(tab(),undefined,2,()=>true),false);
 assert.equal(requests.length,1);
});
test("Off and idle are preserved; new unrelated tabs do not scan in manual mode",async()=>{
 const w=worker(),p=createWebPanelResume({request:w.run,refresh:async()=>{}});
 p.observe(tab(first),{state:"ready"});p.forget(9);p.invalidate();
 assert.equal(await p.check(tab(),undefined,2,()=>true),false);
 assert.deepEqual(w.calls,[]);
 p.observe(tab(first),{state:"ready"});p.invalidate();
 const other=tab("https://example.org/notice");
 w.setTab(other);
 assert.equal(await p.check(other,undefined,3,()=>true),false);
 assert.equal(await p.check(other,{state:"idle"},3,()=>true),false);
 assert.deepEqual(w.calls,[]);
});
test("site auto and follow modes recover missing scanner without previous panel state",async()=>{
 for(const w of [worker({settings:{autoSites:[webOrigin(second)+"/*"]}}),worker({follow:true})]){
  const p=createWebPanelResume({request:w.run,refresh:async()=>{}});
  assert.equal(await p.check(tab(),undefined,1,()=>true),true);
  assert.equal(w.calls.length,1);
 }
});
test("no resume for paused site, inactive tab, native PDF, unknown URL, browser page or explicit idle",async()=>{
 const message={tabId:9,expectedUrl:second,previousOrigin:webOrigin(first)};
 for(const w of [worker({settings:{pausedSites:[webOrigin(second)+"/*"],autoAll:true}}),worker({current:tab(second,{active:false})}),worker({page:{state:"idle"}})]){
  assert.equal((await w.run(message)).resumed,false);assert.deepEqual(w.calls,[]);
 }
 const w=worker({settings:{autoAll:true}});
 const p=createWebPanelResume({request:w.run,refresh:async()=>{}});
 for(const url of ["","chrome://extensions/","https://example.org/doc.pdf"]){
  assert.equal(await p.check(tab(url),undefined,1,()=>true),false);
 }
 assert.deepEqual(w.calls,[]);
});
test("recovery ignores denied access and never rewrites a newer page's status",async()=>{
 const w=worker({reject:true,settings:{autoAll:true}});let recovered=0;
 const p=createWebPanelResume({request:w.run,refresh:async()=>{},onRecovered:()=>recovered++});
 assert.equal(await p.check(tab(),undefined,1,()=>true),false);
 assert.equal(recovered,0);
 let done;
 const deferred=createWebPanelResume({request:()=>new Promise(r=>done=r),refresh:async()=>assert.fail("stale refresh"),onRecovered:()=>assert.fail("stale status")});
 let current=true;
 const attempt=deferred.check(tab(),undefined,1,()=>current);
 current=false;deferred.invalidate();done({ok:true,resumed:true});
 assert.equal(await attempt,false);
});
