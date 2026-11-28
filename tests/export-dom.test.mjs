import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createMatcher} from "../taxonomy.mjs";
const domPath=process.env.FTH_TEST_DOM_MODULE;
const JSDOM=domPath?(await import(domPath)).JSDOM:null;
const matcher=createMatcher(JSON.parse(readFileSync(new URL("../data/fish.json",import.meta.url))));
const script=name=>readFileSync(new URL("../"+name,import.meta.url),"utf8");
function context(html){
 const dom=new JSDOM(html,{url:"https://example.org/paper",runScripts:"outside-only"});
 const w=dom.window,handlers=[];
 w.chrome={runtime:{id:"test",onMessage:{addListener(fn){handlers.push(fn);}},async sendMessage(req){
   assert.equal(req.type,"match-export-text");
   return matcher.scanBlocks(req.blocks,{}, {},req.hints);
 }}};
 for(const file of ["reference-links.js","research-export.js","selection-export.js"])w.eval(script(file));
 return {dom,w,send:request=>new Promise(resolve=>handlers[0]({type:"research-selection",copy:false,...request},{id:"test"},resolve))};
}
test("selection HTML preserves existing links and formatting; removes badge/unsafe markup",{skip:!JSDOM},async()=>{
 const {dom,w,send}=context('<article id="sample"><p data-foo="1" onclick="oops()"><em>Aphyosemion</em> australe, <i>bivittatum</i> and <a href="/authored">Aphyosemion cognatum</a><span data-fth-managed-badge="1">CoL ↗</span>. <a href="javascript:alert(1)">bad</a><script>undesired()</script><span style="font-style:italic;color:red">Italic note</span></p></article>');
 try{
  const range=w.document.createRange();range.selectNodeContents(w.document.querySelector("#sample"));w.getSelection().addRange(range);
  const answer=await send({source:"selection",options:{names:"original",references:true}});
  assert.ok(!answer.error,answer.error);
  const {html,markdown,plain}=answer.payload;
  assert.match(html,/https:\/\/www.catalogueoflife.org\/data\/taxon\/FL4M/);
  assert.match(html,/https:\/\/www.gbif.org\/taxon\/FL4M/);
  assert.match(html,/https:\/\/example.org\/authored/);
  assert.ok(!html.includes("data-"));assert.ok(!html.includes("javascript:"));assert.ok(!html.includes("onclick"));
  assert.ok(!html.includes("undesired"));assert.ok(!html.includes("CoL ↗"));assert.ok(!html.includes("style="));
  assert.match(html,/<em>Italic note<\/em>/);
  assert.match(markdown,/\[Aphyosemion cognatum\]\(https:\/\/example.org\/authored\)/);
  assert.match(plain,/Aphyosemion/);
  assert.equal(w.document.querySelector("#sample").innerHTML.includes("data-fth-managed-badge"),true,"live page must be unchanged");
 }finally{dom.window.close();}
});
test("selected authored HTML tables become escaped GFM tables, including species links",{skip:!JSDOM},async()=>{
 const {dom,w,send}=context('<table id="t" data-fth-test="x"><thead><tr><th>Species</th><th>Note</th></tr></thead><tbody><tr><td><i>Aphyosemion australe</i></td><td>field | note</td></tr><tr><td><a href="/original">Fundulopanchax gardneri</a></td><td colspan="1">test</td></tr></tbody></table>');
 try{
  const range=w.document.createRange();range.selectNode(w.document.querySelector("#t"));w.getSelection().addRange(range);
  const result=await send({source:"selection",options:{}});
  assert.ok(!result.error,result.error);
  assert.match(result.payload.markdown,/\| Species \| Note \|/);
  assert.match(result.payload.markdown,/\| --- \| --- \|/);
  assert.match(result.payload.markdown,/field \\\| note/);
  assert.match(result.payload.markdown,/https:\/\/www.catalogueoflife.org\/data\/taxon\/FL4M/);
  assert.match(result.payload.markdown,/https:\/\/example.org\/original/);
  assert.ok(!result.payload.html.includes("data-fth"));
  const table=await send({source:"table",options:{names:"accepted",references:true}});
  assert.equal(table.payload.count,2);
 }finally{dom.window.close();}
});
test("actual selection accepted-name replacement preserves author link",{skip:!JSDOM},async()=>{
 const {dom,w,send}=context('<p id="p">Aphyosemion. A. spurelli and <a href="/record">Aphyosemion australe</a></p>');
 try{
   const range=w.document.createRange();range.selectNodeContents(w.document.querySelector("#p"));w.getSelection().addRange(range);
   const result=await send({source:"selection",options:{names:"accepted"}});
   assert.ok(!result.error,result.error);
   assert.match(result.payload.html,/Fundulopanchax walkeri/);
   assert.ok(!result.payload.html.includes("A. spurelli"));
   assert.match(result.payload.html,/https:\/\/example.org\/record/);
 }finally{dom.window.close();}
});
