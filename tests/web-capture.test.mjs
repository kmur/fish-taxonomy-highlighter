import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createMatcher} from "../taxonomy.mjs";
import {buildPackIndex,validateReferencePack} from "../pack-schema.mjs";
import {parseTabId,restrictedUrl,classifyCaptureError,requestSelection,captureWebResearch,CAPTURE_MESSAGES,CAPTURE_SCRIPTS} from "../web-capture.mjs";
const domPath=process.env.FTH_TEST_DOM_MODULE;
const JSDOM=domPath?(await import(domPath)).JSDOM:null;
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const file=name=>readFileSync(new URL("../"+name,import.meta.url),"utf8");

// --- Fake extension API -----------------------------------------------------
// Mirrors Chrome's promise semantics for tabs.sendMessage: no listeners ->
// reject "Receiving end does not exist"; listeners present but none responds
// -> resolve undefined (this is what page.js causes on a scanned page).
function fakeTabs({tabs={},contentListeners={},inject}={}){
  const calls={executeScript:[],sendMessage:0};
  const api={
    tabs:{
      async get(id){if(!tabs[id])throw new Error("No tab with id: "+id+".");return tabs[id];},
      async sendMessage(id,message){
        calls.sendMessage++;
        const listeners=contentListeners[id]||[];
        if(!tabs[id])throw new Error("No tab with id: "+id+".");
        if(!listeners.length)throw new Error("Could not establish connection. Receiving end does not exist.");
        return new Promise(resolve=>{
          let async=false,done=false;const respond=v=>{if(!done){done=true;resolve(v);}};
          for(const fn of listeners)if(fn(message,{id:"test"},respond)===true)async=true;
          if(!async&&!done)resolve(undefined);
        });
      }
    },
    scripting:{async executeScript(details){calls.executeScript.push(details);return inject(details);}},
  };
  return {api,calls};
}
const ignoringPageListener=()=>{}; // page.js: handles other types, ignores research-selection

test("tab id parsing accepts only positive integer text",()=>{
  assert.equal(parseTabId("163133131"),163133131);
  for(const bad of [null,"","0","-1","1.5","12abc"," 7","NaN","99999999999"])assert.equal(parseTabId(bad),null,String(bad));
});

test("restricted URLs and error classification",()=>{
  for(const url of ["chrome://extensions/","edge://settings","file:///tmp/a.html","about:blank","https://chromewebstore.google.com/detail/x","https://chrome.google.com/webstore/detail/x","not a url"])assert.equal(restrictedUrl(url),true,url);
  for(const url of ["https://en.wikipedia.org/wiki/List_of_freshwater_aquarium_fish_species","http://example.org/",undefined])assert.equal(restrictedUrl(url),false,String(url));
  assert.equal(classifyCaptureError(new Error("No tab with id: 5.")),"tab-closed");
  assert.equal(classifyCaptureError(new Error("Cannot access a chrome:// URL")),"restricted");
  assert.equal(classifyCaptureError(new Error("The extensions gallery cannot be scripted.")),"restricted");
  assert.equal(classifyCaptureError(new Error("Cannot access contents of the page. Extension manifest must request permission to access the respective host.")),"permission");
});

test("REGRESSION: scanned page whose listener ignores the request -> script injected and capture succeeds",async()=>{
  const listeners={7:[ignoringPageListener]};
  const {api,calls}=fakeTabs({tabs:{7:{id:7,url:"https://en.wikipedia.org/wiki/X"}},contentListeners:listeners,
    inject:()=>{listeners[7].push((m,_,reply)=>{setTimeout(()=>reply({payload:{ok:1}}),20);return true;});}});
  const result=await captureWebResearch(api,{tabId:7,scope:"page",options:{}});
  assert.deepEqual(result,{payload:{ok:1}});
  assert.equal(calls.executeScript.length,1);
  assert.deepEqual(calls.executeScript[0].files,CAPTURE_SCRIPTS);
  assert.deepEqual(calls.executeScript[0].target,{tabId:7,frameIds:[0]});
});

