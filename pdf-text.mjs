// PDF.js viewport coordinates incorporate CropBox origin, user units and
// page rotation. Reading axes are derived from the dominant text baseline,
// while display geometry always remains in the original display viewport.
export function multiplyTransform(a,b) {
  return [a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],
    a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],
    a[0]*b[4]+a[2]*b[5]+a[4],a[1]*b[4]+a[3]*b[5]+a[5]];
}
const median=values=>{if(!values.length)return 10;const sorted=[...values].sort((a,b)=>a-b);return sorted[Math.floor(sorted.length/2)];};
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));

function readingItems(content,viewport) {
  const items=content.items.filter(item=>typeof item.str==="string");
  const transform=viewport.transform||[1,0,0,-1,0,viewport.height||0];
  const directions=[0,0,0,0];
  const transformed=items.map((item,index)=>{
    const m=multiplyTransform(transform,item.transform);
    const angle=Math.atan2(m[1],m[0]);
    const dir=((Math.round(angle/(Math.PI/2))%4)+4)%4;
    if(item.str.trim())directions[dir]+=Math.min(200,item.str.trim().length);
    return {item,index,m,dir};
  });
  const dominant=directions.indexOf(Math.max(...directions));
  const [ux,uy]=[[1,0],[0,1],[-1,0],[0,-1]][dominant];
  const vx=-uy,vy=ux;
  const corners=[[0,0],[viewport.width,0],[0,viewport.height],[viewport.width,viewport.height]];
  const xs=corners.map(([x,y])=>x*ux+y*uy),ys=corners.map(([x,y])=>x*vx+y*vy);
  const ox=Math.min(...xs),oy=Math.min(...ys);
  const width=Math.max(...xs)-ox,height=Math.max(...ys)-oy;
  const scale=Math.abs(viewport.scale||1);
  const out=[];
  for(const row of transformed){
    const {item,m,dir}=row;
    const length=Math.hypot(m[0],m[1])||1,advance=Math.abs(item.width||0)*scale;
    const x=m[4]*ux+m[5]*uy-ox,y=m[4]*vx+m[5]*vy-oy;
    const x2=x+(m[0]*ux+m[1]*uy)/length*advance;
    const fontHeight=Math.hypot(m[2],m[3])||Math.abs(item.height||10)*scale||10;
    // Ignore text entirely outside the visible cropped page. Empty EOL
    // markers have no size but are kept for single-column extraction.
    if(item.str && (Math.max(x,x2)<-2||Math.min(x,x2)>width+2||y<-fontHeight||y>height+fontHeight))continue;
    out.push({...row,x:Math.min(x,x2),right:Math.max(x,x2),y,h:fontHeight,dominant:dir===dominant});
  }
  return {items:out,width,height};
}

function baselineRows(items){
  const sorted=items.filter(x=>x.dominant&&x.item.str.trim()).sort((a,b)=>a.y-b.y||a.x-b.x||a.index-b.index);
  const rows=[];
  for(const item of sorted){
    let row=rows.at(-1);
    const tolerance=Math.min(4,Math.max(1.5,item.h*.25));
    if(!row||Math.abs(row.y-item.y)>tolerance){row={y:item.y,items:[]};rows.push(row);}
    row.items.push(item);
  }
  for(const row of rows)row.items.sort((a,b)=>a.x-b.x||a.index-b.index);
  return rows;
}

function splitRow(row,gutter,minGap){
  const left=[],right=[];let crossing=false;
  for(const item of row.items){
    if(item.right<=gutter-minGap/2)left.push(item);
    else if(item.x>=gutter+minGap/2)right.push(item);
    else crossing=true;
  }
  if(crossing)return {kind:"span",items:row.items,y:row.y};
  if(left.length&&right.length&&right[0].x-left.at(-1).right<minGap)return {kind:"span",items:row.items,y:row.y};
  return {kind:"columns",left,right,y:row.y};
}
const substantial=items=>items.reduce((n,r)=>n+r.item.str.trim().length,0)>=12 ||
  (items.length&&(items.at(-1).right-items[0].x)>45);

