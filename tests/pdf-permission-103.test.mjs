import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createPdfAccessState,openKnownPdfFromClick} from "../pdf-permission-flow.mjs";
import {createPanelScanFlow} from "../panel-scan-flow.mjs";

const url="https://aka.org/ark/Scheel/Scheel2.pdf",origin="https://aka.org/*";
function fixture({initial=false,grant=true}={}){
  const actual=new Set(initial?[origin]:[]),events=[],pending={value:false},opens=[];
  const added=[],removed=[];
  const api={
    permissions:{
      onAdded:{addListener:f=>added.push(f)},onRemoved:{addListener:f=>removed.push(f)},
      contains:async ({origins})=>{events.push(["check",origins[0]]);return actual.has(origins[0]);},
      request:({origins})=>{
        events.push(["request",origins[0]]);
        if(grant){actual.add(origins[0]);for(const fn of added)fn();}
        return Promise.resolve(grant);
      }
    },
    runtime:{sendMessage:async m=>{
      events.push([m.type]);
      if(m.type==="prepare-pdf-open"){pending.value=true;return {ok:true};}
      if(m.type==="finish-pdf-open"){
        if(!actual.has(origin))return {pending:true};
        if(pending.value)opens.push(url);
        pending.value=false;return {ok:true};
      }
      if(m.type==="cancel-pdf-open"){pending.value=false;return {ok:true};}
    }}
  };
  return {api,events,opens,pending,revoke(){actual.clear();for(const f of removed)f();}};
}
test("known PDF click initiates permission consent before any await and opens automatically",async()=>{
  const f=fixture(),access=createPdfAccessState(f.api);
  assert.equal(await access.check(url),false);f.events.length=0;
  const pending=openKnownPdfFromClick(f.api,access,1,url);
  assert.deepEqual(f.events,[["prepare-pdf-open"],["request",origin]],"same click, before yielding");
  await pending;assert.deepEqual(f.opens,[url]);
  assert.equal(f.pending.value,false);
  assert.equal(f.events.filter(x=>x[0]==="request").length,1);
});
test("new reader/panel after simulated reload checks a persistent Chrome grant and never requests again",async()=>{
 const f=fixture(),access=createPdfAccessState(f.api);
 await openKnownPdfFromClick(f.api,access,1,url);
 const reloaded=createPdfAccessState(f.api);
 assert.equal(await reloaded.check(url),true);
 await openKnownPdfFromClick(f.api,reloaded,1,url);
 assert.equal(f.events.filter(x=>x[0]==="request").length,1);
 assert.equal(f.opens.length,2);
 // Different PDFs on the exact same origin reuse the verified grant.
 assert.equal(await reloaded.requestOnClick("https://aka.org/ark/Scheel/Scheel3.pdf"),true);
 assert.equal(f.events.filter(x=>x[0]==="request").length,1);
});
test("revoked Chrome permission is not treated as granted by a local flag",async()=>{
 const f=fixture({initial:true}),access=createPdfAccessState(f.api);
 await access.check(url);f.revoke();
 assert.equal(await access.check(url),false);
 // Checking alone never triggers a fresh permission prompt.
 assert.equal(f.events.filter(x=>x[0]==="request").length,0);
 await openKnownPdfFromClick(f.api,access,1,url);
 assert.equal(f.events.filter(x=>x[0]==="request").length,1);
});
test("denied permission cancels pending launch and does not create reader",async()=>{
 const f=fixture({grant:false}),access=createPdfAccessState(f.api);
 await assert.rejects(openKnownPdfFromClick(f.api,access,1,url),/declined/);
 assert.equal(f.opens.length,0);assert.equal(f.pending.value,false);
 assert.ok(f.events.some(x=>x[0]==="cancel-pdf-open"));
});
test("access-disclosed PDF with no persistent grant stays on source tab",async()=>{
 let current={id:7,generation:1,kind:"unknown"},tab={id:7,kind:"unknown",status:"complete"};
 let refreshed=0;const statuses=[];
 const flow=createPanelScanFlow({current:()=>current,queryActive:async()=>tab,
  request:async()=>tab.kind==="pdf"?{ok:true,pdfNeedsAccess:true}:{error:"Cannot access contents of URL."},
  onStatus:(...s)=>statuses.push(s),onBusy:()=>{},onRefresh:async()=>{refreshed++;}});
 assert.equal(await flow.scan(),false);
 current={...current,kind:"pdf",url};tab={...tab,kind:"pdf",url};
 assert.equal(await flow.retry("access",7),false);
 assert.equal(refreshed,1);assert.equal(statuses.at(-1)[0],"Native PDF · open viewer for links");
 assert.equal(await flow.retry("access",7),false);
});
test("known panel and reader use the gesture helper while reader startup checks only",()=>{
 const panel=readFileSync(new URL("../panel.mjs",import.meta.url),"utf8");
 const viewer=readFileSync(new URL("../pdf.mjs",import.meta.url),"utf8");
 assert.match(panel,/openKnownPdfFromClick\(chrome,pdfAccess,id,activeUrl\)/);
 assert.match(viewer,/requestAccess\?pdfAccess\.requestOnClick\(url.href\):pdfAccess\.check\(url.href\)/);
 assert.match(viewer,/loadWebPdf\(incoming,false\)/);
});
test("the verified site cache never authorizes a different origin",async()=>{
 const f=fixture({initial:true}),access=createPdfAccessState(f.api);
 await access.check(url);
 await access.requestOnClick("https://www.killis.es/radda.pdf");
 assert.deepEqual(f.events.filter(x=>x[0]==="request"),[["request","https://www.killis.es/*"]]);
});
