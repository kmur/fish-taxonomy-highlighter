import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {PANEL_AUTO_SCAN,panelAutoScanEnabled,setPanelAutoScanFromClick} from "../panel-auto-scan.mjs";
import {BROAD_ORIGINS} from "../navigation-follow.mjs";
import {createWebPanelResume,resumeAuthorizedWebPage,webOrigin} from "../panel-web-resume.mjs";

function fixture({granted=false,stored=false,approve=true}={}){
 const events=[],data={[PANEL_AUTO_SCAN]:stored};
 return {events,data, revoke(){granted=false;},api:{
   permissions:{contains:async p=>{assert.deepEqual(p.origins,BROAD_ORIGINS);return granted;},
     request:p=>{assert.deepEqual(p.origins,BROAD_ORIGINS);events.push("request");granted=approve;return Promise.resolve(granted);}},
   storage:{local:{get:async()=>data,set:async values=>{events.push("save");Object.assign(data,values);}}}
 }};
}
test("one-time opt-in requests consent synchronously from the switch; preference by itself is not access",async()=>{
 const f=fixture({stored:true});
 assert.equal(await panelAutoScanEnabled(f.api),false);
 const pending=setPanelAutoScanFromClick(f.api,true);
 assert.deepEqual(f.events,["request"],"request before any asynchronous work");
 assert.equal(await pending,true);
 assert.deepEqual(f.events,["request","save"]);
 assert.equal(await panelAutoScanEnabled(f.api),true);
 // Re-read after navigation/reload; no new prompt.
 assert.equal(await panelAutoScanEnabled(f.api),true);
 assert.deepEqual(f.events,["request","save"]);
 f.revoke();assert.equal(await panelAutoScanEnabled(f.api),false);
});
test("denial leaves mode disabled; switching off never requests permissions or changes global auto settings",async()=>{
 const f=fixture({approve:false});assert.equal(await setPanelAutoScanFromClick(f.api,true),false);
 assert.equal(f.data[PANEL_AUTO_SCAN],false);
 const enabled=fixture({stored:true,granted:true});
 assert.equal(await setPanelAutoScanFromClick(enabled.api,false),false);
 assert.deepEqual(enabled.events,["save"]);assert.equal(await panelAutoScanEnabled(enabled.api),false);
 assert.deepEqual(Object.keys(enabled.data),[PANEL_AUTO_SCAN]);
});
test("enabled sidebar scans across sites and tabs without another icon click; disabled and revoked do not",async()=>{
 const f=fixture({granted:true,stored:true});
 let current={id:3,url:"https://killifishcollections.net/collectors/feitor-frederico/",active:true,status:"complete"};
 const scans=[],pausedSites=[];
 const run=message=>resumeAuthorizedWebPage({
   api:{tabs:{get:async()=>current,sendMessage:async()=>{throw Error("No scanner");}}},
   ...message,autoSettings:async()=>({autoAll:false,autoSites:[],pausedSites}),
   shouldAuto:()=>false,pageOrigin:url=>webOrigin(url)+"/*",followEnabled:async()=>false,
   panelAutoEnabled:()=>panelAutoScanEnabled(f.api),
   startPage:async(id,mode,missing)=>{scans.push([id,current.url,mode,missing]);return {ok:true};}
 });
 const panel=createWebPanelResume({request:run,refresh:async()=>{}});
 assert.equal(await panel.check(current,undefined,1,()=>true),true);
 current={...current,id:7,url:"https://en.wikipedia.org/wiki/Rivulidae"};
 panel.invalidate();assert.equal(await panel.check(current,undefined,2,()=>true),true);
 assert.equal(scans.length,2);assert.deepEqual(f.events,[]);
 assert.equal(await panel.check(current,{state:"idle"},2,()=>true),false);
 current={...current,id:8,url:"https://example.org/page"};panel.invalidate();
 pausedSites.push("https://example.org/*");
 assert.equal(await panel.check(current,undefined,3,()=>true),false);
 pausedSites.length=0;f.revoke();panel.invalidate();
 assert.equal(await panel.check(current,undefined,4,()=>true),false);
 assert.equal(scans.length,2);
});
test("mode is only evaluated from the webpage panel; no new automatic registration or manifest scope",()=>{
 const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
 const panel=read("panel.mjs"),worker=read("background.mjs"),html=read("panel.html"),manifest=JSON.parse(read("manifest.json"));
 assert.match(html,/id="switch-panel-auto"/);assert.match(panel,/if \(!document.hidden&&!scanFlow.busy&&!pdfOpening&&tabKind==="web"&&!result\)/);
 assert.match(panel,/setPanelAutoScanFromClick\(chrome,want\)/);
 assert.match(worker,/sender\.url\?\.split\(\/\[\?\#\]\//);
 assert.deepEqual(manifest.optional_host_permissions,["https://*/*","http://*/*"]);
});
