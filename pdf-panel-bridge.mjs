// Right-side Chrome panel controls the active FTH PDF reader only, never a
// website, another viewer tab, or an arbitrary runtime command.
export function isPdfReaderUrl(value,base){
  try{
    const url=new URL(value),reader=new URL(base);
    return url.protocol==="chrome-extension:"&&url.protocol===reader.protocol&&
      url.host===reader.host&&url.pathname===reader.pathname&&!url.username&&!url.password;
  }catch{return false;}
}

// Navigation is bounded, does not wrap, respects the visible taxon filter and
// does not mistake a review-only page for a confirmed match page.
export function adjacentPdfPages(hits,page,total){
  let previousMatch=null,nextMatch=null,nextReview=null;
  for(const hit of hits||[]){
    const p=hit.page;
    if(!Number.isInteger(p)||p<1||p>total||p===page)continue;
    if(hit.uncertain){
      if(p>page&&(nextReview===null||p<nextReview))nextReview=p;
    }else if(p<page){
      if(previousMatch===null||p>previousMatch)previousMatch=p;
    }else if(nextMatch===null||p<nextMatch)nextMatch=p;
  }
  return {previousMatch,nextMatch,nextReview};
}
export function createPdfPanelHandler({tabId,extensionId,getState,showMatches,goToPage,searchOcr,downloadPdf,toggleReading,returnReading}){
  const navigation={"previous-match":"previousMatch","next-match":"nextMatch","next-review":"nextReview"};
  return (message,sender,respond)=>{
    if(message?.type!=="fth-pdf-panel"||sender?.id!==extensionId||tabId==null||message.tabId!==tabId)return;
    const state=getState();
    if(message.command==="status"){respond({ok:true,...state});return;}
    if(message.command==="show-matches"){showMatches();respond({ok:true});return;}
    if(message.command==="search-ocr"){
      if(!state.canSearch){respond({ok:false});return;}
      searchOcr();respond({ok:true});return;
    }
    if(message.command==="download-pdf"){
      if(!state.canExport){respond({ok:false});return;}
      downloadPdf();respond({ok:true});return;
    }
    if(message.command==="reading-mode"){
      if(!state.total||!toggleReading){respond({ok:false});return;}
      toggleReading();respond({ok:true});return;
    }
    if(message.command==="return-reading"){
      if(!state.canReturnReading||!returnReading){respond({ok:false});return;}
      returnReading();respond({ok:true});return;
    }
    if(Object.hasOwn(navigation,message.command)){
      const p=state[navigation[message.command]];
      if(Number.isInteger(p)&&p>=1&&p<=state.total){goToPage(p);respond({ok:true});}
      else respond({ok:false});
    }
  };
}

// Standalone view painter, also exercised by the DOM tests.
export function paintPdfPanel(doc,state){
  const $=id=>doc.getElementById(id);
  const t=(key,vars)=>doc.defaultView?.fthI18n?.t?.(key,vars)??key.replace(/\{(\w+)\}/g,(_,k)=>vars?.[k]??"");
  const title=$("pdf-panel-title"),status=$("pdf-panel-state");
  title.textContent=state?.title||t("PDF reader");
  if(state?.total)status.textContent=state.page+" / "+state.total+" · "+t(state.state==="ready"?"Scan ready":state.state==="error"?"Scan failed":"Scanning…");
  else status.textContent=t(state?"Open a readable PDF":"Waiting for PDF reader…");
  for(const [id,enabled] of [["pdf-panel-show",state?.ok],["pdf-panel-previous",state?.previousMatch],
    ["pdf-panel-next",state?.nextMatch],["pdf-panel-review",state?.nextReview],["pdf-panel-search",state?.canSearch],
    ["pdf-panel-download",state?.canExport],["pdf-panel-reading",state?.total],["pdf-panel-return",state?.canReturnReading]])$(id).disabled=!enabled;
  $("pdf-panel-reading").setAttribute("aria-pressed",String(!!state?.reading));
  $("pdf-panel-reading").textContent=state?.reading?"Exit reading mode":"Reading mode";
  const progress=$("pdf-panel-progress");progress.hidden=!state?.total||state.state!=="scanning";
  progress.max=state?.total||1;progress.value=state?.progress||0;
  $("pdf-panel-counts").hidden=!state?.counts;
  if(state?.counts){
    for(const key of ["species","mentions","higher","review"])$("pdf-stat-"+key).textContent=state.counts[key];
    $("pdf-stat-pages").textContent=t("{matchedPages} pages with matches · {reviewPages} with review",state.counts);
    $("pdf-stat-current").textContent=t("{species} species · {mentions} mentions · {higher} higher rank · {review} review",state.pageCounts||{species:0,mentions:0,higher:0,review:0});
  }
}
