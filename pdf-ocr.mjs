import {rectangles} from "./pdf-text.mjs";
const multiply=(a,b)=>[a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],a[0]*b[4]+a[2]*b[5]+a[4],a[1]*b[4]+a[3]*b[5]+a[5]];
// Reading-ordered spans reuse the same extracted text offsets as matches,
// search and manual corrections. Geometry uses the PDF viewport transform.
export function renderOcrLayer(doc,container,ex,viewport,scale,measure,mode="scan"){
 container.replaceChildren();container.dataset.mode=mode;
 if(!ex?.text?.trim())return;
 if(mode==="text"){
  const pre=doc.createElement("pre");pre.dataset.start="0";pre.dataset.end=String(ex.text.length);pre.textContent=ex.text;container.append(pre);return;
 }
 let cursor=0;
 for(const s of ex.spans){
  if(s.end<=s.start)continue;
  if(s.start>cursor){const gap=doc.createElement("span");gap.className="ocr-gap";gap.textContent=ex.text.slice(cursor,s.start);container.append(gap);}
  const text=ex.text.slice(s.start,s.end),item=s.item,style=ex.styles?.[item.fontName]||{},matrix=multiply(viewport.transform,item.transform);
  const height=Math.hypot(matrix[2],matrix[3])||10,length=Math.hypot(matrix[0],matrix[1]);
  if(!length||!item.width){cursor=s.end;continue;}
  const font=style.fontFamily||"serif",ux=matrix[0]/length,uy=matrix[1]/length,vx=uy,vy=-ux;
  measure.font="100px "+font;const total=measure.measureText(item.str).width||1,base=s.itemStart||0;
  const width=Math.abs(item.width*viewport.scale),a=width*measure.measureText(item.str.slice(0,base)).width/total,b=width*measure.measureText(item.str.slice(0,base+text.length)).width/total;
  const x=matrix[4]+ux*a+vx*height*(style.ascent??.8),y=matrix[5]+uy*a+vy*height*(style.ascent??.8);
  measure.font=(height*scale)+"px "+font;const measured=measure.measureText(text).width||1;
  const span=doc.createElement("span");span.textContent=text;span.dataset.start=String(s.start);span.dataset.end=String(s.end);
  Object.assign(span.style,{left:x*scale+"px",top:y*scale+"px",fontSize:height*scale+"px",fontFamily:font,
    transform:"rotate("+Math.atan2(uy,ux)+"rad) scaleX("+((b-a)*scale/measured)+")"});
  container.append(span);cursor=s.end;
 }
}
function endpoint(node,offset,side){
 if(!node)return null;
 let element=node.nodeType===1?node:node.parentElement;
 let span=element?.closest("[data-start][data-end]");
 if(!span&&node.nodeType===1){
  const child=node.childNodes[Math.max(0,Math.min(node.childNodes.length-1,side==="end"?offset-1:offset))];
  span=child?.nodeType===1&&child.matches("[data-start][data-end]")?child:null;
  if(span)offset=side==="end"?span.textContent.length:0;
 }
 if(!span)return null;
 const page=span.closest(".pdf-page")?.dataset.page;
 if(!page)return null;
 const n=Number(span.dataset.start),max=Number(span.dataset.end);
 return {page:Number(page),offset:Math.min(max,Math.max(n,n+offset))};
}
export function selectedOcrRange(selection){
 if(!selection||selection.isCollapsed||selection.rangeCount!==1)return null;
 const r=selection.getRangeAt(0),a=endpoint(r.startContainer,r.startOffset,"start"),b=endpoint(r.endContainer,r.endOffset,"end");
 if(!a||!b||a.page!==b.page||b.offset<=a.offset)return null;
 return {page:a.page,start:a.offset,end:b.offset};
}
export function findOcrMatches(text,query,page,limit=20000){
 const value=String(query??"").trim();if(!value||!text)return [];
 const pattern=new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g,"\\$&"),"giu"),out=[];
 for(const m of text.matchAll(pattern)){out.push({page,start:m.index,end:m.index+m[0].length});if(out.length>=limit)break;}
 return out;
}
export function applyDocumentCorrections(matches,corrections,rectFor){
 let list=matches.slice();
 for(const hit of corrections||[]){
  list=list.filter(({hit:h})=>h.end<=hit.start||h.start>=hit.end);
  list.push({hit,rects:rectFor(hit)});
 }
 return list.sort((a,b)=>a.hit.start-b.hit.start);
}
export function ocrRects(ex,range,viewport,measure){return rectangles(ex.spans,range,viewport,ex.styles||{},multiply,measure);}
