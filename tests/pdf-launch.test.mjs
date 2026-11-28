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
