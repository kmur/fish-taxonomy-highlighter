(() => {
  if(globalThis.fthResearchExport?.v===2)return;
  const escapeHtml=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[c]));
  const mdText=value=>String(value??"").replace(/[\r\n]+/g," ").replace(/\\/g,"\\\\").replace(/([|\[\]_*#`<>])/g,"\\$1");
  const safeUrl=(value,base)=>{
    if(typeof value!=="string"||!value.trim())return "";
    try{
      const url=new URL(value,base);
      return ["https:","http:","mailto:"].includes(url.protocol)&&!url.username&&!url.password?url.href:"";
    }catch{return "";}
  };
  const mdUrl=value=>String(value).replace(/[()|<>\s]/g,c=>encodeURIComponent(c).replace(/\(/g,"%28").replace(/\)/g,"%29"));
  const csvValue=value=>{
    let text=String(value??"");
    if(/^\s*[=+\-@\t\r]/.test(text))text="'"+text;
    return '"'+text.replaceAll('"','""')+'"';
  };
  const normalize=value=>({
    names:value?.names==="accepted"?"accepted":"original",
    references:value?.references===true,deduplicate:value?.deduplicate!==false,
    classification:value?.classification!==false,environment:value?.environment!==false,
    conservation:value?.conservation!==false
  });
  const cleanText=value=>String(value??"").replace(/\s+/g," ").trim();
  function table(hits,records,rawOptions){
    const options=normalize(rawOptions),entries=[],byId=new Map();
    for(const hit of hits||[]){
      if(hit.uncertain||hit.ids?.length!==1)continue;
      const record=records?.[hit.ids[0]];
      if(!record||record.rank!=="species")continue;
      let entry=options.deduplicate?byId.get(record.id??hit.ids[0]):null;
      if(!entry){
        entry={record,names:new Set(),notes:new Set(),pages:new Set(),hits:[],count:0};
        entries.push(entry);
        if(options.deduplicate)byId.set(record.id??hit.ids[0],entry);
      }
      entry.names.add(cleanText(hit.written)||record.name);
      if(hit.spelling_variant)entry.notes.add("Spelling variant of "+hit.spelling_variant);
      if(hit.historical_combination)entry.notes.add("Also known as "+hit.historical_combination);
      if(hit.also_synonym_of?.length)entry.notes.add("Also listed as a synonym of "+hit.also_synonym_of.join(", "));
      if(hit.across_break)entry.notes.add("Name split across a page or column break");
      if(hit.rejoined_line_break)entry.notes.add("Line-break rejoined");
      if(hit.context_genus)entry.notes.add("Genus context: "+hit.context_genus);
      if(hit.page)entry.pages.add(hit.page);
      entry.hits.push(hit);entry.count++;
    }
    if(options.deduplicate)entries.sort((a,b)=>(a.record.accepted_name||a.record.name).localeCompare(b.record.accepted_name||b.record.name));
    const anyPages=entries.some(e=>e.pages.size),anyNotes=entries.some(e=>e.notes.size);
    const headers=[options.names==="original"?"Name as written":"Accepted species"];
    if(options.names==="original")headers.push("Accepted species");
    if(options.classification)headers.push("Order","Family","Genus");
    if(options.environment)headers.push("Environment");
    if(options.conservation)headers.push("IUCN category");
    if(options.deduplicate)headers.push("Mentions");
    if(anyPages)headers.push("Pages");
    if(anyNotes)headers.push("Matching notes");
    headers.push("Catalogue of Life");
    if(options.references)headers.push("Other references");
    const rows=entries.map(e=>{
      const record=e.record,name=record.accepted_name||record.name;
      const {links:refs,primary}=globalThis.fthReferencePresentation(record,"preferred",e.hits);
      const col=refs.find(l=>l.sourceKey==="col");
      const cell=(text,url="",italic=false)=>({text:String(text??""),url:safeUrl(url),italic});
      const cells=[cell(options.names==="original"?[...e.names].join(" / "):name,primary?.url,true)];
      if(options.names==="original")cells.push(cell(name,"",true));
      if(options.classification)for(const rank of ["order","family","genus"]){
        cells.push(cell(record.lineage?.find(n=>n.rank===rank)?.name,"",rank==="genus"));
      }
      if(options.environment)cells.push(cell(record.environment_text));
      if(options.conservation)cells.push(cell(record.iucn_category));
      if(options.deduplicate)cells.push(cell(e.count));
      if(anyPages)cells.push(cell([...e.pages].sort((a,b)=>a-b).join(", ")));
      if(anyNotes)cells.push(cell([...e.notes].join("; ")));
      cells.push(col?cell("CoL",col.url):cell(""));
      if(options.references)cells.push({links:refs.filter(l=>l.sourceKey!=="col").map(l=>cell(l.label,l.url))});
      return cells;
    });
    const plainCell=cell=>cell.links?cell.links.map(x=>x.text+": "+x.url).join("; "):cell.url&&cell.text==="CoL"?cell.url:cell.text;
    const csvCell=cell=>cell.links?cell.links.map(x=>x.text+": "+x.url).join("; "):cell.url&&cell.text==="CoL"?cell.url:cell.text;
    const htmlCell=cell=>{
      if(cell.links)return cell.links.map(htmlCell).join(" · ");
      let text=escapeHtml(cell.text);
      if(cell.italic)text="<em>"+text+"</em>";
      if(cell.url)text='<a href="'+escapeHtml(cell.url)+'">'+text+"</a>";
      return text;
    };
    const markdownCell=cell=>{
      if(cell.links)return cell.links.map(markdownCell).join(" · ");
      let text=mdText(cell.text);
      if(cell.italic)text="*"+text+"*";
      if(cell.url)text="["+text+"]("+mdUrl(cell.url)+")";
      return text;
    };
    const tr=globalThis.fthI18n?.snapshot?.().localize??(v=>v);
    const localizedHeaders=headers.map(tr);
    const visualRows=rows.map(row=>row.map((cell,i)=>["Environment","Matching notes"].includes(headers[i])&&!cell.links?{...cell,text:tr(cell.text)}:cell));
    const source="Taxonomy: Catalogue of Life, 2026-10-16 XR (CC BY 4.0), https://doi.org/10.48580/dgzlf";
    const packSources=new Map();
    for(const {record,hits} of entries)for(const link of globalThis.fthReferencePresentation(record,"preferred",hits).links){
      if(link.isPack&&(options.references||link.primary))packSources.set(link.providerKey,link.ref.title+" · "+link.ref.version+" · "+link.ref.license+" · "+link.ref.attribution);
    }
    const sourceNote=source+"; adapted local index"+
      (options.references&&entries.some(e=>globalThis.fthBuildTaxonExternalLinks(e.record).some(l=>l.sourceKey==="fishbase"))?"; FishBase, 2026-11-01 (CC BY 4.0), https://doi.org/10.48580/d37v":"")+
      ((options.conservation&&entries.some(e=>e.record.iucn_category)||options.references&&entries.some(e=>e.record.iucn_taxon_id))?"; IUCN Red List 2026-1 via GBIF (CC BY 4.0), https://doi.org/10.15468/0qnb58":"")+
      (options.references&&entries.some(e=>e.record.inat_taxon_id)?"; iNaturalist taxonomy snapshot 2026-11-01 (taxon IDs), https://www.inaturalist.org/pages/developers":"")+([...packSources.values()].map(v=>"; "+v).join(""));
    return {
      count:entries.length,
      plain:[localizedHeaders.join("\t"),...visualRows.map(row=>row.map(plainCell).join("\t")), "",sourceNote].join("\n"),
      html:"<table><thead><tr>"+localizedHeaders.map(h=>"<th>"+escapeHtml(h)+"</th>").join("")+"</tr></thead><tbody>"+
        visualRows.map(row=>"<tr>"+row.map(c=>"<td>"+htmlCell(c)+"</td>").join("")+"</tr>").join("")+"</tbody></table><p>"+escapeHtml(sourceNote)+"</p>",
      markdown:["| "+localizedHeaders.map(mdText).join(" | ")+" |","| "+headers.map(()=> "---").join(" | ")+" |",
        ...visualRows.map(row=>"| "+row.map(markdownCell).join(" | ")+" |"),"",sourceNote].join("\n"),
      csv:[[...headers,"Taxonomy source"].map(csvValue).join(","),...rows.map(row=>[...row.map(c=>csvValue(csvCell(c))),csvValue(sourceNote)].join(","))].join("\r\n")+"\r\n"
    };
  }

  // Never copy an arbitrary page's HTML directly. Keep only semantic
  // formatting and safe hyperlinks; discard all attributes except the
  // minimum needed for links and table geometry.
  const allowed=new Set("P DIV SPAN B STRONG I EM U S STRIKE SUB SUP BR HR BLOCKQUOTE H1 H2 H3 H4 H5 H6 ARTICLE SECTION MAIN FIGURE FIGCAPTION UL OL LI DL DT DD TABLE THEAD TBODY TFOOT TR TH TD A CODE PRE".split(" "));
  const dropped=new Set("SCRIPT STYLE NOSCRIPT TEMPLATE IFRAME OBJECT EMBED SVG MATH INPUT TEXTAREA BUTTON SELECT FORM CANVAS VIDEO AUDIO LINK META".split(" "));
  const owned=node=>node.nodeType===1&&(node.hasAttribute("data-fth-managed-badge")||node.hasAttribute("data-fth-badge")||
    node.hasAttribute("data-fth-preview")||node.hasAttribute("data-fth-export-notice")||node.classList?.contains("fth-badge"));
  // The full-color document is a static snapshot. Only presentation
  // properties are retained: no source stylesheets, URLs, positioning,
  // animation, generated content, or active CSS.
  const capturedProperties=new Set("color background-color border-color border-style border-width border-radius border-top-color border-right-color border-bottom-color border-left-color border-top-style border-right-style border-bottom-style border-left-style border-top-width border-right-width border-bottom-width border-left-width padding-top padding-right padding-bottom padding-left margin-top margin-bottom font-family font-size font-weight font-style text-align text-decoration-line line-height display flex-direction flex-wrap align-items justify-content gap row-gap column-gap grid-template-columns flex-basis flex-grow flex-shrink width max-width min-width height vertical-align white-space".split(" "));
  function applyCaptureStyle(node,styles){
    if(!styles)return;
    for(const property of capturedProperties){
      const value=typeof styles.getPropertyValue==="function"?styles.getPropertyValue(property):styles[property];
      if(typeof value!=="string"||!value||value.length>170||!/^[a-z0-9_ #.,%()/+-]+$/i.test(value)||/url\s*\(|expression\s*\(|var\s*\(|attr\s*\(|image\s*\(|javascript/i.test(value))continue;
      try{node.style.setProperty(property,value);}catch{}
    }
  }
  function sanitize(source,targetDoc,base,options={}){
    const result=targetDoc.createDocumentFragment();
    function copy(node,parent){
      if(options.skip?.(node))return;
      if(node.nodeType===3){parent.append(targetDoc.createTextNode(node.nodeValue||""));return;}
      if(node.nodeType!==1&&node.nodeType!==11)return;
      if(node.nodeType===1&&options.captureStyle&&node.tagName==="BUTTON"&&!owned(node)&&!node.closest("form")){const label=targetDoc.createElement("span");label.textContent=node.textContent.trim();applyCaptureStyle(label,options.captureStyle(node));parent.append(label);return;}
      if(node.nodeType===1&&(owned(node)||dropped.has(node.tagName)||node.hasAttribute("hidden")||node.getAttribute("aria-hidden")==="true"))return;
      if(node.nodeType===1&&node.tagName==="IMG"){
        const alt=node.getAttribute("alt")||"";
        const src=options.imageEncoder?.(node);
        const embedded=typeof src==="string"&&/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i.test(src);
        // Remote images: https only, no credentials, never a script-capable scheme.
        const linked=!embedded&&options.remoteImages&&typeof src==="string"&&src.length<=2048&&/^https:\/\/[^\s"'<>\\]+$/i.test(src)&&!/^https:\/\/[^/]*@/i.test(src);
        if(embedded||linked){
          const img=targetDoc.createElement("img");img.setAttribute("src",src);img.setAttribute("alt",alt);
          if(linked){img.setAttribute("referrerpolicy","no-referrer");img.setAttribute("loading","eager");img.setAttribute("decoding","async");}
          if(options.captureStyle)applyCaptureStyle(img,options.captureStyle(node));parent.append(img);
        }else if(alt)parent.append(targetDoc.createTextNode(alt));return;
      }
      let destination=parent;
      if(node.nodeType===1&&allowed.has(node.tagName)){
        const tag=node.tagName.toLowerCase()==="strike"?"s":node.tagName.toLowerCase();
        if(tag==="a"){
          const href=safeUrl(node.getAttribute("href"),base);
          if(href){destination=targetDoc.createElement("a");destination.setAttribute("href",href);if(options.captureStyle)applyCaptureStyle(destination,options.captureStyle(node));parent.append(destination);}
        }else{
          destination=targetDoc.createElement(tag);parent.append(destination);
          if(["td","th"].includes(tag))for(const attr of ["colspan","rowspan"]){
            const val=node.getAttribute(attr);if(/^[1-9][0-9]?$/.test(val||""))destination.setAttribute(attr,val);
          }
          if(options.captureStyle)applyCaptureStyle(destination,options.captureStyle(node));
          // Convert useful inline typography into semantic tags rather
          // than shipping any of the page's CSS/style attributes.
          const style=node.style;
          if(style&&["span","div","p"].includes(tag)){
            if(style.fontStyle==="italic"||style.fontStyle==="oblique"){const em=targetDoc.createElement("em");destination.append(em);destination=em;}
            if(style.fontWeight==="bold"||Number(style.fontWeight)>=600){const strong=targetDoc.createElement("strong");destination.append(strong);destination=strong;}
            if(style.textDecorationLine?.includes("underline")||style.textDecoration?.includes("underline")){const u=targetDoc.createElement("u");destination.append(u);destination=u;}
          }
        }
      }
      for(const child of node.childNodes||[])copy(child,destination);
    }
    copy(source,result);return result;
  }

  function domMarkdown(root){
    const inline=node=>{
      if(node.nodeType===3)return mdText(node.nodeValue);
      const content=[...node.childNodes].map(inline).join("");
      switch(node.tagName){
        case "A":return node.getAttribute("href")?"["+content+"]("+mdUrl(node.getAttribute("href"))+")":content;
        case "B":case "STRONG":return "**"+content+"**";
        case "I":case "EM":return "*"+content+"*";
        case "S":return "~~"+content+"~~";
        case "CODE":return "`"+content.replace(/`/g,"")+"`";
        case "BR":return " ";
        default:return content;
      }
    };
    function markdownTable(node){
      const tableRows=[...node.querySelectorAll("tr")].filter(row=>row.closest("table")===node);
      const grid=[],pending=[];
      for(const tr of tableRows){
        const row=[];let col=0;
        function consume(){while(pending[col]>0){row[col]="";pending[col]--;col++;}}
        for(const cell of tr.children){
          if(!["TH","TD"].includes(cell.tagName))continue;
          consume();
          const cs=Math.min(99,Number(cell.getAttribute("colspan"))||1),rs=Math.min(99,Number(cell.getAttribute("rowspan"))||1);
          row[col]=cleanText(inline(cell));
          for(let j=0;j<cs;j++){if(j)row[col+j]="";if(rs>1)pending[col+j]=rs-1;}
          col+=cs;
        }
        consume();grid.push(row);
      }
      if(!grid.length)return "";
      const width=Math.max(...grid.map(r=>r.length));
      const line=row=>"| "+Array.from({length:width},(_,i)=>row[i]||"").join(" | ")+" |";
      return [line(grid[0]),line(Array(width).fill("---")),...grid.slice(1).map(line)].join("\n");
    }
    function block(node,depth=0){
      if(node.nodeType===3)return mdText(node.nodeValue);
      const tag=node.tagName||"";
      if(tag==="TABLE")return "\n\n"+markdownTable(node)+"\n\n";
      if(/^H[1-6]$/.test(tag))return "\n\n"+"#".repeat(Number(tag[1]))+" "+inline(node)+"\n\n";
      if(tag==="UL"||tag==="OL")return "\n"+[...node.children].filter(n=>n.tagName==="LI").map((li,i)=>"  ".repeat(depth)+(tag==="OL"?i+1+". ":"- ")+[...li.childNodes].map(n=>block(n,depth+1)).join("").trim()).join("\n")+"\n";
      if(tag==="BR")return "  \n";
      if(tag==="HR")return "\n\n---\n\n";
      if(tag==="PRE")return "\n\n```\n"+node.textContent.replace(/```/g,"\u0060 \u0060 \u0060")+"\n```\n\n";
      if(["P","DIV","BLOCKQUOTE","LI","DL","DT","DD"].includes(tag))return "\n\n"+[...node.childNodes].map(n=>block(n,depth)).join("").trim()+"\n\n";
      return inline(node);
    }
    return [...root.childNodes].map(n=>block(n)).join("").replace(/\n{3,}/g,"\n\n").trim();
  }

  function domPlain(root){
    const parts=[];
    function walk(node){
      if(node.nodeType===3){parts.push(node.nodeValue);return;}
      const tag=node.tagName||"";
      if(tag==="BR"){parts.push("\n");return;}
      if(["P","DIV","LI","BLOCKQUOTE","TR","H1","H2","H3","H4","H5","H6","PRE"].includes(tag))parts.push("\n");
      for(const child of node.childNodes||[])walk(child);
      if(["TD","TH"].includes(tag))parts.push("\t");
      if(["P","DIV","LI","BLOCKQUOTE","TR","H1","H2","H3","H4","H5","H6","PRE"].includes(tag))parts.push("\n");
    }
    walk(root);return parts.join("").replace(/\n{3,}/g,"\n\n").trim();
  }
  function formatValue(payload,format){return format==="markdown"?payload.markdown:format==="csv"?payload.csv:format==="html"?payload.html:payload.plain;}
  async function copyPayload(payload,format){
    if(!payload)throw new Error("Nothing to copy.");
    try{
      if(format==="rich"&&globalThis.ClipboardItem&&navigator.clipboard?.write){
        await navigator.clipboard.write([new ClipboardItem({"text/html":new Blob([payload.html],{type:"text/html"}),"text/plain":new Blob([payload.plain],{type:"text/plain"})})]);
        return;
      }
      if(format!=="rich"&&navigator.clipboard?.writeText){await navigator.clipboard.writeText(formatValue(payload,format));return;}
    }catch{/* Fall back to the explicit copy event on older/insecure pages. */}
    if(typeof document.execCommand!=="function")throw new Error("Clipboard unavailable; use a downloadable export.");
    const listener=event=>{
      if(!event.clipboardData)return;
      event.preventDefault();
      event.clipboardData.setData("text/plain",format==="rich"?payload.plain:formatValue(payload,format));
      if(format==="rich")event.clipboardData.setData("text/html",payload.html);
    };
    document.addEventListener("copy",listener,{once:true});
    try{if(!document.execCommand("copy"))throw new Error("Clipboard write was not granted.");}
    finally{document.removeEventListener("copy",listener);}
  }
  globalThis.fthResearchExport={v:2,normalize,escapeHtml,mdText,safeUrl,table,sanitize,domMarkdown,domPlain,formatValue,copyPayload};
})();
