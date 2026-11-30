import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {paintPanelActions} from "../panel-scan-flow.mjs";
import {applyPanelView} from "../panel-views.mjs";
const JSDOM=process.env.FTH_TEST_DOM_MODULE?(await import(process.env.FTH_TEST_DOM_MODULE)).JSDOM:null;
test("unknown URL offers both scan and web PDF form; recognized native PDF replaces webpage UI",{skip:!JSDOM},()=>{
 const dom=new JSDOM(readFileSync(new URL("../panel.html",import.meta.url),"utf8"));
 try{
  const doc=dom.window.document,$=id=>doc.getElementById(id);
  paintPanelActions(doc,"unknown");
  assert.equal($("panel-scan").hidden,false);assert.equal($("panel-pdf").hidden,false);
  assert.equal($("panel-pdf").textContent,"Open web PDF…");
  paintPanelActions(doc,"pdf");applyPanelView(doc,"matches",{nativePdf:true});
  assert.equal($("panel-scan").hidden,true);assert.equal($("panel-pdf").hidden,false);
  assert.equal($("panel-pdf").textContent,"Open this PDF");assert.equal($("panel-pdf").classList.contains("primary"),true);
  assert.equal($("summary").hidden,true);assert.equal($("panel-actions").hidden,false);
  applyPanelView(doc,"lookup",{nativePdf:true});assert.equal($("panel-control-frame").hidden,false);
  applyPanelView(doc,"matches");paintPanelActions(doc,"web");
  assert.equal($("panel-scan").hidden,false);assert.equal($("panel-pdf").hidden,true);assert.equal($("summary").hidden,false);
 }finally{dom.window.close();}
});
