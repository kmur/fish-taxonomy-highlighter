import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createMatcher} from "../taxonomy.mjs";
import {createSummary} from "../summary.mjs";
const domPath=process.env.FTH_TEST_DOM_MODULE;
const JSDOM=domPath?(await import(domPath)).JSDOM:null;
test("PDF panel follows, pins and resets page; entire document and review are separate", {skip:!JSDOM}, async()=>{
 const dom=new JSDOM('<div id="summary"></div>');
 const {document}=dom.window;
 globalThis.document=document;
 globalThis.chrome={storage:{local:{get:async()=>({}),set:async()=>{},remove:async()=>{}},onChanged:{addListener(){}}},runtime:{sendMessage:async()=>({groups:[]})}};
 try{
   const matcher=createMatcher(JSON.parse(readFileSync(new URL("../data/fish.json",import.meta.url))));
   const r=matcher.scanBlocks(["Aphyosemion australe","Fundulopanchax gardneri and Roloffia"]);
   const hits=r.results.flatMap((list,i)=>list.map((h,j)=>({...h,page:i+1,key:i+"-"+j})));
   const root=document.getElementById("summary"), summary=createSummary(root,{pageViews:true,filter(){},jump(){},focus(){}});
   const data={state:"ready",hits,records:r.records,title:"Studies.pdf",total:2};
   summary.render(data);await Promise.resolve();
   const text=()=>root.textContent;
   const click=label=>[...root.querySelectorAll("button")].find(b=>b.textContent===label).click();
   assert.match(text(),/Page 1 of 2/);assert.match(text(),/Aphyosemion australe/);assert.doesNotMatch(text(),/Fundulopanchax gardneri/);
   summary.setPage(2);assert.match(text(),/Page 2 of 2/);assert.match(text(),/Fundulopanchax gardneri/);
   click("Pin page");summary.setPage(1);assert.match(text(),/Pinned page 2 of 2/);
   click("Unpin");assert.match(text(),/Page 1 of 2/);
   click("Entire document");assert.match(text(),/Aphyosemion australe/);assert.match(text(),/Fundulopanchax gardneri/);
   click("Review");assert.match(text(),/Roloffia/);assert.doesNotMatch(text(),/Aphyosemion australe/);
   click("Current page");summary.setPage(2);click("Pin page");summary.resetPage();summary.render(data);
   assert.match(text(),/Page 1 of 2/);assert.doesNotMatch(text(),/Pinned page/);
   let name="";
   dom.window.HTMLAnchorElement.prototype.click=function(){name=this.download;};
   click("Download CSV");assert.equal(name,"Studies-taxonomy-page-1.csv");
 }finally{delete globalThis.document;delete globalThis.chrome;dom.window.close();}
});
