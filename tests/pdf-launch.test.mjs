import {test} from "node:test";
import assert from "node:assert/strict";
const event=()=>({listeners:[],addListener(fn){this.listeners.push(fn);}});
const installed=event(),startup=event(),removed=event(),added=event(),messages=event(),activated=event(),updated=event();
let store={},granted=false,currentUrl="https://example.org/paper.pdf",opens=[],updates=[];
globalThis.chrome={
 runtime:{id:"test",getURL:name=>"chrome-extension://test/"+name,onInstalled:installed,onStartup:startup,onMessage:messages,sendMessage:async()=>{}},
 storage:{local:{get:async keys=>keys===null?{...store}:typeof keys==="string"?{[keys]:store[keys]}:Object.fromEntries(keys.map(k=>[k,store[k]])),set:async v=>Object.assign(store,v),remove:async key=>{delete store[key];}}},
 permissions:{onAdded:added,onRemoved:removed,contains:async()=>granted},
 tabs:{onActivated:activated,onUpdated:updated,get:async id=>({id,url:currentUrl}),create:async ({url})=>opens.push(url),update:async (id,{url})=>{updates.push({id,url});currentUrl=url;}},
 scripting:{},action:{}
};
await import("../background.mjs");
const send=(req,sender={id:"test"})=>new Promise(resolve=>assert.equal(messages.listeners[0](req,sender,resolve),true));
test("one click opens already permitted PDF, no duplicate confirmation",async()=>{
 granted=true;opens=[];
 assert.equal((await send({type:"prepare-pdf-open",tabId:1,url:currentUrl})).ok,true);
 assert.equal(opens.length,1);
 assert.equal(new URL(opens[0]).searchParams.get("url"),currentUrl);
 await send({type:"finish-pdf-open"});
 assert.equal(opens.length,1);
});
test("permission event completes a pending PDF launch even if the popup closes",async()=>{
 granted=false;opens=[];
 await send({type:"prepare-pdf-open",tabId:1,url:currentUrl});
 assert.equal(opens.length,0);assert.ok(store.pendingPdfPermission);
 granted=true;await added.listeners[0]();
 assert.equal(opens.length,1);assert.equal(store.pendingPdfPermission,undefined);
 await send({type:"finish-pdf-open"});assert.equal(opens.length,1);
});
test("declined permission and changed source tab cannot open a PDF",async()=>{
 granted=false;opens=[];
 await send({type:"prepare-pdf-open",tabId:1,url:currentUrl});
 await send({type:"cancel-pdf-open"});
 granted=true;await added.listeners[0]();assert.equal(opens.length,0);
 granted=false;await send({type:"prepare-pdf-open",tabId:1,url:currentUrl});
 currentUrl="https://example.org/another.pdf";
 granted=true;await added.listeners[0]();assert.equal(opens.length,0);
 assert.ok((await send({type:"prepare-pdf-open",tabId:1,url:"https://different.org/file.pdf"})).error);
});
test("auto-open is opt-in and respects site access and paused sites",async()=>{
 const tick=()=>new Promise(resolve=>setTimeout(resolve,15));
 currentUrl="https://example.org/paper.pdf";updates=[];granted=true;
 updated.listeners[0](1,{url:currentUrl},{url:currentUrl});await tick();assert.equal(updates.length,0);
 store.autoOpenPdf=true;granted=false;
 updated.listeners[0](1,{url:currentUrl},{url:currentUrl});await tick();assert.equal(updates.length,0);
 granted=true;store.pausedSites=["https://example.org/*"];
 updated.listeners[0](1,{url:currentUrl},{url:currentUrl});await tick();assert.equal(updates.length,0);
 store.pausedSites=[];
 updated.listeners[0](1,{url:currentUrl},{url:currentUrl});await tick();
 assert.equal(updates.length,1);assert.ok(updates[0].url.startsWith("chrome-extension://test/pdf.html?"));
 updated.listeners[0](1,{url:currentUrl},{url:currentUrl});await tick();assert.equal(updates.length,1);
});