// Search a broad central gutter band rather than assuming a 50:50 layout.
// A real column needs repeated independent left/right lines, vertical
// overlap and a consistent blank gap. Spanning rows are section boundaries.
function detectColumns(rows,width){
  if(rows.length<6||width<120)return null;
  const starts=rows.map(r=>r.items[0].x),ends=rows.map(r=>r.items.at(-1).right);
  const lo=Math.min(...starts),hi=Math.max(...ends),textWidth=hi-lo;
  if(textWidth<width*.43)return null;
  const minGap=Math.max(7,width*.015);
  let best=null;
  for(let n=28;n<=72;n+=2){
    const gutter=lo+textWidth*n/100;
    const parts=rows.map(r=>splitRow(r,gutter,minGap));
    const left=parts.filter(p=>p.kind==="columns"&&substantial(p.left)),right=parts.filter(p=>p.kind==="columns"&&substantial(p.right));
    const pairs=parts.filter(p=>p.kind==="columns"&&substantial(p.left)&&substantial(p.right)).length;
    if(left.length<4||right.length<4)continue;
    const top=Math.max(left[0].y,right[0].y),bottom=Math.min(left.at(-1).y,right.at(-1).y);
    const lh=left.at(-1).y-left[0].y,rh=right.at(-1).y-right[0].y;
    if(bottom-top<Math.min(lh,rh)*.45||bottom-top<15)continue;
    const body=parts.filter(p=>p.y>=top-5&&p.y<=bottom+5);
    const spanning=body.filter(p=>p.kind==="span").length;
    if(spanning>Math.max(2,body.length*.23))continue;
    const overlapLeft=left.filter(p=>p.y>=top-8&&p.y<=bottom+8).length;
    const overlapRight=right.filter(p=>p.y>=top-8&&p.y<=bottom+8).length;
    if(Math.min(overlapLeft,overlapRight)<3)continue;
    // Two independently aligned line starts distinguish a column gutter
    // from ordinary italic/font-run splits in a paragraph.
    const leftStart=median(left.map(p=>p.left[0].x)),rightStart=median(right.map(p=>p.right[0].x));
    if(rightStart-leftStart<textWidth*.22)continue;
    const score=3*pairs+Math.min(overlapLeft,overlapRight)*2+left.length+right.length-5*spanning-Math.abs(n-50)*.04;
    if(!best||score>best.score)best={parts,gutter,score};
  }
  return best;
}

function readingBlocks(items,width){
  const rows=baselineRows(items),choice=detectColumns(rows,width);
  if(!choice)return {layout:"single",groups:[{kind:"single",items}]};
  const groups=[];let l=[],r=[];
  const flush=()=>{
    if(l.length)groups.push({kind:"left",items:l});
    if(r.length)groups.push({kind:"right",items:r});
    l=[];r=[];
  };
  let spanning=[];
  const flushSpan=()=>{if(spanning.length){groups.push({kind:"span",items:spanning});spanning=[];}};
  for(const part of choice.parts){
    if(part.kind==="span"){flush();spanning.push(...part.items);}
    else {flushSpan();l.push(...part.left);r.push(...part.right);}
  }
  flush();flushSpan();
  // Sideways captions/labels are isolated, never interleaved into a column.
  const other=items.filter(x=>!x.dominant&&x.item.str.trim());
  if(other.length)groups.push({kind:"rotated",items:other});
  return {layout:"columns",groups};
}

function extractBlock(rows,forceGeometry=false){
  let text="",previous,pendingLineBreak=false;
  const spans=[],hyphens=[];
  function trimTail(n){
    if(!n)return;
    text=text.slice(0,-n);
    while(spans.length&&spans.at(-1).start>=text.length)spans.pop();
    if(spans.length&&spans.at(-1).end>text.length)spans.at(-1).end=text.length;
  }
  for(const row of rows){
    const item=row.item;
    if(!item.str){if(item.hasEOL)pendingLineBreak=true;continue;}
    let lineBreak=pendingLineBreak||(!forceGeometry&&Boolean(previous?.item.hasEOL));
    pendingLineBreak=false;
    if(previous){
      if(Math.abs(row.y-previous.y)>Math.max(2,Math.min(row.h,previous.h)*.45))lineBreak=true;
      if(!lineBreak&&!/\s$/.test(text)&&!/^\s/.test(item.str)&&row.x-previous.right>row.h*.16)text+=" ";
    }
    let str=item.str,itemStart=0;
    // Keep hard hyphens until the local taxonomy matcher can distinguish
    // genuine hyphenated epithets from discretionary line-break hyphens.
    if(lineBreak&&/[\p{L}][-‐‑\u00ad][ \t]*$/u.test(text)&&/^\s*\p{Ll}/u.test(str)){
      const trailing=text.match(/[ \t]+$/)?.[0].length||0;
      trimTail(trailing);
      hyphens.push(text.length-1);
      itemStart=str.match(/^\s*/)[0].length;str=str.slice(itemStart);
    } else if(lineBreak&&!/\s$/.test(text))text+="\n";
    const start=text.length;
    text+=str;
    spans.push({item,start,end:text.length,itemStart});
    previous=row;
  }
  return {text,spans,hyphens};
}

