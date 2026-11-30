import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {panelTabKind,canScanPanelTab,createPanelScanFlow} from "../panel-scan-flow.mjs";
import {createQuickSwitches} from "../quick-switches.mjs";

const reader="chrome-extension://abc/pdf.html";
test("permission-withheld URL retains the Highlighting and Scan controls; known unsupported pages do not",()=>{
  for(const [tab,kind,allowed] of [
    [{id:1},"unknown",true],
    [{id:1,url:"https://killifishcollections.net/collectors/francisco-malumbres/"},"web",true],
    [{id:1,url:"https://example.org/paper.pdf"},"pdf",false],
    [{id:1,url:reader+"?open=url"},"reader",false],
    [{id:1,url:"chrome://extensions/"},"restricted",false],
    [undefined,"none",false]
  ]){
    assert.equal(panelTabKind(tab,reader),kind);
    assert.equal(canScanPanelTab(kind),allowed);
  }
});

function fixture({kind="unknown",loading=false,fail=true}={}){
  let current={id:7,generation:1,kind},tab={id:7,status:loading?"loading":"complete"},denied=fail;
  const calls=[],statuses=[],busy=[];
  let refreshed=0;
  const flow=createPanelScanFlow({
    current:()=>current,queryActive:async()=>tab,
    request:async id=>{calls.push(id);return denied?{error:"Cannot access contents of url. Extension manifest must request permission."}:{ok:true};},
    onStatus:(...args)=>statuses.push(args),onBusy:value=>busy.push(value),onRefresh:async()=>refreshed++
  });
  return {flow,calls,statuses,busy,grant(){denied=false;current={...current,kind:"web"};tab={...tab,kind:"web"};},
    navigate(){current={...current,generation:current.generation+1};flow.invalidate();},
    setTab(value){tab=value;},get refreshed(){return refreshed;}};
}
test("failed manual scan resumes after toolbar access without closing the panel",async()=>{
  const f=fixture();
  assert.equal(await f.flow.scan(),false);
  assert.match(f.statuses.at(-1)[0],/Click the extension icon/);
  assert.equal(f.busy.at(-1),false);
  f.grant();
  assert.equal(await f.flow.retry("access",8),false);
  assert.equal(await f.flow.retry("access",7),true);
  assert.deepEqual(f.calls,[7,7]);assert.deepEqual(f.statuses.at(-1),[""]);assert.equal(f.refreshed,1);
  assert.equal(await f.flow.retry("access",7),false,"intent consumed");
});
test("navigation invalidates old permission-denied requests; no unintended scan on new page",async()=>{
  const f=fixture();
  await f.flow.scan();f.navigate();f.grant();
  assert.equal(await f.flow.retry("access",7),false);assert.deepEqual(f.calls,[7]);
  assert.equal(await f.flow.scan(),true);
});
test("explicit scan during loading waits for completion before injection",async()=>{
  const f=fixture({kind:"web",loading:true,fail:false});
  assert.equal(await f.flow.scan(),false);assert.deepEqual(f.calls,[]);
  f.setTab({id:7,status:"complete",kind:"web"});
  assert.equal(await f.flow.retry("loading",7),true);assert.deepEqual(f.calls,[7]);
});
test("a stale active-tab query never scans another tab or a newly disclosed restricted URL",async()=>{
  const f=fixture({fail:false});
  f.setTab({id:8,status:"complete"});assert.equal(await f.flow.scan(),false);
  f.setTab({id:7,status:"complete",kind:"restricted"});assert.equal(await f.flow.scan(),false);
  assert.deepEqual(f.calls,[]);
});
test("in-flight responses from a previous document cannot overwrite the current status",async()=>{
  let target={id:7,generation:1,kind:"web"},resolveRequest,requested;
  const started=new Promise(r=>requested=r),statuses=[];
  const flow=createPanelScanFlow({current:()=>target,queryActive:async()=>({id:7,status:"complete"}),
    request:()=>{requested();return new Promise(r=>resolveRequest=r);},onStatus:(...args)=>statuses.push(args),onBusy:()=>{},onRefresh:async()=>assert.fail("stale refresh")});
  const old=flow.scan();await started;target={...target,generation:2};flow.invalidate();
  resolveRequest({error:"Cannot access page"});assert.equal(await old,false);
  assert.deepEqual(statuses,[["Scanning…"]]);assert.equal(await flow.retry("access",7),false);
});
const JSDOM=process.env.FTH_TEST_DOM_MODULE?(await import(process.env.FTH_TEST_DOM_MODULE)).JSDOM:null;
test("failed toggle scan reverts the switch instead of throwing or hiding it",{skip:!JSDOM},async()=>{
  const dom=new JSDOM(readFileSync(new URL("../panel.html",import.meta.url),"utf8"));
  try{
    const doc=dom.window.document,errors=[];
    const quick=createQuickSwitches({doc,chrome:{tabs:{sendMessage:async()=>({ok:true})}},store:{available:false},
      notify:async()=>{},getTab:()=>7,startScan:async()=>{throw Error("Site access unavailable");},onStatus:(...args)=>errors.push(args)});
    quick.setAvailable(canScanPanelTab("unknown"));quick.setHighlight(null);
    const input=doc.getElementById("switch-highlight");assert.equal(input.closest("label").hidden,false);
    input.checked=true;input.dispatchEvent(new dom.window.Event("change"));await new Promise(r=>setTimeout(r,0));
    assert.equal(input.checked,false);assert.equal(input.disabled,false);assert.equal(input.closest("label").hidden,false);
    assert.equal(errors.length,1);quick.setAvailable(false);assert.equal(input.closest("label").hidden,true);
  }finally{dom.window.close();}
});
test("persistent panel handles toolbar grant, navigation, access changes and visibility refresh",()=>{
  const source=readFileSync(new URL("../panel.mjs",import.meta.url),"utf8");
  assert.match(source,/quick\.setAvailable\(canScanPanelTab\(tabKind\)\)/);
  assert.match(source,/page-access-granted/);assert.match(source,/scanFlow\.retry\("access",message\.tabId\)/);
  assert.match(source,/scanFlow\.retry\("loading",id\)/);assert.match(source,/visibilitychange/);
  const worker=readFileSync(new URL("../background.mjs",import.meta.url),"utf8");
  assert.match(worker,/type:"page-access-granted",tabId:tab\.id/);
});

