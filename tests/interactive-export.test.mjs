import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createMatcher} from "../taxonomy.mjs";
import {interactiveData,buildInteractiveHtml} from "../interactive-export.mjs";
const JSDOM=process.env.FTH_TEST_DOM_MODULE?(await import(process.env.FTH_TEST_DOM_MODULE)).JSDOM:null;
const matcher=createMatcher(JSON.parse(readFileSync(new URL("../data/fish.json",import.meta.url))));

function sample(extraWritten){
  const r=matcher.scanBlocks(["Aphyosemion australe and Nimbapanchax viridie."]);
  const hits=r.results[0];if(extraWritten)hits[0]={...hits[0],written:extraWritten};
  const linksFor=record=>[{label:"CoL",url:record.col||"https://www.catalogueoflife.org/data/taxon/X",isAKA:false,primary:true},{label:"AKA KMI",url:"https://aka.org/aka-species/x/",isAKA:true}];
  const data={...interactiveData({hits,records:r.records},{review:true},linksFor),layout:"research"};
  const body=`<article class="source-body"><p>Aphyosemion australe<a class="fth-export-badge fth-species" data-hit="0" id="fth-hit-0" href="https://www.catalogueoflife.org/data/taxon/FL4M">CoL ↗</a> and Nimbapanchax viridie<span class="fth-export-badge fth-review" data-hit="1" id="fth-hit-1" tabindex="0">?</span>.</p></article>`;
  return buildInteractiveHtml({title:"Lots <test>",url:"https://auction.fish/lots/",capturedAt:"2026-11-26T00:00:00Z",headerHtml:"<header class='source'><h1>Lots</h1></header>",bodyHtml:body,css:"body{}",data});
}
function open(html,{touch=false}={}){
  const dom=new JSDOM(html,{runScripts:"dangerously",pretendToBeVisual:true,beforeParse(w){w.matchMedia=q=>({matches:touch&&/hover: none/.test(q)});}});
  return dom;
}
test("self-contained file: data, index, only its own script",()=>{
  const html=sample();
  assert.match(html,/<title>Lots &lt;test&gt; — annotated copy<\/title>/);
  assert.equal((html.match(/<script/g)||[]).length,2,"embedded JSON + card script only");
  assert.match(html,/Species on this page \(2\)/);
  assert.match(html,/href="#fth-hit-0"/);
});
test("hover opens a card with the accepted name and links; review lists candidates; Escape closes",{skip:!JSDOM},async()=>{
  const dom=open(sample()),w=dom.window,doc=w.document;
  const badge=doc.getElementById("fth-hit-0");
  badge.dispatchEvent(new w.MouseEvent("mouseover",{bubbles:true}));
  const card=doc.getElementById("fth-card");
  assert.equal(card.hidden,false);
  assert.match(card.textContent,/Accepted species/);assert.match(card.textContent,/Aphyosemion australe/);
  assert.match(card.textContent,/Cyprinodontiformes › Nothobranchiidae › Aphyosemion/);
  const links=[...card.querySelectorAll("a")];assert.equal(links.length,2);
  assert.ok(links.every(a=>a.target==="_blank"&&a.rel==="noopener noreferrer"));
  doc.getElementById("fth-hit-1").dispatchEvent(new w.FocusEvent("focusin",{bubbles:true}));
  assert.match(card.textContent,/Needs review/);assert.match(card.textContent,/Nimbapanchax viridis/);
  doc.dispatchEvent(new w.KeyboardEvent("keydown",{key:"Escape",bubbles:true}));
  assert.equal(card.hidden,true);
});
test("phones: first tap on a badge opens the card instead of leaving the page",{skip:!JSDOM},()=>{
  const dom=open(sample(),{touch:true}),w=dom.window,doc=w.document,badge=doc.getElementById("fth-hit-0");
  // Real taps fire touchstart, then mouseover/focus, then click.
  badge.dispatchEvent(new w.Event("touchstart",{bubbles:true}));
  badge.dispatchEvent(new w.MouseEvent("mouseover",{bubbles:true}));
  badge.dispatchEvent(new w.FocusEvent("focusin",{bubbles:true}));
  const click=new w.MouseEvent("click",{bubbles:true,cancelable:true});badge.dispatchEvent(click);
  assert.equal(click.defaultPrevented,true);assert.equal(doc.getElementById("fth-card").hidden,false);
  const again=new w.MouseEvent("click",{bubbles:true,cancelable:true});badge.dispatchEvent(again);
  assert.equal(again.defaultPrevented,false,"second tap follows the badge link");
});
test("page text cannot break out of the embedded data",{skip:!JSDOM},()=>{
  const html=sample('</script><script>window.pwned=1</script><!--');
  assert.ok(!html.includes('</script><script>window.pwned'));
  const dom=open(html),w=dom.window;
  assert.equal(w.pwned,undefined);
  w.document.getElementById("fth-hit-0").dispatchEvent(new w.MouseEvent("mouseover",{bubbles:true}));
  assert.match(w.document.getElementById("fth-card").textContent,/window\.pwned/,"shown as text");
});
