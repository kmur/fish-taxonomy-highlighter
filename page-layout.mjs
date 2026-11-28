// Lays the webpage research capture out as A4 sheets, each ending with the
// references for the taxa that appear on that sheet. Content is placed
// greedily; containers and tables split between children/rows (a table's
// header row repeats); an element that cannot split moves to the next
// sheet. Measurement is injectable so the logic can be tested without layout.
export const A4_CONTENT_HEIGHT_PX=Math.floor(273*96/25.4); // 297mm - 2x12mm margins
const ATOMIC=new Set(["IMG","TR","TH","TD","H1","H2","H3","H4","H5","H6","LI","DT","DD","FIGCAPTION","PRE","CODE","A","EM","STRONG","I","B","SPAN","SUP","SUB","BR","HR","THEAD"]);
export function paginate({doc=document,main,header,body,footer,hitsIn,refsFor,pageHeight=A4_CONTENT_HEIGHT_PX,measure,measureNode}){
  measureNode??=node=>node.nodeType===1?node.getBoundingClientRect().height:0;
  let lastHeight=0;
  measure??=(sheet)=>sheet.querySelector(".sheet-body").offsetHeight+(sheet.querySelector(".sheet-refs").hidden?0:sheet.querySelector(".sheet-refs").offsetHeight);
  const sheets=[];let sheet,content,refs,keys,clones,placed;
  function newSheet(){
    sheet=doc.createElement("section");sheet.className="sheet";
    content=doc.createElement("div");content.className="sheet-body";
    refs=doc.createElement("aside");refs.className="sheet-refs";refs.hidden=true;
    sheet.append(content,refs);main.append(sheet);sheets.push(sheet);
    keys=new Map();clones=new Map();placed=0;
  }
  function renderRefs(){
    refs.replaceChildren();refs.hidden=!keys.size;
    if(keys.size)refs.append(...refsFor([...keys.values()],sheets.length));
  }
  const fits=()=>measure(sheet)<=pageHeight+1;
  // Recreate the original ancestors of a node (shallow) in the current sheet.
  function target(chain,node){
    let parent=content,previous=null;
    for(const original of chain){
      let clone=clones.get(original);
      if(!clone){
        if(original.tagName==="TABLE")headerOf(original);
        clone=original.cloneNode(false);parent.append(clone);clones.set(original,clone);
        repeatHeader(original,clone,node,previous);
      }
      parent=clone;previous=original;
    }
    return parent;
  }
  // Header rows are captured the first time a table is seen, before its rows
  // move into sheets, then repeated at the top of each continuation.
  const headers=new Map();
  function headerOf(table){
    if(!headers.has(table)){
      const head=table.querySelector(":scope>thead");
      const row=head?null:table.querySelector(":scope>tbody>tr,:scope>tr");
      const original=head||(row&&row.querySelector(":scope>th")?row:null);
      let copy=null;
      if(original){copy=original.cloneNode(true);copy.dataset.repeatedHeader="";for(const m of copy.querySelectorAll("[data-hit]"))m.removeAttribute("data-hit");}
      headers.set(table,{original,copy});
    }
    return headers.get(table);
  }
  // `owner` is the original parent from the chain: a node tried whole and
  // removed again is detached, so its DOM parent cannot be trusted.
  function repeatHeader(original,clone,node,owner){
    if(original.tagName==="TABLE"){
      const {original:head,copy}=headerOf(original);
      if(head?.tagName==="THEAD"&&node!==head)clone.append(copy.cloneNode(true));
      return;
    }
    if(original.tagName==="TBODY"&&owner?.tagName==="TABLE"){
      const {original:row,copy}=headerOf(owner);
      if(row?.tagName==="TR"&&node!==row)clone.append(copy.cloneNode(true));
    }
  }
  function tryAdd(node,chain){
    const next=keepWithNext(node)?node.nextElementSibling:null;
    const before=new Map(keys);let changed=false;
    for(const entry of hitsIn(node))if(!keys.has(entry.key)){keys.set(entry.key,entry);changed=true;}
    const shellCount=clones.size;
    target(chain,node).append(node);
    if(changed)renderRefs();
    // Headings and table header rows keep with what follows: check that the
    // start of the next block (its first row or child) still fits too.
    let probe=null;
    if(placed&&next){
      if(next.tagName==="TABLE"||next.tagName==="TBODY"){
        const row=next.querySelector("tr:not(:has(> th))")||next.querySelector("tr");
        probe=next.cloneNode(false);if(row)probe.append(row.cloneNode(true));
      }else if(!ATOMIC.has(next.tagName)&&next.firstElementChild&&next.textContent.length>400){
        probe=next.cloneNode(false);probe.append(next.firstElementChild.cloneNode(true));
      }else probe=next.cloneNode(true);
      node.after(probe);
      // A one-line lead-in ("The following species…") also takes the start
      // of the block after it.
      const after=/^H[1-6]$/.test(node.tagName)&&next.tagName==="P"&&next.textContent.length<200?next.nextElementSibling:null;
      if(after){
        const more=after.tagName==="TABLE"?after.cloneNode(false):after.cloneNode(!after.firstElementChild||after.textContent.length<=400);
        if(after.tagName==="TABLE"){const rows=[...after.querySelectorAll("tr")].slice(0,2);for(const r of rows)more.append(r.cloneNode(true));}
        else if(after.firstElementChild&&after.textContent.length>400)more.append(after.firstElementChild.cloneNode(true));
        probe.after(more);const first=probe;probe={remove(){first.remove();more.remove();}};
      }
    }
    const ok=fits();probe?.remove();
    if(ok){placed++;return true;}
    lastHeight=measureNode(node);
    node.remove();
    // Drop shells created only for this attempt.
    for(const [original,clone] of [...clones].slice(shellCount)){clone.remove();clones.delete(original);}
    if(changed){keys=before;renderRefs();}
    return false;
  }
  const keepWithNext=node=>node.nodeType===1&&(/^H[1-6]$/.test(node.tagName)||
    node.tagName==="TR"&&node.children.length>0&&[...node.children].every(c=>c.tagName==="TH"));
  function splittable(node){
    if(node.nodeType!==1||ATOMIC.has(node.tagName))return false;
    // Step into wrappers (a table's single <tbody>, nested page divs) too.
    const parts=[...node.childNodes].filter(n=>n.nodeType===1||n.textContent.trim());
    return parts.length>1||(parts.length===1&&parts[0].nodeType===1);
  }
  // One of a run of same-looking siblings (auction lots, product tiles,
  // gallery items): never split it unless it is nearly a page tall.
  const signature=n=>n.tagName+"."+[...(n.classList||[])].filter(c=>!/active|selected|current|first|last|odd|even|\d/i.test(c)).sort().join(".");
  function repeated(node,chain){
    const parent=chain[chain.length-1];if(node.nodeType!==1||!parent)return false;
    const sig=signature(node);
    // Siblings may already have moved into sheets; count those in the
    // original parent and in its clone.
    const pool=[...parent.children,...(clones.get(parent)?.children||[])];
    return pool.filter(n=>n!==node&&signature(n)===sig).length>=2;
  }
  function place(node,chain){
    if(tryAdd(node,chain))return;
    // A short block (a card, a paragraph) moves to the next sheet whole;
    // so does a repeated card up to most of a page. Only long blocks (big
    // tables, page sections) are split.
    const limit=repeated(node,chain)?0.85:0.35;
    if(placed&&lastHeight>0&&lastHeight<=pageHeight*limit){
      newSheet();if(tryAdd(node,chain))return;
    }
    if(splittable(node)){
      const kids=[...node.childNodes];
      for(const kid of kids)place(kid,[...chain,node]);
      return;
    }
    if(placed){newSheet();if(tryAdd(node,chain))return;}
    // Taller than a whole page and cannot split: place it anyway.
    target(chain,node).append(node);placed++;
    for(const entry of hitsIn(node))if(!keys.has(entry.key))keys.set(entry.key,entry);
    renderRefs();
  }
  main.replaceChildren();newSheet();
  if(header){content.append(header);placed++;}
  for(const kid of [...body.childNodes])place(kid,[body]);
  if(footer)place(footer,[]);
  return sheets;
}
