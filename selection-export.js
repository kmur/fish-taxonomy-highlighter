(() => {
  // After an extension reload, a copy injected by the previous extension
  // context can leave this flag behind with a dead listener. Only skip
  // installation when the earlier copy can still reach the runtime.
  const alive=()=>{try{return Boolean(chrome.runtime?.id);}catch{return false;}};
  if(globalThis.fthSelectionExportInstalled?.alive?.())return;
  globalThis.fthSelectionExportInstalled={alive};
  const exporter=globalThis.fthResearchExport;
  const BLOCK="p,li,td,th,blockquote,dt,dd,figcaption,h1,h2,h3,h4,h5,h6,pre,div,section,article,main";
  // Editing controls and print-irrelevant chrome (Wikipedia/MediaWiki and
  // generic "noprint" conventions). Not article content.
  const CLUTTER=".mw-editsection,.noprint,.mw-jump-link,.navbox,.vector-page-toolbar,.vector-column-end,.vector-toc,.vector-sticky-header,.mw-indicators,[role=toolbar]";
  // Badge placeholders. Private-use characters survive the HTML whitelist;
  // web-export.html swaps them for badges built from confirmed matches.
  const BADGE_OPEN="\uE000",BADGE_CLOSE="\uE001",BADGE_STRAY=/[\uE000\uE001]/g;
  const readDisplay=value=>({linkStyle:["subtle","underline"].includes(value?.linkStyle)?value.linkStyle:"badge",
    density:value?.density==="first"?"first":"every",
    higher:["all","first","none"].includes(value?.higher)?value.higher:"all"});
  function selectedFragment(fallbackText,sanitizeOptions={}){
    const selected=window.getSelection();
    const doc=document.implementation.createHTMLDocument("");
    const root=doc.createElement("div");
    if(selected&&selected.rangeCount&&!selected.isCollapsed){
      for(let i=0;i<selected.rangeCount;i++){
        const range=selected.getRangeAt(i),fragment=range.cloneContents();
        // A selection inside one inline element often clones only its text;
        // preserve enclosing italic/bold/anchor semantics, not page styles.
        let wrapper=fragment;
        let ancestor=range.commonAncestorContainer.nodeType===1?range.commonAncestorContainer:range.commonAncestorContainer.parentElement;
        while(ancestor&&["A","EM","I","B","STRONG","U","S","SUP","SUB","SPAN","CODE"].includes(ancestor.tagName)){
          const shell=ancestor.cloneNode(false);shell.append(wrapper);wrapper=shell;ancestor=ancestor.parentElement;
        }
        root.append(exporter.sanitize(wrapper,doc,location.href,sanitizeOptions));
        if(i+1<selected.rangeCount)root.append(doc.createElement("br"));
      }
    }else if(typeof fallbackText==="string"&&fallbackText.trim())root.append(doc.createTextNode(fallbackText));
    if(!root.textContent.trim())throw new Error("Select some readable webpage text first.");
    return {doc,root};
  }

  function collect(root,doc){
    const walker=doc.createTreeWalker(root,NodeFilter.SHOW_TEXT),blocks=[];
    let current=null;
    for(let node=walker.nextNode();node;node=walker.nextNode()){
      if(!node.nodeValue)continue;
      const container=node.parentElement?.closest(BLOCK)||root;
      if(!current||current.container!==container){
        current={container,text:"",spans:[]};blocks.push(current);
      }else if(current.spans.length){
        const previous=current.spans.at(-1).node;
        if(previous.nextSibling?.nodeName==="BR")current.text+="\n";
      }
      const start=current.text.length;
      current.text+=node.nodeValue;
      current.spans.push({node,start,end:current.text.length});
    }
    const nonempty=blocks.filter(b=>b.text.trim());
    let headingText="",previous=null,listParent=null,listText="";
    for(const block of nonempty){
      const tag=block.container.tagName||"";
      if(/^H[1-6]$/.test(tag))headingText=block.text.trim().slice(0,300);
      const list=["LI","DD","TD"].includes(tag),parent=block.container.parentElement;
      if(list){
        if(parent!==listParent){listParent=parent;listText=previous&&previous.text.length<=300?previous.text:"";}
        else if(previous)listText=(listText+"\n"+previous.text).slice(-1200);
      }else{listParent=null;listText="";}
      block.hint={headingText,previousText:list?listText:"",listStart:list};
      previous=block;
    }
    return nonempty;
  }
  // Place a badge placeholder right after a matched name, as page.js does.
  // Inside an authored link it goes after the link so the link is untouched.
  function insertBadgeToken(doc,root,block,hit,text){
    const to=block.spans.find(span=>span.start<hit.end&&span.end>=hit.end);
    if(!to||!to.node.parentNode)return false;
    const token=doc.createTextNode(text);
    const authored=to.node.parentElement?.closest("a[href]");
    if(authored&&root.contains(authored)){authored.after(token);return true;}
    const offset=hit.end-to.start;
    if(offset<to.node.nodeValue.length)to.node.splitText(offset);
    to.node.after(token);return true;
  }
  function linkHit(doc,block,hit,record,options){
    if(hit.uncertain||!record)return false;
    const {links:refs,primary}=globalThis.fthReferencePresentation(record,"preferred",[hit]);
    const allowed=link=>!options.providers||options.providers.includes(link.sourceKey)||link.isPack&&options.providers.includes("packs");
    const col=options.annotations===false?null:(primary&&allowed(primary)?primary:refs.find(ref=>ref.sourceKey==="col"&&allowed(ref)));
    const from=block.spans.find(span=>span.start<=hit.start&&span.end>hit.start);
    const to=block.spans.find(span=>span.start<hit.end&&span.end>=hit.end);
    if(!from||!to)return false;
    // Existing authored links take precedence. Never nest <a> or replace
    // a URL that was already in the selected webpage.
    if(block.spans.some(span=>span.start<hit.end&&span.end>hit.start&&span.node.parentElement?.closest("a[href]")))return false;
    const range=doc.createRange();
    try{
      range.setStart(from.node,hit.start-from.start);range.setEnd(to.node,hit.end-to.start);
      const anchor=col?doc.createElement("a"):doc.createElement("span");
      if(col)anchor.setAttribute("href",col.url);
      const original=range.extractContents();
      if(options.names==="accepted"){
        const name=record.accepted_name||record.name;
        const element=record.rank==="species"||record.rank==="genus"?doc.createElement("em"):doc.createElement("span");
        element.textContent=name;anchor.append(element);
      }else anchor.append(original);
      const fragment=doc.createDocumentFragment();fragment.append(anchor);
      if(options.references&&options.annotations!==false){
        const others=refs.filter(ref=>ref.sourceKey!==col?.sourceKey&&allowed(ref));
        if(others.length){
          fragment.append(doc.createTextNode(" ("));
          others.forEach((ref,i)=>{
            if(i)fragment.append(doc.createTextNode(" · "));
            const a=doc.createElement("a");a.setAttribute("href",ref.url);a.textContent=ref.label;fragment.append(a);
          });
          fragment.append(doc.createTextNode(")"));
        }
      }
      range.insertNode(fragment);
      return Boolean(col);
    }catch{return false;}
  }
  async function capture(message){
    const {doc,root}=selectedFragment(message.selectionText);
    const options=exporter.normalize(message.options);
    const blocks=collect(root,doc);
    const response=await chrome.runtime.sendMessage({type:"match-export-text",blocks:blocks.map(b=>b.text),hints:blocks.map(b=>b.hint)});
    if(response?.error||!response?.results)throw new Error(response?.error||"Taxonomic matching unavailable.");
    const hits=response.results.flat();
    if(message.source==="table")return exporter.table(hits,response.records,options);
    let count=0;
    for(let i=0;i<blocks.length;i++){
      const block=blocks[i];
      for(const hit of [...response.results[i]].sort((a,b)=>b.start-a.start)){
        if(linkHit(doc,block,hit,response.records[hit.ids[0]],options))count++;
      }
    }
    // A second whitelist pass removes any partial wrapper fragments and
    // guarantees no extension-specific attributes survive Range operations.
    const cleaned=doc.createElement("div");
    cleaned.append(exporter.sanitize(root,doc,location.href));
    return {count,html:cleaned.firstElementChild?.innerHTML||cleaned.innerHTML,
      plain:exporter.domPlain(cleaned),markdown:exporter.domMarkdown(cleaned),csv:exporter.table(hits,response.records,options).csv};
  }
  async function captureWeb(message){
    const scope=["page","visible","selection"].includes(message.scope)?message.scope:"page";
    const options={...exporter.normalize(message.options),annotations:message.options?.annotations!==false,providers:message.options?.providers};
    const fullColor=message.options?.layout==="original";
    const main=document.querySelector("main,[role=main]")||document.body;
    const styleProperties="color background-color border-color border-style border-width border-radius border-top-color border-right-color border-bottom-color border-left-color border-top-style border-right-style border-bottom-style border-left-style border-top-width border-right-width border-bottom-width border-left-width padding-top padding-right padding-bottom padding-left margin-top margin-bottom font-weight font-style text-align text-decoration-line display flex-direction flex-wrap align-items justify-content gap row-gap column-gap vertical-align white-space".split(" ");
    const cards=new WeakMap();
    const layoutChildren=el=>[...el.children].filter(child=>!skip(child)&&!["SCRIPT","STYLE","TEMPLATE"].includes(child.tagName));
    function cardLike(el){
      if(cards.has(el))return cards.get(el);
      const kids=layoutChildren(el),counts=new Map();
      for(const kid of kids){const sig=kid.tagName+"."+[...kid.classList].filter(c=>!/active|selected|current|first|last|odd|even|\d/i.test(c)).sort().join(".");counts.set(sig,(counts.get(sig)||0)+1);}
      const top=counts.size?Math.max(...counts.values()):0;
      const result=kids.length>=3&&top>=Math.max(3,Math.ceil(kids.length*.6));
      cards.set(el,result);return result;
    }
    // A flex row holding a wide region (article beside a sidebar) is page
    // structure, not inline content.
    // Columns on the page: cards whose top edge lines up with the first.
    function columnsOf(el){
      const kids=layoutChildren(el).map(k=>k.getBoundingClientRect()).filter(r=>r.width>0&&r.height>0);
      if(!kids.length){const tracks=getComputedStyle(el).gridTemplateColumns.trim();return /^(none|)$/.test(tracks)||/repeat\(/.test(tracks)?1:Math.min(8,tracks.split(/\s+/).length);}
      return Math.max(1,Math.min(8,kids.filter(r=>Math.abs(r.top-kids[0].top)<3).length));
    }
    const layoutRow=el=>layoutChildren(el).some(kid=>kid.getBoundingClientRect().width>=400);
    const captureStyle=node=>{
      if(!fullColor||node.nodeType!==1)return null;
      let original=node;
      if(!node.isConnected&&node.id)original=document.getElementById(node.id)||node;
      if(!original.isConnected&&node.tagName==="IMG")original=loaded.get(node.src)||node;
      if(!original.isConnected)return node.style; // already sanitized selection/clone
      const style=getComputedStyle(original),result={};
      for(const property of styleProperties){const value=style.getPropertyValue(property);if(value)result[property]=value;}
      const capPx=(v,max=24)=>{const m=String(v).match(/^(-?[\d.]+)px$/);return m?Math.min(max,Math.max(0,Number(m[1])))+"px":"";};
      for(const prop of ["padding-top","padding-right","padding-bottom","padding-left","margin-top","margin-bottom","gap","row-gap","column-gap","border-width","border-top-width","border-right-width","border-bottom-width","border-left-width","border-radius"])result[prop]=capPx(result[prop],prop.includes("border")?10:24);
      result["font-family"]=/monospace/i.test(style.fontFamily)?"monospace":/serif/i.test(style.fontFamily)&&!/sans-serif/i.test(style.fontFamily)?"serif":"system-ui";
      result["font-size"]=Math.max(10,Math.min(30,parseFloat(style.fontSize)||14))+"px";result["line-height"]="1.35";
      result["max-width"]="100%";
      // Keep multi-column layout only for repeating cards (auction lots,
      // product tiles). Page-structure grids and flex rows (article + table
      // of contents + side panels) become normal flow, otherwise the article
      // lands in one narrow track and tables collapse to a letter per line.
      // Repeating cards (CSS grid, or a wrapping flex row such as
      // Bootstrap's .row > .col-*) become a grid with the page's own number
      // of equal columns, so every row matches the page; the PDF then scales
      // the whole capture to the A4 width.
      const isGrid=["grid","inline-grid"].includes(style.display);
      const isRow=["flex","inline-flex"].includes(style.display)&&style.flexDirection==="row";
      if((isGrid||isRow&&style.flexWrap!=="nowrap")&&cardLike(original)){
        const cols=columnsOf(original);
        result.display="grid";
        result["grid-template-columns"]=cols>1?"repeat("+cols+",minmax(0,1fr))":"minmax(0,1fr)";
        if(isRow){delete result["flex-wrap"];delete result["flex-direction"];}
      }else if(isGrid){
        // A single child stretches to full width in an auto-fit grid: harmless.
        if(layoutChildren(original).length<=1)result["grid-template-columns"]="minmax(0,1fr)";
        else{result.display="block";delete result["gap"];delete result["row-gap"];delete result["column-gap"];}
      }else if(isRow){
        if(!cardLike(original)&&layoutRow(original))result.display="block";
        else result["flex-wrap"]="wrap";
      }
      const parent=original.parentElement,ps=parent&&getComputedStyle(parent);
      if(ps&&cardLike(parent)&&(["grid","inline-grid"].includes(ps.display)||["flex","inline-flex"].includes(ps.display)&&ps.flexDirection==="row"&&ps.flexWrap!=="nowrap")){
        // A card fills its grid cell; long names wrap instead of widening it.
        result.width="auto";result["max-width"]="none";result["min-width"]="0";
        result["flex-basis"]="auto";result["flex-grow"]="0";result["flex-shrink"]="1";
      }
      // A card that fills its cell on the page (Bootstrap h-100) keeps doing
      // so, so the cards in a row stay the same height.
      const cell=original.parentElement,row=cell?.parentElement,rs=row&&getComputedStyle(row);
      if(cell&&rs&&cardLike(row)&&layoutChildren(cell).length===1&&(["grid","inline-grid"].includes(rs.display)||["flex","inline-flex"].includes(rs.display)&&rs.flexWrap!=="nowrap")){
        const cs=getComputedStyle(cell),inner=cell.getBoundingClientRect().height-parseFloat(cs.paddingTop||0)-parseFloat(cs.paddingBottom||0);
        const h=original.getBoundingClientRect().height;
        if(h>0&&Math.abs(h-inner)<3)result.height="100%";
      }
      if(original.tagName==="IMG")result["width"]="100%";
      return result;
    };
    function palette(){
      const result={};
      if(!fullColor)return result;
      result.color=getComputedStyle(main).color;
      for(let n=main;n;n=n.parentElement){
        const bg=getComputedStyle(n).backgroundColor;
        if(bg&&bg!=="transparent"&&!/rgba\([^)]*,\s*0\s*\)$/.test(bg)&&bg!=="rgba(0, 0, 0, 0)"){result.backgroundColor=bg;break;}
      }
      return result;
    }
    let images=0,omittedImages=0,imageBytes=0,remoteImages=0;
    const loaded=new Map([...document.images].filter(img=>img.complete&&img.naturalWidth).map(img=>[img.currentSrc||img.src,img]));
    // Never fetch protected/cross-origin images or carry live URL requests
    // into the exported document. Only already-loaded, readable pixels.
    const imageEncoder=node=>{
      if(!message.options?.images)return null;
      let img=loaded.get(node.currentSrc||node.src);try{img||=loaded.get(new URL(node.getAttribute("src")||"",location.href).href);}catch{}
      // Readable pixels are embedded; cross-site or not-yet-loaded images
      // are referenced by their https address and loaded by the export page.
      const remote=()=>{
        if(images>=1500)return null;
        for(const value of [node.getAttribute("src"),node.getAttribute("data-src"),node.currentSrc]){ // standard size first: smaller PDFs
          if(!value||/^data:/i.test(value))continue;
          try{const url=new URL(value,location.href);if(url.protocol==="https:"&&!url.username&&!url.password){images++;remoteImages++;return url.href;}}catch{}
        }
        return null;
      };
      if(!img||images>=80||imageBytes>=2_000_000){const url=remote();if(!url)omittedImages++;return url;}
      try{
        const ratio=Math.min(1,900/Math.max(img.naturalWidth,img.naturalHeight));
        const c=document.createElement("canvas");c.width=Math.max(1,Math.round(img.naturalWidth*ratio));c.height=Math.max(1,Math.round(img.naturalHeight*ratio));
        c.getContext("2d").drawImage(img,0,0,c.width,c.height);
        const value=c.toDataURL("image/jpeg",.78);
        if(imageBytes+value.length>2_000_000){const url=remote();if(!url)omittedImages++;return url;}
        images++;imageBytes+=value.length;return value;
      }catch{const url=remote();if(!url)omittedImages++;return url;}
    };
    const intersects=rects=>[...rects].some(r=>r.width>0&&r.height>0&&r.bottom>0&&r.right>0&&r.top<innerHeight&&r.left<innerWidth);
    const skip=node=>{
      if(node.nodeType===1){
        if(node.matches("nav,header,footer,aside,[role=navigation],[contenteditable]:not([contenteditable=false]),[data-fth-preview]"))return true;
        if(node.matches(CLUTTER))return true;
        if(node.isConnected){const style=getComputedStyle(node);if(style.display==="none"||style.visibility==="hidden"||style.visibility==="collapse")return true;}
      }
      if(scope==="visible"&&node.isConnected){
        if(node.nodeType===3&&node.nodeValue.trim()){const r=document.createRange();r.selectNodeContents(node);return !intersects(r.getClientRects());}
        if(node.nodeType===1&&node.tagName==="IMG")return !intersects(node.getClientRects());
      }
      return false;
    };
    let doc,root;
    if(scope==="selection")({doc,root}=selectedFragment(undefined,{imageEncoder,captureStyle:fullColor?captureStyle:null,remoteImages:true}));
    else{
      doc=document.implementation.createHTMLDocument("");root=doc.createElement("div");
      root.append(exporter.sanitize(main,doc,location.href,{imageEncoder,skip,captureStyle:fullColor?captureStyle:null,remoteImages:true}));
    }
    if(!root.textContent.trim())throw new Error("No readable text in the chosen content scope.");
    if(root.textContent.length>750_000)throw new Error("This capture is too large. Choose the visible section or select a smaller portion.");
    // Page text can never inject badge placeholders.
    {const w=doc.createTreeWalker(root,4/*SHOW_TEXT*/);for(let n=w.nextNode();n;n=w.nextNode())if(BADGE_STRAY.test(n.nodeValue))n.nodeValue=n.nodeValue.replace(BADGE_STRAY,"");}
    const blocks=collect(root,doc),hits=[],records={},perBlock=[];
    // Bound messages for long loaded pages.
    for(let i=0;i<blocks.length;i+=100){
      const slice=blocks.slice(i,i+100);
      const response=await chrome.runtime.sendMessage({type:"match-export-text",blocks:slice.map(b=>b.text),hints:slice.map(b=>b.hint)});
      if(response?.error||!response?.results)throw new Error(response?.error||"Taxonomic matching unavailable.");
      Object.assign(records,response.records);
      for(const result of response.results)perBlock.push(result.map(hit=>{hits.push(hit);return {hit,index:hits.length-1};}));
    }
    // Same badge density rules as the live page (page.js paint()).
    let display=readDisplay();
    try{display=readDisplay((await chrome.storage?.local?.get("displaySettings"))?.displaySettings);}catch{}
    const badged=new Set();
    if(message.options?.badges!==false){
      const seen=new Set();
      for(const {hit,index} of perBlock.flat()){
        const higher=hit.ids.every(id=>records[id]?.rank!=="species");
        const first=higher?display.higher==="first":display.density==="first";
        const key=hit.ids.join(",")+(hit.uncertain?"|review":"");
        if(higher&&display.higher==="none")continue;
        if(first&&seen.has(key))continue;
        seen.add(key);badged.add(index);
      }
    }
    const linking=options.annotations||options.names==="accepted";
    for(let j=0;j<blocks.length;j++)
      for(const {hit,index} of [...perBlock[j]].sort((a,b)=>b.hit.start-a.hit.start)){
        if(badged.has(index))insertBadgeToken(doc,root,blocks[j],hit,BADGE_OPEN+index+BADGE_CLOSE);
        if(linking)linkHit(doc,blocks[j],hit,records[hit.ids[0]],{...options,references:false});
      }
    let sourceUrl=location.href;
    try{const url=new URL(sourceUrl);url.username="";url.password="";url.hash="";for(const key of [...url.searchParams.keys()])if(/token|session|password|secret|auth|key|signature/i.test(key))url.searchParams.delete(key);sourceUrl=url.href;}catch{}
    return {html:root.innerHTML,title:document.title,url:sourceUrl,scope,hits,records,images,remoteImages,omittedImages,display,palette:palette(),sourceWidth:Math.round(main.getBoundingClientRect().width||document.documentElement.clientWidth||0),capturedAt:new Date().toISOString()};
  }
  void globalThis.fthI18n?.start();
  function notify(text,error=false){
    const existing=document.querySelector("[data-fth-export-notice]");
    if(existing)existing.remove();
    const toast=document.createElement("div");
    toast.setAttribute("data-fth-export-notice","1");
    toast.setAttribute("data-fth-preview","1");
    toast.setAttribute("role","status");
    toast.textContent=text;
    globalThis.fthI18n?.apply(toast);
    Object.assign(toast.style,{position:"fixed",bottom:"18px",right:"18px",zIndex:"2147483647",background:error?"#873b28":"#162741",
      color:"white",font:"13px system-ui,sans-serif",padding:"10px 14px",borderRadius:"7px",boxShadow:"0 3px 15px #0004",maxWidth:"320px"});
    document.documentElement.append(toast);
    setTimeout(()=>toast.remove(),3500);
  }
  chrome.runtime.onMessage.addListener((message,sender,reply)=>{
    if(sender.id!==chrome.runtime.id||message.type!=="research-selection")return;
    Promise.resolve(globalThis.fthI18n?.start()).then(()=>message.source==="web-pdf"?captureWeb(message):capture(message)).then(async payload=>{
      if(message.copy){
        if(message.source==="table"&&!payload.count)throw new Error("No confirmed species are present in this selection.");
        await exporter.copyPayload(payload,message.format);
        notify("Copied "+(message.source==="table"?payload.count+" species":payload.count+" linked names")+" · "+message.format);
        reply({ok:true,count:payload.count});
      }else reply({payload});
    }).catch(error=>{if(message.copy)notify(error.message,true);reply({error:error.message});});
    return true;
  });
})();