test("a queued scan switches to native PDF handoff when toolbar access reveals the URL",async()=>{
  let target={id:7,generation:1,kind:"unknown"},tab={id:7,status:"complete",kind:"unknown"};
  const calls=[],status=[];
  const flow=createPanelScanFlow({current:()=>target,queryActive:async()=>tab,request:async(id,fresh)=>{
    calls.push([id,fresh.kind,fresh.url]);
    return fresh.kind==="pdf"?{ok:true,pdfOpened:true}:{error:"Cannot access contents of url."};
  },onStatus:(...args)=>status.push(args),onBusy:()=>{},onRefresh:async()=>{}});
  assert.equal(await flow.scan(),false);
  target={...target,kind:"pdf"};
  tab={...tab,kind:"pdf",url:"https://aka.org/ark/Scheel/Scheel2.pdf"};
  assert.equal(await flow.retry("access",7),true);
  assert.deepEqual(calls,[[7,"unknown",undefined],[7,"pdf",tab.url]]);
  assert.ok(status.some(([s])=>s==="Opening PDF…"));
  assert.equal(await flow.retry("access",7),false);
});
test("PDF disclosed between refresh and scan routes to the reader, not a discarded scan",async()=>{
  let target={id:7,generation:1,kind:"unknown"};const calls=[];
  const tab={id:7,status:"complete",kind:"pdf",url:"https://example.org/letter.PDF#page=2"};
  const flow=createPanelScanFlow({current:()=>target,queryActive:async()=>tab,
    request:async(id,fresh)=>{calls.push([id,fresh.url]);return {ok:true,pdfOpened:true};},
    onStatus:()=>{},onBusy:()=>{},onRefresh:async()=>{}});
  assert.equal(await flow.scan(),true);assert.deepEqual(calls,[[7,tab.url]]);
});
test("known native PDF action waits for loading completion; new navigation cancels it",async()=>{
 const f=fixture({kind:"pdf",loading:true,fail:false});
 f.setTab({id:7,status:"loading",kind:"pdf"});
 assert.equal(await f.flow.scan(),false);assert.deepEqual(f.calls,[]);
 f.navigate();f.setTab({id:7,status:"complete",kind:"pdf"});
 assert.equal(await f.flow.retry("loading",7),false);
 assert.deepEqual(f.calls,[]);
});
test("a stale native PDF button cannot scan a replacement webpage or open a different PDF",async()=>{
  let target={id:7,generation:1,kind:"pdf",url:"https://example.org/a.pdf"},tab={id:7,status:"complete",kind:"web",url:"https://example.org/index.html"};
  let calls=0;
  const f=createPanelScanFlow({current:()=>target,queryActive:async()=>tab,request:async()=>{calls++;return {ok:true};},
    onStatus:()=>{},onBusy:()=>{},onRefresh:async()=>{}});
  assert.equal(await f.scan(),false);
  tab={id:7,status:"complete",kind:"pdf",url:"https://example.org/b.pdf"};
  assert.equal(await f.scan(),false);assert.equal(calls,0);
});
