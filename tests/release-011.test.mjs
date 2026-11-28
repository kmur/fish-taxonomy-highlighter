import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import {createHash} from "node:crypto";
import {resolveColResult,colCacheKey} from "../col-links.mjs";
import {applyToolbarMode,normalizeToolbarMode} from "../toolbar-mode.mjs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url));
const record={id:42,name:"Aphyosemion australe",rank:"species",lineage:[{id:7,name:"Aphyosemion",rank:"genus"},{id:42,name:"Aphyosemion australe",rank:"species"}]};
const key=colCacheKey(record);
const verified={usage:{canonicalName:record.name,rank:"SPECIES",status:"ACCEPTED",key:"FL4M"},synonym:false,diagnostics:{matchType:"EXACT"},classification:[{rank:"GENUS",name:"Aphyosemion"}]};
function local(initial={}){
 const values={...initial};
 return {values,get:async k=>({[k]:values[k]}),set:async v=>Object.assign(values,v)};
}
const offline={online:()=>false},online={online:()=>true};
test("offline resolution uses bundled and cached IDs without any network request; stale IDs not used",async()=>{
 let requests=0;const request=()=>{requests++;throw Error("unexpected request");};
 assert.deepEqual(await resolveColResult({...record,col_id:"FL4M"},local(),request,offline),{status:"bundled",id:"FL4M"});
 assert.deepEqual(await resolveColResult(record,local({[key]:{id:"FL4M",time:Date.now()}}),request,offline),{status:"cached",id:"FL4M"});
 assert.deepEqual(await resolveColResult(record,local({[key]:{id:"FL4M",time:Date.now()-31*86400000}}),request,offline),{status:"offline",id:null});
 assert.deepEqual(await resolveColResult(record,local(),request,offline),{status:"offline",id:null});
 assert.equal(requests,0);
});
test("failed lookup produces actionable statuses without storing a guessed ID, then retries successfully",async()=>{
 const storage=local();
 assert.equal((await resolveColResult(record,storage,async()=>{throw new TypeError("Failed to fetch");},online)).status,"network-error");
 assert.equal((await resolveColResult(record,storage,async()=>({ok:false,status:503}),online)).status,"service-error");
 assert.equal((await resolveColResult(record,storage,async()=>({ok:true,json:async()=>({...verified,synonym:true})}),online)).status,"no-match");
 assert.equal((await resolveColResult(record,storage,async()=>({ok:true,json:async()=>({...verified,classification:[]})}),online)).status,"no-match");
 assert.deepEqual(storage.values,{});
 assert.deepEqual(await resolveColResult(record,storage,async()=>({ok:true,json:async()=>verified}),online),{status:"verified",id:"FL4M"});
 assert.equal(storage.values[key].id,"FL4M");
});
test("timeout aborts an unresolved request; no cache write",async()=>{
 const storage=local();let signal;
 const result=await resolveColResult(record,storage,(_url,options)=>{signal=options.signal;return new Promise(()=>{});},{...online,timeoutMs:10});
 assert.deepEqual(result,{status:"timeout",id:null});assert.equal(signal.aborted,true);assert.deepEqual(storage.values,{});
});
test("default and persisted toolbar preference configure mutually exclusive native panel and popup",async()=>{
 const calls=[],api={action:{setPopup:async v=>calls.push(["popup",v.popup])},sidePanel:{setPanelBehavior:async v=>calls.push(["panel",v.openPanelOnActionClick])}};
 assert.equal(normalizeToolbarMode(undefined),"panel");
 assert.equal(normalizeToolbarMode("invalid"),"panel");
 await applyToolbarMode(api,undefined);assert.deepEqual(calls.splice(0),[["popup",""],["panel",false]]);
 await applyToolbarMode(api,"popup");assert.deepEqual(calls.splice(0),[["panel",false],["popup","popup.html"]]);
 await applyToolbarMode(api,"panel");assert.deepEqual(calls.splice(0),[["popup",""],["panel",false]]);
 const manifest=JSON.parse(read("manifest.json"));assert.equal(manifest.action.default_popup,undefined);assert.equal(manifest.offline_enabled,true);
});
test("panel controls reuse the actual popup and include direct scan, PDF and settings controls",()=>{
 const panel=read("panel.html").toString(),script=read("panel.mjs").toString();
 for(const id of ["panel-matches","panel-controls","panel-scan","panel-pdf","panel-control-frame"])assert.ok(panel.includes('id="'+id+'"'));
 assert.match(script,/popup\.html.*\?panel=1/);assert.match(script,/event\.source===frame\.contentWindow/);
 assert.match(read("popup.html").toString(),/id="open-panel"/);
 assert.match(read("settings.html").toString(),/id="settings-toolbar-mode"/);
});
test("all shipped software artifacts and retained original notices have verifiable hashes",()=>{
 const data=JSON.parse(read("SOFTWARE_DEPENDENCIES.json"));
 for(const item of data.artifacts){const bytes=read(item.path);assert.equal(bytes.length,item.byte_count);assert.equal(createHash("sha256").update(bytes).digest("hex"),item.sha256,item.path);}
 for(const component of data.components)for(const notice of component.notice_paths)assert.ok(read(notice).length>100);
 assert.deepEqual(data.components.filter(x=>x.name==="pako").map(x=>x.version),["1.0.10","1.0.11"]);
 assert.equal(data.audit_complete,true);
 assert.match(read("CITATION.cff").toString(),/iNaturalist Taxonomy Darwin Core Archive/);
});
