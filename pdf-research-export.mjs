import {referencePresentation,buildTaxonExternalLinks} from "./taxon-external-links.mjs";
import {pdfRectFromViewport} from "./pdf-text.mjs";
import {isVisibleHit,isEmphasized,CITATION} from "./taxonomy.mjs";
import {matchExplanation} from "./document-export.mjs";

const marker="FTHResearchPanel";
const safeHttp=url=>{try{return ["https:","http:"].includes(new URL(url).protocol);}catch{return false;}};
function linkKey(rect,url){return rect.map(v=>Math.round(v*100)).join(",")+"|"+url;}
function existingLinks(page,P){
  const keys=new Set(),annots=page.node.Annots?.();
  if(!annots)return keys;
  for(let i=0;i<annots.size();i++)try{
    const dict=annots.lookup(i,P.PDFDict),action=dict.lookup(P.PDFName.of("A"),P.PDFDict);
    const uri=action.lookup(P.PDFName.of("URI")).decodeText();
    const rect=dict.lookup(P.PDFName.of("Rect"),P.PDFArray).asArray().map(v=>v.asNumber());
    if(rect.length===4)keys.add(linkKey(rect,uri));
  }catch{/* Non-URI, unrelated or malformed annotation: preserve it. */}
  return keys;
}
function addLink(output,page,P,rect,url,seen,highlight=false,special=false,aka=false){
  if(!rect||!safeHttp(url))return false;
  const key=linkKey(rect,url);
  if(seen.has(key))return false;
  seen.add(key);
  if(highlight){
    const [x1,y1,x2,y2]=rect;
    page.drawRectangle({x:x1,y:y1,width:x2-x1,height:y2-y1,color:special?P.rgb(.98,.68,.16):aka?P.rgb(.094,.463,.278):P.rgb(.25,.53,.83),opacity:.21,borderWidth:0});
  }
  const dictionary=output.context.obj({Type:"Annot",Subtype:"Link",Rect:rect,Border:[0,0,0],F:4,
    NM:P.PDFString.of("Fish Taxonomy Highlighter"),A:{Type:"Action",S:"URI",URI:P.PDFString.of(url)}});
  page.node.addAnnot(output.context.register(dictionary));return true;
}
function gotoLink(output,page,rect,target){
  const link=output.context.obj({Type:"Annot",Subtype:"Link",Rect:rect,Border:[0,0,0],F:4,Dest:[target.ref,"Fit"]});
  page.node.addAnnot(output.context.register(link));
}
function mappedRect(viewport,x,y,w,h){
  const pts=[[x,y],[x+w,y],[x,y+h],[x+w,y+h]].map(p=>viewport.convertToPdfPoint(...p));
  const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]);return [Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
}
function drawRect(page,P,rect,color){
  page.drawRectangle({x:rect[0],y:rect[1],width:rect[2]-rect[0],height:rect[3]-rect[1],color,borderWidth:0});
}
function expandPage(page,viewport,width){
  const rect=mappedRect(viewport,-width,0,viewport.width+width,viewport.height);
  const media=page.getMediaBox(),left=Math.min(rect[0],media.x),bottom=Math.min(rect[1],media.y);
  const right=Math.max(rect[2],media.x+media.width),top=Math.max(rect[3],media.y+media.height);
  page.setMediaBox(left,bottom,right-left,top-bottom);
  page.setCropBox(rect[0],rect[1],rect[2]-rect[0],rect[3]-rect[1]);
}
// Some PDF readers render negative MediaBox origins incorrectly. Shift
// the completed panel and native content together, including annotations.
function normalizePanelOrigin(page,P){
  const media=page.getMediaBox(),dx=Math.max(0,-media.x),dy=Math.max(0,-media.y);
  if(!dx&&!dy)return;
  const boxNames=["MediaBox","CropBox","BleedBox","TrimBox","ArtBox"];
  const boxes=boxNames.map(name=>[name,page["get"+name]()]);
  page.translateContent(dx,dy);
  for(const [name,b] of boxes)page["set"+name](b.x+dx,b.y+dy,b.width,b.height);
  const translatePairs=arr=>{
    if(!(arr instanceof P.PDFArray))return;
    for(let i=0;i<arr.size();i++){
      const value=arr.lookup(i);
      if(value instanceof P.PDFNumber)arr.set(i,P.PDFNumber.of(value.asNumber()+(i%2?dy:dx)));
      else if(value instanceof P.PDFArray)translatePairs(value);
    }
  };
  const annots=page.node.Annots?.();
  for(let i=0;i<(annots?.size()||0);i++)try{
    const a=annots.lookup(i,P.PDFDict);
    for(const name of ["Rect","QuadPoints","Vertices","InkList","L","CL"])translatePairs(a.lookup(P.PDFName.of(name)));
  }catch{/* Retain unrelated or malformed existing annotations. */}
}
function simpleViewport(w,h){return {width:w,height:h,convertToPdfPoint:(x,y)=>[x,h-y]};}
function encodable(value,font){
  let out="";
  for(const char of String(value??"").replace(/\s+/g," ").trim()){
    try{font.encodeText(char);out+=char;}
    catch{const folded=char.normalize("NFKD").replace(/\p{M}/gu,"");try{font.encodeText(folded);out+=folded;}catch{out+="?";}}
  }
  return out;
}
function wrap(value,font,size,maxWidth){
  const text=encodable(value,font);const result=[];let line="";
  for(const word of text.split(" ")){
    const next=line?line+" "+word:word;
    if(font.widthOfTextAtSize(next,size)<=maxWidth){line=next;continue;}
    if(line)result.push(line);
    line="";
    for(const char of word){
      if(line&&font.widthOfTextAtSize(line+char,size)>maxWidth){result.push(line);line="";}
      line+=char;
    }
  }
  if(line)result.push(line);return result;
}
function groupsFor(hits,records,opts){
  const map=new Map();
  for(const hit of hits){
    if(hit.uncertain&&!opts.review)continue;
    const record=hit.uncertain?null:records[hit.ids[0]];
    if(!hit.uncertain&&!record)continue;
    if(opts.speciesOnly&&(record?.rank!=="species"&&!(hit.uncertain&&hit.ids.some(id=>records[id]?.rank==="species"))))continue;
    const key=hit.uncertain?"review:"+hit.written+"|"+hit.ids.join(","):hit.ids[0];
    if(!map.has(key))map.set(key,{record,hits:[]});map.get(key).hits.push(hit);
  }
  return [...map.values()].sort((a,b)=>(a.record?.rank==="species"?0:a.record?1:2)-(b.record?.rank==="species"?0:b.record?1:2));
}
// Browser fonts keep Unicode glyphs intact without bundling large CJK
// font files. These reference-margin lines are rasterized (native source
// pages and URI annotations remain untouched). Reuse repeated text images.
function unicodePanelFont(output,bold=false){
  const measure=document.createElement("canvas").getContext("2d");
  if(!measure)throw Error("Canvas is unavailable");
  const css=size=>(bold?"600 ":"400 ")+size+"px system-ui, sans-serif";
  const cache=new Map();
  return {unicode:true,encodeText:()=>true,
    widthOfTextAtSize(text,size){measure.font=css(size);return measure.measureText(String(text)).width;},
    async image(text,size,color){
      const rgb=[color.red,color.green,color.blue].map(x=>Math.round(x*255)).join(",");
      const key=JSON.stringify([text,size,rgb]);
      if(cache.has(key))return cache.get(key);
      // 3x rasterization keeps small reference text sharp. The logical
      // baseline and dimensions are in the same units as wrap().
      const scale=3,canvas=document.createElement("canvas");
      measure.font=css(size);const width=Math.ceil(measure.measureText(text).width+2),height=Math.ceil(size*1.45),baseline=size*1.05;
      canvas.width=Math.max(1,width*scale);canvas.height=Math.max(1,height*scale);
      const ctx=canvas.getContext("2d");if(!ctx)throw Error("Canvas is unavailable");
      ctx.scale(scale,scale);ctx.font=css(size);ctx.fillStyle="rgb("+rgb+")";ctx.textBaseline="alphabetic";ctx.fillText(text,0,baseline);
      const image=await output.embedPng(canvas.toDataURL("image/png"));canvas.width=canvas.height=1;
      const result={image,width,height,descent:height-baseline};
      // Bound cache bookkeeping; the PDF retains only referenced images.
      if(cache.size>=2500)cache.delete(cache.keys().next().value);
      cache.set(key,result);return result;
    }};
}
function contentLines(groups,records,opts,fonts,width){
  const lines=[],tr=opts.localize||((v)=>v);
  function add(text,{heading=false,link=null,gap=0}={}){
    const font=heading?fonts.bold:fonts.normal,size=heading?10.5:9;
    for(const line of wrap(text,font,size,width-24)){
      lines.push({text:line,font,size,link,advance:size+3});
    }
    if(gap)lines.push({advance:gap});
  }
  function addReferences(links){
    const size=9,font=fonts.normal;let items=[],used=0;
    for(const link of links){
      if(!opts.providers.includes(link.sourceKey)&&!(link.isPack&&opts.providers.includes("packs")))continue;
      const text=encodable(link.label+" >",font),w=font.widthOfTextAtSize(text,size);
      if(items.length&&used+w>width-24){lines.push({items,advance:size+4,font,size});items=[];used=0;}
      items.push({text,link:link.url,x:used,width:w,aka:link.isAKA});used+=w+10;
    }
    if(items.length)lines.push({items,advance:size+4,font,size});
  }
  let reviewHeading=false,refNo=0;
  for(const group of groups){
    const lineStart=lines.length;refNo++;
    const r=group.record,first=group.hits[0];
    if(!r&&!reviewHeading){add(tr("Needs review"),{heading:true,gap:3});reviewHeading=true;}
    const count=group.hits.length;
    add(r?r.name+" ("+count+")":tr("REVIEW: "+first.written+" ("+count+")"),{heading:true});
    if(r){
      add([tr(r.rank),r.lineage?.find(n=>n.rank==="family")?.name].filter(Boolean).join(" | "));
      if(opts.names){
        const names=[...new Set(group.hits.map(h=>h.source_written||h.written))];
        if(names.length!==1||names[0]!==r.name)add(tr("As written: "+names.join(" / ")));
      }
      if(opts.explanations)for(const text of [...new Set(group.hits.map(h=>matchExplanation(h,r)))])add(tr(text));
      if(opts.traits&&[r.environment_text,r.iucn_category].some(Boolean))add([tr(r.environment_text),r.iucn_category?"IUCN: "+r.iucn_category:""].filter(Boolean).join(" | "));
      const presentation=referencePresentation(r,opts.primaryProvider,group.hits);
      for(const link of presentation.links.filter(l=>l.isPack&&opts.providers.includes("packs"))){
        add(link.label+" · "+link.ref.name+" · "+link.ref.version);
      }
      addReferences(presentation.links);
    }else{
      add(tr("Possible: "+first.ids.map(id=>records[id]?.name).filter(Boolean).join(" / ")));
      if(first.ambiguous_code&&opts.providers.includes("packs"))for(const id of first.ids){
        const candidate=records[id];
        if(!candidate)continue;
        add(candidate.name);
        addReferences(referencePresentation(candidate,"col",[first]).links.filter(l=>l.isPack));
      }
      if(opts.explanations)add(tr(matchExplanation(first,null)));
    }
    lines.push({advance:9});
    for(let i=lineStart;i<lines.length;i++)lines[i].refNo=refNo;
  }
  if(!groups.length)add(tr("No matching references on this page."));
  return lines;
}
async function drawTextAt(page,P,viewport,x,y,text,font,size,color){
  const p=viewport.convertToPdfPoint(x,y),r=viewport.convertToPdfPoint(x+1,y);
  const unit=Math.hypot(r[0]-p[0],r[1]-p[1])||1,angle=Math.atan2(r[1]-p[1],r[0]-p[0])*180/Math.PI;
  if(font.unicode){
    const image=await font.image(String(text),size,color),bottom=viewport.convertToPdfPoint(x,y+image.descent);
    page.drawImage(image.image,{x:bottom[0],y:bottom[1],width:image.width*unit,height:image.height*unit,rotate:P.degrees(angle)});
  }else page.drawText(encodable(text,font),{x:p[0],y:p[1],font,size:size*unit,rotate:P.degrees(angle),color});
}
const PANEL_START=84;
const PANEL_FOOTER=38;
// Fit whole reference entries when possible. An exceptionally long entry
// can continue across sheets; count its reference number only once in totals.
function splitPanelLines(lines,height) {
  const capacity=Math.max(0,height-PANEL_FOOTER-PANEL_START);
  let used=0,i=0;
  while(i<lines.length){
    const ref=lines[i].refNo;
    let end=i+1;
    while(end<lines.length&&lines[end].refNo===ref)end++;
    const block=lines.slice(i,end),size=block.reduce((n,l)=>n+l.advance,0);
    if(used+size<=capacity){used+=size;i=end;continue;}
    if(used>0||size<=capacity)break;
    // Only split when a single group is larger than the entire panel.
    while(i<end&&used+lines[i].advance<=capacity){used+=lines[i++].advance;}
    break;
  }
  return [lines.slice(0,i),lines.slice(i)];
}
const referenceNumbers=lines=>[...new Set(lines.map(l=>l.refNo).filter(Boolean))];
function panelPlan(lines,height){
  const [primary,remaining]=splitPanelLines(lines,height),sheets=[];
  let rest=remaining;
  while(rest.length){
    const [sheet,next]=splitPanelLines(rest,792);
    if(next.length===rest.length)throw new Error("Could not paginate references");
    sheets.push(sheet);rest=next;
  }
  return {primary,sheets};
}
function sidebarMetrics(groups){
  const confirmed=groups.filter(g=>g.record),review=groups.filter(g=>!g.record);
  return {confirmed:confirmed.length,mentions:confirmed.reduce((n,g)=>n+g.hits.length,0),
    review:review.length,reviewMentions:review.reduce((n,g)=>n+g.hits.length,0),total:groups.length};
}
async function writePanel(output,page,P,viewport,left,width,lines,fonts,sourceNumber,seen,meta,sheetNumber=0,sheetCount=0,overflow=0,tr=v=>v){
  const height=viewport.height;
  drawRect(page,P,mappedRect(viewport,left,0,width,height),P.rgb(.965,.977,.99));
  const dark=P.rgb(.10,.18,.29),blue=P.rgb(.12,.32,.64);
  const label=async(y,text,font,size,color)=>{const value=tr(text),w=font.widthOfTextAtSize(encodable(value,font),size);await drawTextAt(page,P,viewport,left+12,y,value,font,Math.min(size,size*(width-24)/Math.max(1,w)),color);};
  await label(18,sheetNumber?"Taxonomy references - continued":"Taxonomy references",fonts.bold,11,dark);
  await label(32,"Source PDF page "+sourceNumber,fonts.normal,9,dark);
  const refs=referenceNumbers(lines);
  const range=refs.length?"References "+refs[0]+"-"+refs.at(-1)+" of "+meta.total:"References 0 of "+meta.total;
  await label(45,meta.confirmed+" distinct taxa | "+meta.mentions+" mentions",fonts.bold,9,dark);
  await label(57,meta.review+" review entries | "+meta.reviewMentions+" review mentions",fonts.normal,9,dark);
  await label(69,range+(sheetNumber?" | Sheet "+sheetNumber+" of "+sheetCount:""),fonts.normal,9,dark);
  if(!sheetNumber&&overflow)await label(81,overflow+" references on continuation sheets",fonts.normal,8,blue);
  let y=PANEL_START;
  for(const line of lines){
    y+=line.advance;
    if(line.items){
      for(const item of line.items){
        const x=left+12+item.x;
        await drawTextAt(page,P,viewport,x,y,item.text,line.font,line.size,item.aka?P.rgb(.09,.39,.22):blue);
        addLink(output,page,P,mappedRect(viewport,x,y-line.size-1,item.width+2,line.size+3),item.link,seen);
      }
      continue;
    }
    if(!line.text)continue;
    await drawTextAt(page,P,viewport,left+12,y,line.text,line.font,line.size,line.link?blue:dark);
    if(line.link)addLink(output,page,P,mappedRect(viewport,left+12,y-line.size-1,line.font.widthOfTextAtSize(line.text,line.size)+2,line.size+3),line.link,seen);
  }
  const cite="CoL 2026-10-16 XR | CC BY 4.0";
  await drawTextAt(page,P,viewport,left+12,height-11,cite,fonts.normal,8,blue);
  addLink(output,page,P,mappedRect(viewport,left+12,height-20,fonts.normal.widthOfTextAtSize(cite,8)+2,11),"https://doi.org/10.48580/dgzlf",seen);
  return refs;
}
export async function buildResearchPdf(P,bytes,entries,records,options={},onProgress=()=>{},isCancelled=()=>false){
  const opts={highlights:true,sidebar:false,names:true,explanations:true,traits:true,review:false,speciesOnly:false,
    primaryProvider:"preferred",providers:["col","gbif","fishbase","inat","iucn","packs"],filter:null,start:1,end:entries.length,...options};
  const translator=globalThis.fthI18n?.snapshot?.();
  opts.localize=translator?.localize||((v)=>v);
  const sourceDoc=await P.PDFDocument.load(bytes);
  const totalSourcePages=sourceDoc.getPageCount();
  const isSubset=opts.start>1||opts.end<totalSourcePages;
  let output,pageFor;
  if(isSubset){
    output=await P.PDFDocument.create();
    const indices=[];
    for(let n=opts.start;n<=opts.end;n++)if(n>=1&&n<=totalSourcePages)indices.push(n-1);
    const copied=indices.length?await output.copyPages(sourceDoc,indices):[];
    for(const pg of copied)output.addPage(pg);
    const title=sourceDoc.getTitle();if(title)output.setTitle(title);
    const author=sourceDoc.getAuthor();if(author)output.setAuthor(author);
    const creator=sourceDoc.getCreator();if(creator)output.setCreator(creator);
    pageFor=n=>copied[n-opts.start];
  }else{
    output=sourceDoc;
    const original=output.getPages().slice();
    pageFor=n=>original[n-1];
  }
  const raster=opts.sidebar&&["zh_CN","zh_TW","ru"].includes(translator?.locale)&&typeof document!=="undefined";
  const fonts=opts.sidebar?(raster?{normal:unicodePanelFont(output),bold:unicodePanelFont(output,true)}:{normal:await output.embedFont(P.StandardFonts.Helvetica),bold:await output.embedFont(P.StandardFonts.HelveticaBold)}):null;
  const tr=opts.localize;
  const width=255,continuations=[],expanded=[];
  let added=0,skipped=0,panels=0;
  for(const entry of entries){
    if(isCancelled())throw new Error("Export cancelled");
    if(entry.number<opts.start||entry.number>opts.end)continue;
    const page=pageFor(entry.number);if(!page)continue;
    const seen=existingLinks(page,P);
    const alreadyPanel=page.node.has(P.PDFName.of(marker));
    const matches=entry.matches.filter(({hit})=>isVisibleHit(hit,opts.filter,records));
    if(opts.highlights&&!alreadyPanel)for(const {hit,rects} of matches){
      if(hit.uncertain)continue;const r=records[hit.ids[0]];
      const primary=referencePresentation(r,opts.primaryProvider,[hit]).primary;
      const url=primary?.url||r?.col;
      if(!url||opts.speciesOnly&&r.rank!=="species")continue;
      for(const rect of rects){const b=pdfRectFromViewport(entry.viewport,rect);if(!b)continue;
        if(addLink(output,page,P,b,url,seen,true,isEmphasized(hit,opts.filter,null,records),Boolean(primary?.isAKA)))added++;else skipped++;
      }
    }
    if(opts.highlights&&!alreadyPanel&&entry.indexLinks?.length){
      for(const link of entry.indexLinks){
        const target=pageFor(link.targetPage);
        if(!target)continue;
        for(const rect of link.rects||[]){
          const b=pdfRectFromViewport(entry.viewport,rect);if(!b)continue;
          const key=linkKey(b,"goto:"+link.targetPage);
          if(seen.has(key)){skipped++;continue;}
          seen.add(key);
          gotoLink(output,page,b,target);
          added++;
        }
      }
    }
    if(opts.sidebar&&!alreadyPanel){
      const groups=groupsFor(matches.map(m=>m.hit),records,opts);
      const lines=contentLines(groups,records,opts,fonts,width),meta=sidebarMetrics(groups);
      const plan=panelPlan(lines,entry.viewport.height);
      expandPage(page,entry.viewport,width);expanded.push(page);
      page.node.set(P.PDFName.of(marker),P.PDFString.of("v0.11.1"));
      await writePanel(output,page,P,entry.viewport,-width,width,plan.primary,fonts,entry.number,seen,meta,0,plan.sheets.length,referenceNumbers(plan.sheets.flat()).length,tr);
      if(plan.sheets.length)continuations.push({source:page,sourceNumber:entry.number,viewport:entry.viewport,sheets:plan.sheets,meta});
      panels++;
    }
    if(entry.number%10===0){onProgress(entry.number,opts.end);await new Promise(r=>setTimeout(r,0));}
  }
  // Continuation sheets are appended so full-document numbering stays intact.
  for(const item of continuations){
    let previous=item.source,prevViewport=item.viewport,prevLeft=-width;
    for(let i=0;i<item.sheets.length;i++){
      const lines=item.sheets[i];
      if(isCancelled())throw new Error("Export cancelled");
      const sheet=output.addPage([width,792]),v=simpleViewport(width,792),seen=new Set();
      sheet.node.set(P.PDFName.of(marker),P.PDFString.of("continuation"));
      await writePanel(output,sheet,P,v,0,width,lines,fonts,item.sourceNumber,seen,item.meta,i+1,item.sheets.length,0,tr);
      const remainingRefs=referenceNumbers(item.sheets.slice(i).flat()).length;
      const label=tr("More references ("+remainingRefs+") >");
      await drawTextAt(previous,P,prevViewport,prevLeft+12,prevViewport.height-25,label,fonts.bold,9,P.rgb(.12,.32,.64));
      gotoLink(output,previous,mappedRect(prevViewport,prevLeft+12,prevViewport.height-35,fonts.bold.widthOfTextAtSize(encodable(label,fonts.bold),9)+2,13),sheet);
      const back=tr("Back to source"),backW=fonts.normal.widthOfTextAtSize(encodable(back,fonts.normal),8);
      await drawTextAt(sheet,P,v,width-12-backW,32,back,fonts.normal,8,P.rgb(.12,.32,.64));
      gotoLink(output,sheet,mappedRect(v,width-12-backW,22,backW+2,12),item.source);
      previous=sheet;prevViewport=v;prevLeft=0;
    }
  }
  for(const page of expanded)normalizePanelOrigin(page,P);
  const subject=(isSubset?sourceDoc.getSubject():output.getSubject())||"",credit="Fish Taxonomy Highlighter annotations.";
  if(!subject.includes(credit))output.setSubject([subject,credit,CITATION].filter(Boolean).join(" "));
  return {bytes:await output.save(),added,skipped,panels,outputPages:output.getPageCount()};
}

// Do not bypass protected/encrypted PDFs; explain the available alternatives.
export function pdfExportErrorMessage(error){
  const message=String(error?.message||error||"");
  if(/\bencrypt(?:ed|ion)\b|\bpassword\b/i.test(message))return "This PDF is protected. Annotated PDF export is unavailable. You can still read the PDF or export references as CSV.";
  return "Export failed: "+message;
}
