import {test} from "node:test";
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import vm from "node:vm";
import {createMatcher} from "../taxonomy.mjs";
test("real hover renderer shows iNaturalist and all available links from accepted taxon, not stale external_links",()=>{
 const matcher=createMatcher(JSON.parse(readFileSync(new URL("../data/fish.json",import.meta.url))));
 const {results,records}=matcher.scanBlocks(['Aphyosemion. "petersi".']);
 const hit=results[0].find(x=>x.form==="context");
 const record=records[hit.ids[0]];
 record.external_links=[]; // simulate a stale transport/cache payload
 class Element {
  constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.attrs={};this.dataset={};this.listeners={};this.classList={toggle(){}};this.style={setProperty(){}};this.hidden=false;}
  append(...nodes){this.children.push(...nodes);}
  replaceChildren(...nodes){this.children=nodes;}
  setAttribute(k,v){this.attrs[k]=v;} removeAttribute(k){delete this.attrs[k];}
  addEventListener(k,fn){this.listeners[k]=fn;}
  attachShadow(){this.shadow=new Element("shadow");return this.shadow;}
  getBoundingClientRect(){return {left:20,top:20,bottom:40,width:250,height:100};}
  get childElementCount(){return this.children.length;}
 }
 const doc={documentElement:new Element("html"),createElement:t=>new Element(t),createDocumentFragment:()=>new Element("fragment"),addEventListener(){}};
 const ctx=vm.createContext({document:doc,window:{addEventListener(){}},CSSStyleSheet:class{replaceSync(){}},innerWidth:1000,innerHeight:800,setTimeout,clearTimeout});
 for(const file of ["reference-links.js","preview.js"])vm.runInContext(readFileSync(new URL("../"+file,import.meta.url),"utf8"),ctx);
 const badge=new Element("a"),preview=ctx.createFishTaxonomyPreview();
 preview.attach(badge,hit,records);badge.listeners.focus(); // hover opens after a short delay; focus opens at once
 const host=doc.documentElement.children[0];
 const walk=n=>[n,...n.children.flatMap(walk)];
 const links=walk(host.shadow).filter(n=>n.tagName==="A");
 assert.ok(links.some(a=>a.attrs["data-source-key"]==="inat"&&a.href==="https://www.inaturalist.org/taxa/107037"&&a.textContent==="iNaturalist ↗"));
 assert.ok(links.some(a=>a.attrs["data-source-key"]==="col"));
 assert.equal(host.hidden,false);
 preview.hide();
});