test("manual scan defers a native PDF requiring ungranted permission and opens once granted",async()=>{
  currentUrl="https://aka.org/ark/Scheel/Scheel2.pdf";granted=false;opens=[];updates=[];
  // This harness has no scripting API: any accidental webpage injection fails.
  const res=await send({type:"start-page",tabId:1});
  assert.equal(res.ok,true);assert.equal(res.pdfNeedsAccess,true);assert.equal(opens.length,0);
  assert.equal(granted,false,"no host permission requested by worker");
  granted=true;
  const permitted=await send({type:"start-page",tabId:1});
  assert.equal(permitted.ok,true);assert.equal(permitted.pdfOpened,true);assert.equal(opens.length,1);
  assert.equal(new URL(opens[0]).searchParams.get("url"),currentUrl);
  assert.equal(updates.length,0);
});
test("stale expected PDF cannot open a different document or invoke webpage scanning",async()=>{
  currentUrl="https://aka.org/ark/Scheel/Scheel3.pdf";opens=[];
  const res=await send({type:"start-page",tabId:1,expectedPdf:"https://aka.org/ark/Scheel/Scheel2.pdf"});
  assert.match(res.error,/active PDF changed/i);assert.equal(opens.length,0);
  currentUrl="https://example.org/index.html";
  const changed=await send({type:"start-page",tabId:1,expectedPdf:"https://aka.org/ark/Scheel/Scheel2.pdf"});
  assert.match(changed.error,/active PDF changed/i);assert.equal(opens.length,0);
});
test("manual webpage scan still invokes the established page scanner and does not open a reader",async()=>{
  currentUrl="https://aka.org/";opens=[];
  const calls=[];
  chrome.tabs.sendMessage=async(id,message)=>{calls.push([id,message.type]);return message.type==="get-page"?{version:5,state:"idle"}:{ok:true};};
  const res=await send({type:"start-page",tabId:1});
  assert.equal(res.ok,true);assert.deepEqual(calls,[[1,"get-page"],[1,"scan-page"]]);
  assert.equal(opens.length,0);
});

test("actual worker panel handler uses verified browsing opt-in on a newly visited website only",async()=>{
  store={panelAutoScan:true};granted=true;currentUrl="https://en.wikipedia.org/wiki/Rivulidae";
  chrome.tabs.get=async id=>({id,url:currentUrl,status:"complete",active:true});
  const calls=[];
  let page=null;
  chrome.tabs.sendMessage=async(id,message)=>{
    if(message.type==="get-page"){if(!page)throw Error("No scanner");return page;}
    calls.push([id,message.type]);page={version:5,state:"ready"};return {ok:true};
  };
  chrome.scripting.insertCSS=async()=>calls.push("css");
  chrome.scripting.executeScript=async()=>calls.push("inject");
  const request=()=>({type:"resume-web-page",tabId:1,expectedUrl:currentUrl,previousOrigin:""});
  const panel={id:"test",url:"chrome-extension://test/panel.html"};
  assert.equal((await send(request(),{id:"test",url:"chrome-extension://test/settings.html"})).resumed,false);
  assert.deepEqual(calls,[]);
  assert.equal((await send(request(),panel)).resumed,true);
  assert.deepEqual(calls,["css","inject",[1,"scan-page"]]);
  calls.length=0;page=null;currentUrl="https://killifishcollections.net/collectors/feitor-frederico/";
  assert.equal((await send(request(),panel)).resumed,true);
  assert.deepEqual(calls,["css","inject",[1,"scan-page"]]);
  calls.length=0;page=null;granted=false;
  assert.equal((await send(request(),panel)).resumed,false);
  assert.deepEqual(calls,[]);
  granted=true;store.panelAutoScan=false;
  assert.equal((await send(request(),panel)).resumed,false);
  assert.deepEqual(calls,[]);
});