test("unscanned page (no receiver) -> inject once; already-injected exporter -> no re-injection",async()=>{
  const listeners={3:[]};
  const {api,calls}=fakeTabs({tabs:{3:{id:3,url:"https://example.org/"}},contentListeners:listeners,
    inject:()=>{listeners[3].push((m,_,reply)=>{reply({payload:"p"});});}});
  assert.deepEqual(await requestSelection(api,3,0,{}),{payload:"p"});
  assert.deepEqual(await requestSelection(api,3,0,{}),{payload:"p"});
  assert.equal(calls.executeScript.length,1);
});

test("closed tab, restricted page, missing host access and silent page give distinct codes",async()=>{
  const closed=fakeTabs({tabs:{},inject:()=>{}});
  await assert.rejects(captureWebResearch(closed.api,{tabId:9,scope:"page"}),e=>e.code==="tab-closed"&&e.message===CAPTURE_MESSAGES["tab-closed"]);
  const store=fakeTabs({tabs:{4:{id:4,url:"https://chromewebstore.google.com/detail/abc"}},inject:()=>{}});
  await assert.rejects(captureWebResearch(store.api,{tabId:4,scope:"page"}),e=>e.code==="restricted");
  assert.equal(store.calls.executeScript.length,0);
  const noAccess=fakeTabs({tabs:{5:{id:5}},contentListeners:{5:[]},inject:()=>{throw new Error("Cannot access contents of the page. Extension manifest must request permission to access the respective host.");}});
  await assert.rejects(captureWebResearch(noAccess.api,{tabId:5,scope:"page"}),e=>e.code==="permission");
  const silent=fakeTabs({tabs:{6:{id:6,url:"https://example.org/"}},contentListeners:{6:[ignoringPageListener]},inject:()=>{}});
  await assert.rejects(captureWebResearch(silent.api,{tabId:6,scope:"page"}),e=>e.code==="no-response");
  await assert.rejects(captureWebResearch(silent.api,{tabId:0,scope:"page"}),e=>e.code==="invalid-tab");
});

test("selection-export reinstalls when a previous copy's extension context is dead",{skip:!JSDOM},async()=>{
  const dom=new JSDOM("<main><p>x</p></main>",{url:"https://example.org/",runScripts:"outside-only"});
  const w=dom.window,handlers=[];
  w.chrome={runtime:{id:"test",onMessage:{addListener(fn){handlers.push(fn);}},sendMessage:async()=>({})}};
  w.fthSelectionExportInstalled={alive:()=>false}; // orphan left by a reloaded extension
  for(const f of ["reference-links.js","research-export.js","selection-export.js"])w.eval(file(f));
  assert.equal(handlers.length,1);
  w.eval(file("selection-export.js")); // live copy -> guarded
  assert.equal(handlers.length,1);
});

