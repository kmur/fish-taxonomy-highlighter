import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const event=()=>({listeners:[],addListener(fn){this.listeners.push(fn);}});
const installed=event(),messages=event(),clicked=event();
let store={},menus=[],calls=[],injections=[],injected=false,gestureCalls=[];
const data=JSON.parse(readFileSync(new URL("../data/fish.json",import.meta.url)));
globalThis.fetch=async()=>({ok:true,json:async()=>data});
globalThis.chrome={
 runtime:{id:"test",getURL:p=>p,onInstalled:installed,onStartup:event(),onMessage:messages},
 sidePanel:{open:opts=>{gestureCalls.push(["open",opts]);return Promise.resolve();}},
 storage:{session:{set:v=>{gestureCalls.push(["session",v]);return Promise.resolve();}},local:{get:async keys=>keys===null?{...store}:typeof keys==="string"?{[keys]:store[keys]}:Object.fromEntries(keys.map(k=>[k,store[k]]))}},
 permissions:{onAdded:event(),onRemoved:event()},contextMenus:{
  update:(id,props,cb)=>{
   const index=menus.findIndex(m=>m.id===id);
   if(index<0){chrome.runtime.lastError={message:"Cannot find menu item "+id};try{cb()}finally{delete chrome.runtime.lastError;}return;}
   menus[index]={...menus[index],...props};cb();
  },
  create:(menu,cb)=>{menus.push(menu);cb();},onClicked:clicked
 },
 tabs:{onActivated:event(),onUpdated:event(),sendMessage:async(tab,req,options)=>{
  if(!injected)throw new Error("No receiver");
  calls.push({tab,req,options});return {payload:{count:1},ok:true};
 }},
 scripting:{executeScript:async args=>{injections.push(args);injected=true;}},
};
await import("../background.mjs");
const send=(req,sender={id:"test"})=>new Promise(resolve=>assert.equal(messages.listeners[0](req,sender,resolve),true));
test("selection context menus are limited to HTTP(S), create on install, inject once into selected frame",async()=>{
 const install=installed.listeners.find(fn=>String(fn).includes("menuRegistry.install"));
 await install();await install();
 assert.equal(menus.length,5);assert.ok(menus.filter(menu=>menu.id!=="fth-lookup-selection").every(menu=>menu.contexts[0]==="selection"&&menu.documentUrlPatterns.length===2));
 assert.equal(menus.find(menu=>menu.id==="fth-lookup-selection").documentUrlPatterns,undefined);
 clicked.listeners[0]({menuItemId:"fth-copy-markdown",frameId:3,selectionText:"Potamotrygon motoro"},{id:17});
 await new Promise(resolve=>setTimeout(resolve,10));
 assert.equal(injections.length,1);
 assert.deepEqual(injections[0].target,{tabId:17,frameIds:[3]});
 assert.ok(!injections[0].files.includes("page.js"));
 assert.equal(calls[0].req.format,"markdown");assert.equal(calls[0].req.copy,true);
 const result=await send({type:"capture-export-selection",tabId:17,source:"table"});
 assert.equal(result.payload.count,1);
 assert.equal(injections.length,1);
});
test("selection matching uses current filter and local name resolution",async()=>{
 store.taxonFilter={rank:"environment",code:"freshwater",mode:"only"};
 const result=await send({type:"match-export-text",blocks:["Potamotrygon motoro and Latimeria chalumnae"]},{id:"test",tab:{id:17}});
 assert.equal(result.results[0].length,1);
 assert.equal(result.records[result.results[0][0].ids[0]].name,"Potamotrygon motoro");
});

test("lookup context action opens the panel before storing the local selection",async()=>{
  clicked.listeners[0]({menuItemId:"fth-lookup-selection",selectionText:"Potamotrygon motoro"},{id:17,windowId:5});
  assert.deepEqual(gestureCalls[0],["open",{windowId:5}]);
  assert.equal(gestureCalls[1][1]["fth-selection-lookup:17"].value,"Potamotrygon motoro");
});
