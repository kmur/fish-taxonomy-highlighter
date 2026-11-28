// Render state is independent of text extraction and annotation.
export function renderProfile(setting="auto",pageCount=0){
  const large=setting==="on"||(setting!=="off"&&pageCount>150);
  return large?{large,maxPixels:2_500_000,deviceRatio:1,maxConcurrent:1,maxCached:2}:{large,maxPixels:6_000_000,deviceRatio:2,maxConcurrent:2,maxCached:3};
}
export function isNearlyWhite(pixels){
  if(!pixels?.length)return false;
  let dark=0;
  for(let i=0;i<pixels.length;i+=4){
    if(pixels[i+3]<250||Math.min(pixels[i],pixels[i+1],pixels[i+2])<248)dark++;
  }
  return dark===0; // Only uniformly white samples trigger the extra work.
}
export function sampleWhite(canvas,makeCanvas){
  try{
    const sample=makeCanvas();sample.width=128;sample.height=128;
    const ctx=sample.getContext("2d",{willReadFrequently:true});
    if(!ctx)return false;
    ctx.drawImage(canvas,0,0,128,128);
    return isNearlyWhite(ctx.getImageData(0,0,128,128).data);
  }catch{return false;}
}
// PDF.js can resolve its render Promise after silently dropping undecodable
// images. Check only suspected blank pages, not every page of a large PDF.
export async function inspectBlankPage(page,ops,timeout=4000){
  const list=await page.getOperatorList();
  const ids=new Set();
  for(let i=0;i<list.fnArray.length;i++){
    if(list.fnArray[i]===ops.paintImageXObject||list.fnArray[i]===ops.paintImageXObjectRepeat){
      const id=list.argsArray[i]?.[0];if(typeof id==="string")ids.add(id);
    }
  }
  if(!ids.size)return {imageCount:0,missing:0};
  const images=await Promise.all([...ids].map(id=>new Promise(resolve=>{
    const objs=id.startsWith("g_")?page.commonObjs:page.objs;
    const timer=setTimeout(()=>resolve(null),timeout);
    try{objs.get(id,value=>{clearTimeout(timer);resolve(value);});}
    catch{clearTimeout(timer);resolve(null);}
  })));
  return {imageCount:ids.size,missing:images.filter(img=>!img).length};
}