// --- End-to-end: real web-export.mjs page + real background capture logic ---
const data=JSON.parse(readFileSync(new URL("../data/fish.json",import.meta.url)));
const matcher=createMatcher(data);
let instance=0;
async function openExportPage({tabId=11,sourceHtml,sourceOpen=true,scanned=true,origin=null,grant=true,locked=false,packIndex=null,display=null}={}){
  const access={locked};
  // Source webpage tab, with page.js-style listener when already scanned.
  const source=new JSDOM(sourceHtml||'<main><h2>Killifish</h2><p>Aphyosemion australe and Nothobranchius rachovii are kept by hobbyists.</p><p id="b">Second paragraph mentions Betta splendens.</p></main>',{url:"https://en.wikipedia.org/wiki/List_of_freshwater_aquarium_fish_species",runScripts:"outside-only",pretendToBeVisual:true});
  const sw=source.window,listeners={[tabId]:scanned?[ignoringPageListener]:[]};
  sw.chrome={storage:{local:{get:async()=>display?{displaySettings:display}:{}}},runtime:{id:"test",onMessage:{addListener(fn){listeners[tabId].push(fn);}},
    async sendMessage(req){assert.equal(req.type,"match-export-text");const r=matcher.scanBlocks(req.blocks,{}, {},req.hints);
      // Same decoration the service worker applies when packs are enabled.
      if(packIndex)r.records=Object.fromEntries(Object.entries(r.records).map(([id,rec])=>[id,packIndex.decorate(rec)]));return r;}}};
  sw.Range.prototype.getClientRects??=function(){return [];}; // jsdom: no layout
  sw.getSelection().removeAllRanges();
  const {api:bg,calls}=fakeTabs({tabs:sourceOpen?{[tabId]:{id:tabId,url:sw.location.href}}:{},contentListeners:listeners,
    inject:()=>{
      if(access.locked)throw new Error("Cannot access contents of the page. Extension manifest must request permission to access the respective host.");
      for(const f of ["reference-links.js","research-export.js","selection-export.js"])sw.eval(file(f));}});
  // Extension page.
  const page=new JSDOM(file("web-export.html"),{url:"chrome-extension://test/web-export.html?tab="+tabId+"&scope=page"});
  const pw=page.window,sent=[],permissionRequests=[],errors=[];
  const chrome={
    runtime:{id:"test",async sendMessage(message){
      sent.push(message);
      try{return await captureWebResearch(bg,message);}catch(error){return {error:error.message,code:error.code};}
    }},
    permissions:{async request(req){permissionRequests.push(req);if(grant)access.locked=false;return grant;}},
    storage:{session:{async get(key){return origin?{[key]:{origin}}:{};}}},
  };
  Object.assign(globalThis,{document:pw.document,location:pw.location,DOMParser:pw.DOMParser,chrome,window:pw});
  const onReject=e=>errors.push(e);process.on("unhandledRejection",onReject);
  await import("../web-export.mjs?instance="+(++instance));
  const $=id=>pw.document.getElementById(id);
  const settle=async(ms=1500)=>{const end=Date.now()+ms;await wait(30);while($("capture").disabled&&Date.now()<end)await wait(20);await wait(30);};
  const set=async(id,value)=>{$(id).value=value;$(id).dispatchEvent(new pw.Event("change",{bubbles:true}));await wait(300);await settle();};
  return {$,pw,sw,sent,calls,permissionRequests,errors,settle,set,close:()=>{process.off("unhandledRejection",onReject);}};
}

test("E2E: opening export for a scanned, open https tab auto-previews and enables Print",{skip:!JSDOM},async()=>{
  const t=await openExportPage();
  try{
    await t.settle();
    assert.equal(t.$("status").textContent,"Preview ready. Review the captured material before printing or sharing.");
    assert.equal(t.$("print").disabled,false);
    assert.equal(t.calls.executeScript.length,1,"content script re-injected on demand");
    assert.equal(t.sent[0].tabId,11);assert.equal(typeof t.sent[0].tabId,"number");
    const doc=t.$("document");
    assert.match(doc.textContent,/Aphyosemion australe/);
    assert.ok(doc.querySelector(".reference-panel"));
    assert.ok(doc.querySelector('.source-body a[href*="catalogueoflife.org"]'));
    assert.deepEqual(t.errors,[]);
  }finally{t.close();}
});

test("E2E: closed source tab shows tab-closed message without unhandled rejections",{skip:!JSDOM},async()=>{
  const t=await openExportPage({sourceOpen:false});
  try{
    await t.settle();
    assert.equal(t.$("status").textContent,CAPTURE_MESSAGES["tab-closed"]);
    assert.equal(t.$("print").disabled,true);
    assert.equal(t.$("capture").disabled,false);
    await wait(50);assert.deepEqual(t.errors,[]);
  }finally{t.close();}
});

test("E2E: missing tab parameter is reported, not captured",{skip:!JSDOM},async()=>{
  const page=new JSDOM(file("web-export.html"),{url:"chrome-extension://test/web-export.html?scope=page"});
  const sent=[];Object.assign(globalThis,{document:page.window.document,location:page.window.location,DOMParser:page.window.DOMParser,window:page.window,
    chrome:{runtime:{sendMessage:async m=>{sent.push(m);return {};}},storage:{session:{get:async()=>({})}}}});
  await import("../web-export.mjs?instance="+(++instance));await wait(50);
  assert.equal(page.window.document.getElementById("status").textContent,CAPTURE_MESSAGES["invalid-tab"]);
  assert.equal(sent.length,0);
});

