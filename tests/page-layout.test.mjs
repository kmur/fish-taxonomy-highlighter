import {test} from "node:test";
import assert from "node:assert/strict";
import {paginate} from "../page-layout.mjs";
const JSDOM=process.env.FTH_TEST_DOM_MODULE?(await import(process.env.FTH_TEST_DOM_MODULE)).JSDOM:null;

function build(doc,rows=30){
  const body=doc.createElement("article");body.className="source-body";
  body.innerHTML="<h2>Stingrays</h2><table class='wikitable'><tbody><tr><th>Common</th><th>Scientific</th></tr>"+
    Array.from({length:rows},(_,i)=>`<tr><td>Fish ${i}</td><td>Species ${i}<span data-hit="${i}"></span></td></tr>`).join("")+
    "</tbody></table><p>Closing text mentions Species 3<span data-hit=\"3\"></span>.</p>";
  return body;
}
// Simulated layout: 20px per row/heading/paragraph, 10px per reference line.
const measure=sheet=>20*sheet.querySelectorAll(".sheet-body tr,.sheet-body h2,.sheet-body p,.sheet-body header").length+
  10*sheet.querySelectorAll(".sheet-refs .ref").length;

test("each sheet lists exactly the taxa on it; tables split with the header repeated; nothing lost",{skip:!JSDOM},()=>{
  const doc=new JSDOM("<main id=m></main>").window.document,main=doc.getElementById("m");
  const header=doc.createElement("header");header.textContent="Title";
  const footer=doc.createElement("footer");footer.textContent="Attribution";
  const body=build(doc);
  const hitsIn=node=>node.nodeType!==1?[]:(node.matches("[data-hit]")?[node]:[...node.querySelectorAll("[data-hit]")]).map(m=>({key:"k"+m.dataset.hit}));
  const refsFor=entries=>entries.map(e=>{const d=doc.createElement("div");d.className="ref";d.textContent=e.key;return d;});
  const sheets=paginate({doc,main,header,body,footer,hitsIn,refsFor,pageHeight:300,measure});
  assert.ok(sheets.length>=4,"several sheets: "+sheets.length);
  for(const sheet of sheets){
    assert.ok(measure(sheet)<=300,"fits");
    const onPage=[...new Set([...sheet.querySelectorAll(".sheet-body [data-hit]")].map(m=>"k"+m.dataset.hit))].sort();
    const listed=[...sheet.querySelectorAll(".sheet-refs .ref")].map(r=>r.textContent).sort();
    assert.deepEqual(listed,onPage,"references match the page");
    const table=sheet.querySelector(".sheet-body table");
    if(table&&sheet!==sheets[0])assert.ok(table.querySelector("tr").querySelector("th"),"header row repeated");
  }
  const allRows=sheets.flatMap(s=>[...s.querySelectorAll(".sheet-body tr:not([data-repeated-header])")]).map(r=>r.textContent);
  assert.equal(allRows.length,31);assert.equal(allRows[1],"Fish 0Species 0");assert.equal(allRows.at(-1),"Fish 29Species 29");
  assert.ok(sheets.at(-1).textContent.includes("Attribution"));
  assert.equal(sheets[0].querySelector(".sheet-body header").textContent,"Title");
  assert.equal(body.childNodes.length,0,"every node moved into a sheet");
});

test("short blocks such as auction cards move to the next sheet whole instead of splitting",{skip:!JSDOM},()=>{
  const doc=new JSDOM("<main id=m></main>").window.document,main=doc.getElementById("m");
  const body=doc.createElement("article");
  body.innerHTML=Array.from({length:5},(_,i)=>`<div class="lot"><h2>Lot ${i}</h2><p>Species ${i}<span data-hit="${i}"></span></p><p>Killifish</p></div>`).join("");
  const measure=sheet=>20*sheet.querySelectorAll(".sheet-body h2,.sheet-body p").length+10*sheet.querySelectorAll(".sheet-refs .ref").length;
  const measureNode=node=>node.nodeType===1?20*node.querySelectorAll("h2,p").length:0;
  const hitsIn=node=>node.nodeType!==1?[]:(node.matches("[data-hit]")?[node]:[...node.querySelectorAll("[data-hit]")]).map(m=>({key:"k"+m.dataset.hit}));
  const refsFor=entries=>entries.map(e=>{const d=doc.createElement("div");d.className="ref";d.textContent=e.key;return d;});
  const sheets=paginate({doc,main,header:null,body,footer:null,hitsIn,refsFor,pageHeight:150,measure,measureNode});
  for(const sheet of sheets)for(const lot of sheet.querySelectorAll(".lot"))assert.equal(lot.querySelectorAll("h2,p").length,3,"card kept whole");
  assert.equal(sheets.flatMap(s=>[...s.querySelectorAll(".lot")]).length,5);
});