export function extractText(content,viewport){
  const geo=readingItems(content,viewport);
  const reading=readingBlocks(geo.items,geo.width);
  let text="";
  const spans=[],blocks=[];
  for(const group of reading.groups){
    const block=extractBlock(group.items,reading.layout==="columns");
    if(!block.text.trim())continue;
    if(text)text+="\n\n";
    const offset=text.length;
    text+=block.text;
    spans.push(...block.spans.map(s=>({...s,start:s.start+offset,end:s.end+offset})));
    blocks.push({text:block.text,hyphens:block.hyphens,offset,kind:group.kind});
  }
  return {text,spans,blocks,layout:reading.layout};
}

export function rectangles(spans,hit,viewport,styles,transform=multiplyTransform,canvasContext){
  const rects=[];
  for(const span of spans){
    const start=Math.max(span.start,hit.start),end=Math.min(span.end,hit.end);
    if(end<=start)continue;
    const item=span.item,style=styles[item.fontName]||{};
    const matrix=transform(viewport.transform,item.transform);
    const length=Math.hypot(matrix[0],matrix[1]),height=Math.hypot(matrix[2],matrix[3])||10;
    if(!length||!item.width)continue;
    const ux=matrix[0]/length,uy=matrix[1]/length,vx=uy,vy=-ux;
    const width=Math.abs(item.width*viewport.scale),ascent=height*(style.ascent??.8),descent=height-ascent;
    const base=span.itemStart||0,localStart=base+start-span.start,localEnd=base+end-span.start;
    canvasContext.font="100px "+(style.fontFamily||"serif");
    const total=canvasContext.measureText(item.str).width;
    const measure=amount=>total>0?canvasContext.measureText(item.str.slice(0,amount)).width/total:amount/item.str.length;
    const a=width*measure(localStart),b=width*measure(localEnd);
    const point=(along,vertical)=>[matrix[4]+ux*along+vx*vertical,matrix[5]+uy*along+vy*vertical];
    const corners=[point(a,ascent),point(b,ascent),point(a,-descent),point(b,-descent)];
    const xs=corners.map(p=>p[0]),ys=corners.map(p=>p[1]);
    const x=clamp(Math.min(...xs),0,viewport.width),y=clamp(Math.min(...ys),0,viewport.height);
    const right=clamp(Math.max(...xs),0,viewport.width),bottom=clamp(Math.max(...ys),0,viewport.height);
    if(right>x&&bottom>y)rects.push({x,y,width:right-x,height:bottom-y});
  }
  return rects;
}

// Use all four display corners and the real PDF.js inverse viewport, not
// page height or a guessed CropBox offset. The result is PDF user space.
export function pdfRectFromViewport(viewport,rect){
  const points=[[rect.x,rect.y],[rect.x+rect.width,rect.y],[rect.x,rect.y+rect.height],[rect.x+rect.width,rect.y+rect.height]]
    .map(([x,y])=>viewport.convertToPdfPoint(x,y));
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
  let [left,bottom,right,top]=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
  if(viewport.viewBox){
    const [x1,y1,x2,y2]=viewport.viewBox;
    left=clamp(left,Math.min(x1,x2),Math.max(x1,x2));right=clamp(right,Math.min(x1,x2),Math.max(x1,x2));
    bottom=clamp(bottom,Math.min(y1,y2),Math.max(y1,y2));top=clamp(top,Math.min(y1,y2),Math.max(y1,y2));
  }
  return right>left&&top>bottom?[left,bottom,right,top]:null;
}