test("E2E: switching scope and layout re-captures and re-renders cleanly",{skip:!JSDOM},async()=>{
  const t=await openExportPage();
  try{
    await t.settle();
    const first=t.sent.length;
    await t.set("layout","research");
    assert.equal(t.sent.length,first+1);assert.equal(t.sent.at(-1).options.layout,"research");
    assert.equal(t.$("document").className,"research");
    assert.equal(t.$("document").querySelectorAll("header.source").length,1,"previous preview replaced, not appended");
    await t.set("layout","original");
    assert.equal(t.$("document").className,"original");
    // Selection scope with a real selection in the source page.
    const range=t.sw.document.createRange();range.selectNodeContents(t.sw.document.getElementById("b"));t.sw.getSelection().addRange(range);
    await t.set("scope","selection");
    assert.equal(t.sent.at(-1).scope,"selection");
    assert.match(t.$("document").textContent,/Betta splendens/);
    assert.doesNotMatch(t.$("document").querySelector(".source-body").textContent,/Nothobranchius/);
    // jsdom has no layout, so nothing is "visible": the content-level
    // error must surface as-is, and returning to the page scope recovers.
    await t.set("scope","visible");
    assert.equal(t.sent.at(-1).scope,"visible");
    assert.equal(t.$("status").textContent,"No readable text in the chosen content scope.");
    assert.equal(t.$("print").disabled,true);
    await t.set("scope","page");
    assert.equal(t.$("print").disabled,false);
    assert.match(t.$("document").textContent,/Nothobranchius rachovii/);
    assert.equal(t.$("document").querySelectorAll("header.source").length,1);
    assert.equal(t.calls.executeScript.length,1,"exporter injected once, then reused");
    assert.deepEqual(t.errors,[]);
  }finally{t.close();}
});

test("E2E: missing host access asks for permission on Capture preview click, then captures",{skip:!JSDOM},async()=>{
  const t=await openExportPage({origin:"https://en.wikipedia.org/*",locked:true});
  try{
    await t.settle();
    assert.equal(t.$("status").textContent,CAPTURE_MESSAGES.permission);
    assert.equal(t.permissionRequests.length,0,"no prompt without a user gesture");
    t.$("capture").click();await t.settle();
    assert.deepEqual(t.permissionRequests,[{origins:["https://en.wikipedia.org/*"]}]);
    assert.equal(t.$("print").disabled,false);
    assert.match(t.$("document").textContent,/Aphyosemion australe/);
    assert.deepEqual(t.errors,[]);
  }finally{t.close();}
});

test("E2E: declined permission and unknown origin give clear guidance",{skip:!JSDOM},async()=>{
  const t=await openExportPage({origin:"https://en.wikipedia.org/*",locked:true,grant:false});
  try{
    await t.settle();t.$("capture").click();await t.settle();
    assert.equal(t.$("status").textContent,CAPTURE_MESSAGES["permission-denied"]);
    assert.equal(t.$("print").disabled,true);
  }finally{t.close();}
  const u=await openExportPage({locked:true});
  try{await u.settle();assert.equal(u.$("status").textContent,CAPTURE_MESSAGES["permission-reopen"]);}finally{u.close();}
});

test("E2E: preferred AKA provider -> green inline links and primary sidebar link; packs unchecked -> CoL",{skip:!JSDOM},async()=>{
  // Synthetic AKA-shaped pack (no real KMI data), same shape the 0.11.2.1 tests use.
  const raw=JSON.parse(file("data/reference-pack-demo.json"));
  const aka=validateReferencePack({...raw,schema_version:2,pack_id:"aka-kmi-local-review",reference_origin:"https://aka.org",title:"Synthetic AKA export test",
    record_count:1,records:[{record_id:"TEST-C",col_id:"47SNR",col_name:"Nothobranchius rachovii",name:"Nothobranchius rachovii",url:"https://aka.org/aka-species/example-c/",historical_names:[],species_codes:[],collection_codes:[]}]},data);
  const packIndex=buildPackIndex([aka],{release:data.release,dataset:String(data.dataset)},aka.pack_id);
  const t=await openExportPage({packIndex});
  try{
    await t.settle();
    const body=t.$("document").querySelector(".source-body");
    const akaLink=body.querySelector('a[href="https://aka.org/aka-species/example-c/"]');
    assert.ok(akaLink,"inline name links to the preferred AKA destination");
    assert.ok(akaLink.classList.contains("aka-link"),"inline AKA link keeps green styling");
    const colLink=body.querySelector('a[href*="catalogueoflife.org"]');
    assert.ok(colLink&&!colLink.classList.contains("aka-link"),"non-killifish stay CoL");
    assert.ok(t.$("document").querySelector(".reference-panel a.aka-reference.primary-reference"));
    // Untick Reference packs: inline destination falls back to CoL.
    const packs=t.pw.document.querySelector("[name=providers][value=packs]");
    packs.checked=false;packs.dispatchEvent(new t.pw.Event("change",{bubbles:true}));await wait(300);await t.settle();
    const after=t.$("document").querySelector(".source-body");
    assert.equal(after.querySelector('a[href^="https://aka.org"]'),null);
    assert.equal(after.querySelectorAll("a.aka-link").length,0);
    assert.equal(t.$("document").querySelectorAll(".reference-panel a.aka-reference").length,0);
  }finally{t.close();}
});

// --- Name badges -------------------------------------------------------------
const BADGES='<main><h2>Killifish</h2><p>Aphyosemion australe is common. Aphyosemion australe again. The genus Aphyosemion is diverse.</p>'+
  '<p>See <a href="https://example.org/profile">Nothobranchius rachovii</a> profile. Fake 0 marker.</p>'+
  '<table><tr><th>Name</th></tr><tr><td><i>Betta splendens</i></td></tr></table></main>';
const badgeTexts=doc=>[...doc.querySelectorAll(".source-body .fth-export-badge")].map(b=>b.textContent);

test("E2E badges: every mention by default, CoL links, inside tables, after authored links, no stray markers",{skip:!JSDOM},async()=>{
  const t=await openExportPage({sourceHtml:BADGES});
  try{
    await t.settle();
    const body=t.$("document").querySelector(".source-body");
    const badges=[...body.querySelectorAll(".fth-export-badge")];
    // australe x2, Aphyosemion (genus), rachovii, Betta splendens
    assert.equal(badges.length,5,badgeTexts(t.$("document")).join("|"));
    for(const b of badges)assert.match(b.getAttribute("href"),/^https:\/\/www\.catalogueoflife\.org\/data\/taxon\//);
    assert.equal(badges.filter(b=>b.textContent==="CoL ↗").length,5);
    assert.equal(body.querySelectorAll(".fth-export-badge.fth-higher").length,1);
    assert.ok(body.querySelector("td .fth-export-badge"),"badge inside table cell");
    const authored=body.querySelector('a[href="https://example.org/profile"]');
    assert.ok(authored&&!authored.querySelector(".fth-export-badge"));
    assert.ok(authored.nextElementSibling?.classList.contains("fth-export-badge"),"badge placed after the authored link");
    assert.doesNotMatch(body.textContent,/[]/);
  }finally{t.close();}
});

test("E2E badges follow live-page display settings: first mention only, no higher ranks",{skip:!JSDOM},async()=>{
  const t=await openExportPage({sourceHtml:BADGES,display:{density:"first",higher:"none"}});
  try{
    await t.settle();
    const body=t.$("document").querySelector(".source-body");
    assert.equal(body.querySelectorAll(".fth-export-badge").length,3); // australe once, rachovii, Betta
    assert.equal(body.querySelectorAll(".fth-export-badge.fth-higher").length,0);
  }finally{t.close();}
});

test("E2E Name badges checkbox removes badges and markers",{skip:!JSDOM},async()=>{
  const t=await openExportPage({sourceHtml:BADGES});
  try{
    await t.settle();
    const box=t.$("badges");assert.equal(box.checked,true,"on by default");
    box.checked=false;box.dispatchEvent(new t.pw.Event("change",{bubbles:true}));await wait(300);await t.settle();
    const body=t.$("document").querySelector(".source-body");
    assert.equal(body.querySelectorAll(".fth-export-badge").length,0);
    assert.doesNotMatch(body.textContent,/[]/);
  }finally{t.close();}
});

test("E2E AKA preferred: green AKA badge; packs unticked -> CoL badge",{skip:!JSDOM},async()=>{
  const raw=JSON.parse(file("data/reference-pack-demo.json"));
  const aka=validateReferencePack({...raw,schema_version:2,pack_id:"aka-kmi-local-review",reference_origin:"https://aka.org",title:"Synthetic AKA export test",
    record_count:1,records:[{record_id:"TEST-C",col_id:"47SNR",col_name:"Nothobranchius rachovii",name:"Nothobranchius rachovii",url:"https://aka.org/aka-species/example-c/",historical_names:[],species_codes:[],collection_codes:[]}]},data);
  const packIndex=buildPackIndex([aka],{release:data.release,dataset:String(data.dataset)},aka.pack_id);
  const t=await openExportPage({packIndex,sourceHtml:'<main><p>Nothobranchius rachovii and Betta splendens.</p></main>'});
  try{
    await t.settle();
    const badges=[...t.$("document").querySelectorAll(".source-body .fth-export-badge")];
    const akaBadge=badges.find(b=>b.classList.contains("fth-aka-primary"));
    assert.ok(akaBadge);assert.equal(akaBadge.textContent,"AKA ↗");assert.equal(akaBadge.getAttribute("href"),"https://aka.org/aka-species/example-c/");
    assert.ok(badges.some(b=>b.textContent==="CoL ↗"&&!b.classList.contains("fth-aka-primary")));
    const packs=t.pw.document.querySelector("[name=providers][value=packs]");
    packs.checked=false;packs.dispatchEvent(new t.pw.Event("change",{bubbles:true}));await wait(300);await t.settle();
    const after=[...t.$("document").querySelectorAll(".source-body .fth-export-badge")];
    assert.equal(after.filter(b=>b.classList.contains("fth-aka-primary")).length,0);
    assert.ok(after.every(b=>/catalogueoflife\.org/.test(b.getAttribute("href"))));
  }finally{t.close();}
});

test("E2E tables: font steps by column count (7+ small, 10+ smaller)",{skip:!JSDOM},async()=>{
  const row=n=>"<tr>"+Array.from({length:n},(_,i)=>"<td>c"+i+"</td>").join("")+"</tr>";
  const t=await openExportPage({sourceHtml:"<main><p>Betta splendens</p><table>"+row(9)+"</table><table>"+row(11)+"</table><table>"+row(3)+"</table></main>"});
  try{
    await t.settle();
    const tables=[...t.$("document").querySelectorAll(".source-body table")].map(x=>x.className);
    assert.deepEqual(tables,["wide-table","very-wide-table",""]);
  }finally{t.close();}
});

test("E2E Download interactive HTML: self-contained file with badges, data and index",{skip:!JSDOM},async()=>{
  const t=await openExportPage({sourceHtml:'<main><h2>Lots</h2><p>Aphyosemion australe pair.</p><table><tr><th>Lot</th></tr><tr><td>Nothobranchius rachovii</td></tr></table></main>'});
  try{
    await t.settle();
    assert.equal(t.$("html").disabled,false);
    let blob,name;
    const realCreate=URL.createObjectURL,realRevoke=URL.revokeObjectURL;
    URL.createObjectURL=b=>{blob=b;return "blob:test";};URL.revokeObjectURL=()=>{};
    t.cleanup=()=>{URL.createObjectURL=realCreate;URL.revokeObjectURL=realRevoke;};
    t.pw.HTMLAnchorElement.prototype.click=function(){name=this.download;};
    globalThis.fetch=async()=>({text:async()=>".fth-export-badge{}"});
    t.$("html").click();
    for(let i=0;i<50&&!blob;i++)await wait(10);
    assert.ok(blob,"file produced");assert.match(name,/-annotated\.html$/);
    const html=await blob.text();
    const doc=new JSDOM(html).window.document;
    const badges=[...doc.querySelectorAll(".fth-export-badge[data-hit]")];
    assert.equal(badges.length,2);
    const data=JSON.parse(doc.getElementById("fth-data").textContent);
    for(const b of badges){assert.equal(b.id,"fth-hit-"+b.dataset.hit);assert.ok(data.hits[b.dataset.hit],"data for every badge");}
    assert.equal(doc.querySelectorAll(".fth-index li").length,2);
    assert.equal(doc.querySelectorAll("script").length,2);
    assert.equal(doc.querySelectorAll(".sheet").length,0,"not paged");
  }finally{t.cleanup?.();t.close();}
});
