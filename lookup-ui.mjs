import {createPackClient} from "./reference-packs.mjs";
import {emptyPackIndex} from "./pack-schema.mjs";
import {LOOKUP_SETTING,LOOKUP_LIMIT,createLookupIndex,selectionLookupText} from "./quick-lookup.mjs";
import {lookupMentions} from "./lookup-context.mjs";
import {IUCN_LABELS, formatWaterRange, formatWaterRangeTitle, describeTaxonGroup} from "./reference-filters.mjs";
import {referencePresentation,renderTaxonExternalLinks,renderLiteratureLinks} from "./taxon-external-links.mjs";
import {formatHtmlName,formatBbcodeLink,formatBibtexCitation,formatRisCitation,formatApaCitation,formatMlaCitation,formatDarwinCoreCsv} from "./citation-formats.mjs";
import {documentCsv,documentExportFilename} from "./document-export.mjs";
import {summarize} from "./taxonomy.mjs";
import {formatSpeciesChecklist} from "./review-decisions.mjs";
import {researchExport} from "./export-ui.mjs";
import {
  BOOKMARKS_KEY,
  bookmarkKeyFor,
  loadBookmarks,
  toggleBookmark,
  updateBookmarkNote,
  removeBookmark,
  clearBookmarks,
  exportBookmarksCsv,
} from "./bookmarks.mjs";
import {
  BASINMAP_ENABLED_KEY,
  BASINMAP_TARGET_KEY,
  BASINMAP_CACHE_KEY,
  lookupBasinMapSpecies,
  appendBasinMapCards,
  buildComparePageUrl,
  buildMultiSpeciesMapUrl,
  formatBasinMapEmbedHtml,
  formatTaxonCitation,
  loadBasinMapState,
  matchesBasinMapFilter,
  installBasinMapExternalProvider,
} from "./basinmap-bridge.mjs";

const make=(doc,tag,cls="",text="")=>{const node=doc.createElement(tag);node.className=cls;node.textContent=text;return node;};
export function linkedNamePayload(record,mentions) {
  const url=referencePresentation(record,"preferred",mentions).primary?.url||record.external_links?.find(link=>link.sourceKey==="col")?.url;
  if(!url)throw new Error("No verified Catalogue of Life link is available.");
  const name=record.accepted_name;
  const italic=["genus","species"].includes(record.rank);
  const escaped=researchExport.escapeHtml(name);
  const html='<a href="'+researchExport.escapeHtml(url)+'" target="_blank" rel="noopener noreferrer">'+(italic?"<em>"+escaped+"</em>":escaped)+"</a>";
  const markdown="["+(italic?"*":"")+researchExport.mdText(name)+(italic?"*":"")+"]("+url+")";
  return {html,markdown,plain:name};
}

export function createQuickLookup(root,{context,storage=chrome.storage,packClient=createPackClient({storage}),matchBlocks=null,load=async signal=>{
  const [response,vernRes,aqRes,waterRes]=await Promise.all([
    fetch(chrome.runtime.getURL("data/fish.json"),{signal}),
    fetch(chrome.runtime.getURL("data/vernacular.json"),{signal}).catch(()=>null),
    fetch(chrome.runtime.getURL("data/aquarium-aliases.json"),{signal}).catch(()=>null),
    fetch(chrome.runtime.getURL("data/water-ranges.json"),{signal}).catch(()=>null),
  ]);
  if(!response.ok)throw new Error("Unable to load the bundled taxonomy.");
  const source=await response.json();
  const vernaculars=vernRes?.ok?await vernRes.json().catch(()=>null):null;
  const aquariumAliases=aqRes?.ok?await aqRes.json().catch(()=>null):null;
  const waterRanges=waterRes?.ok?await waterRes.json().catch(()=>null):null;
  signal.throwIfAborted();
  return createLookupIndex(source,vernaculars,aquariumAliases,waterRanges);
},alwaysOn=false}={}) {
  const doc=root.ownerDocument;
  const toggle=root.querySelector("#lookup-enabled"),body=root.querySelector("#lookup-body");
  const input=root.querySelector("#lookup-input"),status=root.querySelector("#lookup-status");
  const filters=root.querySelector("#lookup-filters"),filterToggle=root.querySelector("#lookup-filter-toggle");
  const habitat=root.querySelector("#lookup-habitat"),rank=root.querySelector("#lookup-rank"),threatened=root.querySelector("#lookup-threatened");
  const bmFilter=root.querySelector("#lookup-basinmap"),bmFilterWrap=root.querySelector("#lookup-basinmap-wrap");
  const groupBar=root.querySelector("#lookup-group"),cards=root.querySelector("#lookup-results");
  const more=root.querySelector("#lookup-more"),packResults=root.querySelector("#lookup-pack-results");
  const savedToggle=root.querySelector("#lookup-saved-toggle"),savedPanel=root.querySelector("#lookup-saved-panel");
  const listToggle=root.querySelector("#lookup-list-toggle"),listPanel=root.querySelector("#lookup-list-panel");
  let packIndex=emptyPackIndex(),packQuery="",packLimit=40;
  let enabled=false,index=null,indexPromise=null,loadController=null,generation=0,revision=0,timer=null,group=null,results=[];
  let mentions=new Map(),selected=-1,occurrences=new Map(),storageRevision=0;
  let searchState=null, previousRank="all", contextRevision=0;
  let bookmarksMap={};
  let basinMapState={enabled:false,doc:null,syncedAt:null,source:"disabled"};
  installBasinMapExternalProvider(()=>basinMapState);
  const storageApi=storage?.local?{storage}:null;
  const bmApi=storage?.local?{storage,runtime:globalThis.chrome?.runtime}:null;
  if(bmFilterWrap)bmFilterWrap.hidden=true;
  if(bmApi){
    void loadBasinMapState(bmApi).then(bm=>{
      basinMapState=bm;
      if(bmFilterWrap)bmFilterWrap.hidden=!(bm.enabled&&bm.doc);
      syncFilterLabel();
      if(results.length)render({rows:[...results],total:results.length,offset:0,limited:!more.hidden},false);
    }).catch(()=>{});
  }
  function syncSavedToggle(){
    if(!savedToggle)return;
    const count=Object.keys(bookmarksMap).length;
    savedToggle.textContent=count?((globalThis.fthI18n?.t?.("Saved ({n})",{n:count}))??("Saved ("+count+")")):((globalThis.fthI18n?.t?.("Saved species"))??"Saved species");
  }
  function renderSavedPanel(){
    if(!savedPanel||savedPanel.hidden)return;
    savedPanel.replaceChildren();
    const list=Object.values(bookmarksMap).sort((a,b)=>(b.savedAt||0)-(a.savedAt||0));
    if(!list.length){
      savedPanel.append(make(doc,"p","notice","No saved species yet."));
      return;
    }
    const bar=make(doc,"div","saved-toolbar");
    action(bar,"Export CSV",()=>{
      const csv=exportBookmarksCsv(bookmarksMap);
      const url=URL.createObjectURL(new Blob(["\ufeff",csv],{type:"text/csv;charset=utf-8"}));
      const a=make(doc,"a");a.href=url;a.download="saved-fish-species.csv";a.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    });
    action(bar,"Clear all",async()=>{
      bookmarksMap=await clearBookmarks(storageApi);
      syncSavedToggle();renderSavedPanel();
      if(results.length)render({rows:[],total:results.length,offset:0,limited:!more.hidden},false);
    });
    if(basinMapState.enabled&&basinMapState.doc){
      const savedCols=list.map(i=>i.col_id).filter(Boolean);
      const savedMulti=buildMultiSpeciesMapUrl(basinMapState.doc,savedCols,40,basinMapState.siteOrigin);
      if(savedMulti){
        const mapSaved=make(doc,"a","taxon-reference basinmap-map-all",(globalThis.fthI18n?.t?.("Map saved on BasinMap ↗"))??"Map saved on BasinMap ↗");
        mapSaved.href=savedMulti.url;mapSaved.target="_blank";mapSaved.rel="noopener noreferrer";
        mapSaved.title=(globalThis.fthI18n?.t?.("Plot covered species together on basinmap.org"))??"Plot covered species together on basinmap.org";
        bar.append(mapSaved);
        if(savedMulti.keys.length>=2){
          const cmpUrl=buildComparePageUrl(savedMulti.keys,basinMapState.doc,basinMapState.siteOrigin);
          if(cmpUrl){
            const cmpLink=make(doc,"a","taxon-reference basinmap-compare",(globalThis.fthI18n?.t?.("Compare on BasinMap ↗"))??"Compare on BasinMap ↗");
            cmpLink.href=cmpUrl;cmpLink.target="_blank";cmpLink.rel="noopener noreferrer";
            cmpLink.title=(globalThis.fthI18n?.t?.("Compare 2-3 saved species side by side on BasinMap"))??"Compare 2-3 saved species side by side on BasinMap";
            bar.append(cmpLink);
          }
        }
      }
    }
    savedPanel.append(bar);
    for(const item of list){
      const row=make(doc,"div","saved-card");
      const top=make(doc,"div","saved-head");
      const title=make(doc,"strong","scientific",item.name);title.dataset.noI18n="";
      top.append(title);
      if(item.iucn)top.append(make(doc,"span","conservation-pill iucn-"+item.iucn,item.iucn));
      action(top,"×",async()=>{
        bookmarksMap=await removeBookmark(storageApi,item.key);
        syncSavedToggle();renderSavedPanel();
        for(const b of cards.querySelectorAll(".bookmark-btn"))if(b.dataset.bmKey===item.key){b.textContent="☆";b.setAttribute("aria-pressed","false");}
      },"Remove","secondary bookmark-remove");
      row.append(top);
      const meta=[item.family,item.environment].filter(Boolean).join(" · ");
      if(meta)row.append(make(doc,"p","lookup-note",meta));
      const note=doc.createElement("input");
      note.type="text";note.className="saved-note";note.maxLength=300;note.value=item.note||"";
      note.placeholder=(globalThis.fthI18n?.t?.("Add a note…"))??"Add a note…";
      note.addEventListener("change",async()=>{bookmarksMap=await updateBookmarkNote(storageApi,item.key,note.value);});
      row.append(note);
      if(item.col){
        const link=make(doc,"a","taxon-reference","CoL ↗");
        link.href=item.col;link.target="_blank";link.rel="noopener noreferrer";
        row.append(link);
      }
      savedPanel.append(row);
    }
  }
  async function refreshBookmarks(){
    bookmarksMap=await loadBookmarks(storageApi);
    syncSavedToggle();
    renderSavedPanel();
  }
  if(savedToggle&&savedPanel){
    savedToggle.addEventListener("click",()=>{
      savedPanel.hidden=!savedPanel.hidden;
      savedToggle.setAttribute("aria-expanded",String(!savedPanel.hidden));
      if(!savedPanel.hidden){
        if(listPanel&&listToggle){listPanel.hidden=true;listToggle.setAttribute("aria-expanded","false");}
        renderSavedPanel();
      }
    });
    void refreshBookmarks();
  }
  let listState={text:"",summary:null,hits:[],records:{}};
  function downloadTextCsv(csv,filename){
    const url=URL.createObjectURL(new Blob(["\ufeff",csv],{type:"text/csv;charset=utf-8"}));
    const a=make(doc,"a");a.href=url;a.download=filename;a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function renderListPanel(){
    if(!listPanel||listPanel.hidden)return;
    listPanel.replaceChildren();
    const intro=make(doc,"p","notice","Paste species names to check against the offline taxonomy.");
    const area=doc.createElement("textarea");
    area.className="list-check-input";area.rows=4;area.value=listState.text;
    area.placeholder=(globalThis.fthI18n?.t?.("Paste a species list, stock list, email, or paper excerpt…"))??"Paste a species list, stock list, email, or paper excerpt…";
    area.setAttribute("aria-label",area.placeholder);
    area.addEventListener("input",()=>{listState.text=area.value;});
    const bar=make(doc,"div","saved-toolbar list-check-bar");
    const runCheck=async()=>{
      const raw=area.value.trim();listState.text=area.value;
      if(!raw){listState={text:"",summary:null,hits:[],records:{}};renderListPanel();return;}
      const blocks=raw.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
      checkBtn.disabled=true;
      try{
        const stored=storage?.local?await storage.local.get("matchingSettings").catch(()=>({})):{};
        const opts={...(stored?.matchingSettings||{}),sequence:true};
        const res=matchBlocks
          ?await matchBlocks(blocks,opts)
          :await chrome.runtime.sendMessage({type:"match-text",blocks,options:opts,context:{sequence:true}});
        if(res?.error)throw new Error(res.error);
        const allHits=[];
        for(const blockHits of (res?.results||[]))if(Array.isArray(blockHits))for(const h of blockHits)allHits.push(h);
        const records=res?.records||{};
        listState={text:area.value,summary:summarize(allHits,records),hits:allHits,records};
        renderListPanel();
      }catch(e){
        say(e?.message||"Unable to check list",true);
      }finally{
        checkBtn.disabled=false;
      }
    };
    const checkBtn=action(bar,"Check names",()=>{void runCheck();},"","primary");
    action(bar,"Clear",()=>{listState={text:"",summary:null,hits:[],records:{}};renderListPanel();},"","secondary");
    listPanel.append(intro,area,bar);
    const sum=listState.summary;
    if(!sum)return;
    const totalMatches=sum.species.length+sum.higher.length;
    if(!totalMatches&&!sum.review.length){
      listPanel.append(make(doc,"p","notice","No fish names found in pasted text."));
      return;
    }
    const stats=make(doc,"p","lookup-note","");
    stats.dataset.noI18n="";
    const num=v=>globalThis.fthI18n?.number?globalThis.fthI18n.number(v):v;
    const tr=(k,fb)=>{const v=globalThis.fthI18n?.t?.(k);return v&&v!==k?v:fb;};
    stats.textContent=[
      num(sum.species.length)+" "+tr(sum.species.length===1?"Species":"summary.species.plural","Species"),
      num(listState.hits.length)+" "+tr(listState.hits.length===1?"Mention":"Mentions",listState.hits.length===1?"Mention":"Mentions"),
      ...(sum.review.length?[num(sum.review.length)+" "+tr("Review","Review")]:[])
    ].join(" · ");
    listPanel.append(stats);
    const exp=make(doc,"div","saved-toolbar");
    if(sum.species.length){
      const copyListBtn=action(exp,"Copy checklist",async()=>{
        const text=formatSpeciesChecklist(sum.species);
        if(!text)return;
        try{await navigator.clipboard.writeText(text);copyListBtn.textContent=tr("Copied","Copied");}
        catch{copyListBtn.textContent=tr("Copy unavailable","Copy unavailable");}
        setTimeout(()=>{copyListBtn.textContent=tr("Copy checklist","Copy checklist");},1200);
      });
      action(exp,"Download CSV",()=>{
        downloadTextCsv(documentCsv(listState.hits,listState.records,{title:"Checked list",includeReview:true,packIndex,basinMapDoc:basinMapState.enabled?basinMapState.doc:null}),documentExportFilename("checked-list","csv"));
      });
      action(exp,"Darwin Core CSV",()=>{
        downloadTextCsv(formatDarwinCoreCsv(listState.hits,listState.records,{title:"Checked list",includeReview:true}),documentExportFilename("checked-list","csv",{kind:"darwincore"}));
      });
    }
    if(basinMapState.enabled&&basinMapState.doc){
      const colKeys=sum.species.map(e=>e.record?.col_id).filter(Boolean);
      const multi=buildMultiSpeciesMapUrl(basinMapState.doc,colKeys,40,basinMapState.siteOrigin);
      if(multi){
        const mapLabel=multi.groups?.length>1&&multi.datasetId!=="all_fishes"
          ?tr("Map {n} ({map}) ↗","Map {n} ({map}) ↗").replace("{n}",num(multi.count)).replace("{map}",multi.datasetShortTitle||multi.datasetId)
          :(multi.count===1?tr("Map on BasinMap ↗","Map on BasinMap ↗"):tr("Map {n} on BasinMap ↗","Map {n} on BasinMap ↗").replace("{n}",num(multi.count)));
        const mapBtn=make(doc,"a","taxon-reference basinmap-map-all",mapLabel);
        mapBtn.href=multi.url;mapBtn.target="_blank";mapBtn.rel="noopener noreferrer";
        mapBtn.dataset.noI18n="";
        exp.append(mapBtn);
        if(multi.groups&&multi.groups.length>1){
          const byMap=make(doc,"details","copy-menu basinmap-map-menu");
          const sumEl=make(doc,"summary","",tr("By map ({n})","By map ({n})").replace("{n}",num(multi.groups.length)));
          sumEl.dataset.noI18n="";
          const items=make(doc,"div","copy-items");
          for(const grp of multi.groups){
            const ga=make(doc,"a","",`${grp.shortTitle||grp.datasetId} (${num(grp.count)}) ↗`);
            ga.href=grp.url;ga.target="_blank";ga.rel="noopener noreferrer";ga.dataset.noI18n="";
            ga.title=grp.title||grp.datasetId;
            items.append(ga);
          }
          byMap.append(sumEl,items);
          exp.append(byMap);
        }
        if(multi.keys.length>=2){
          const cmpUrl=buildComparePageUrl(multi.keys,basinMapState.doc,basinMapState.siteOrigin);
          if(cmpUrl){
            const cmpBtn=make(doc,"a","taxon-reference basinmap-compare",tr("Compare {n} ↗","Compare {n} ↗").replace("{n}",num(Math.min(multi.keys.length,3))));
            cmpBtn.href=cmpUrl;cmpBtn.target="_blank";cmpBtn.rel="noopener noreferrer";cmpBtn.dataset.noI18n="";
            cmpBtn.title=tr("Compare up to 3 covered species side by side on BasinMap","Compare up to 3 covered species side by side on BasinMap");
            exp.append(cmpBtn);
          }
        }
      }
    }
    if(exp.childElementCount)listPanel.append(exp);
    const out=make(doc,"div","list-check-results");
    for(const entry of [...sum.species,...sum.higher]){
      const rec=entry.record;
      const row=make(doc,"button","list-check-row");row.type="button";row.dataset.noI18n="";
      const nm=make(doc,rec.rank==="species"||rec.rank==="genus"?"i":"span","scientific",rec.name);
      row.append(nm);
      const firstW=[...entry.written].find(w=>w!==rec.name);
      if(firstW)row.append(make(doc,"span","lookup-note"," ← "+firstW));
      const rowIucn=rec.iucn_category||(basinMapState.enabled&&basinMapState.doc&&rec.rank==="species"?lookupBasinMapSpecies(basinMapState.doc,rec)?.iucn||"":"");
      if(rowIucn)row.append(make(doc,"span","conservation-pill iucn-"+rowIucn,rowIucn));
      row.addEventListener("click",()=>{
        if(rank.value!=="all"&&rank.value!==rec.rank){rank.value="all";syncFilterLabel();}
        input.value=rec.name;schedule(true);input.focus();
      });
      out.append(row);
    }
    listPanel.append(out);
  }
  if(listToggle&&listPanel){
    listToggle.addEventListener("click",()=>{
      listPanel.hidden=!listPanel.hidden;
      listToggle.setAttribute("aria-expanded",String(!listPanel.hidden));
      if(!listPanel.hidden){
        if(savedPanel&&savedToggle){savedPanel.hidden=true;savedToggle.setAttribute("aria-expanded","false");}
        renderListPanel();
      }
    });
  }
  const say=(text,error=false)=>{status.textContent=text;status.classList.toggle("error",error);};
  const copy=async(record,format,mentions)=>{
    try{const payload=format==="plain"?{plain:record.accepted_name}:linkedNamePayload(packIndex.decorate(record),mentions);
      await researchExport.copyPayload(payload,format==="plain"?"text":format);
      say(format==="plain"?"Copied "+record.accepted_name:"Copied linked "+record.accepted_name);
    }catch(e){say(e.message,true);}
  };
  function clearResults(){
    if(packResults){packResults.replaceChildren();packResults.hidden=true;}
    results=[];cards.replaceChildren();more.hidden=true;selected=-1;
    input.removeAttribute("aria-activedescendant");
  }
  function readFilters(){return{rank:rank.value,habitat:habitat.value,threatened:threatened.checked};}
  function syncFilterLabel(){
    const bmActive=bmFilter&&!bmFilterWrap?.hidden&&bmFilter.value!=="all"?1:0;
    const active=Number(rank.value!=="all")+Number(habitat.value!=="all")+Number(threatened.checked)+bmActive;
    filterToggle.textContent=active?"Filter · "+active:"Filter";
  }
  async function ensureIndex(){
    if(index)return index;
    const epoch=generation;
    if(!indexPromise){
      const controller=new AbortController();loadController=controller;
      const p=Promise.resolve().then(()=>load(controller.signal)).then(value=>{
        if(enabled&&generation===epoch)index=value;
        return value;
      });
      indexPromise=p;
      p.catch(()=>{if(indexPromise===p)indexPromise=null;});
      p.finally(()=>{if(loadController===controller)loadController=null;}).catch(()=>{});
    }
    return indexPromise;
  }
  function action(parent,label,fn,title,cls=""){
    const button=make(doc,"button",cls,label);button.type="button";
    if(title)button.title=title;button.addEventListener("click",fn);parent.append(button);return button;
  }
  function setActive(i,scroll=false){
    if(!results.length)return;
    selected=Math.min(Math.max(i,0),results.length-1);
    for(const [j,card] of [...cards.children].entries()){
      card.classList.toggle("lookup-selected",j===selected);card.querySelector(".lookup-name").setAttribute("aria-current",String(j===selected));
    }
    if(scroll){cards.children[selected]?.scrollIntoView?.({block:"nearest"});say("Selected "+results[selected].record.name+" · "+(selected+1)+" of "+results.length);}
  }
  function browse(record){
    if(!group)previousRank=rank.value;
    group=record;input.value="";input.placeholder="Search species in "+record.name+"…";
    groupBar.replaceChildren(make(doc,"span","",record.name+" · species"));
    action(groupBar,"Clear",()=>{group=null;groupBar.hidden=true;rank.value=previousRank;syncFilterLabel();input.placeholder=(globalThis.fthI18n?.t?.("Search scientific or common names (e.g. lyretail, guppy)…"))??"Search scientific or common names (e.g. lyretail, guppy)…";schedule(true);});
    groupBar.hidden=false;rank.value="species";syncFilterLabel();
    schedule(true);input.focus();
  }
  async function applyFilter(record){
    try{
      await storage.local.set({taxonFilter:{id:record.id,rank:record.rank,name:record.name,mode:"only"}});
      say("Document filter: "+record.name);
    }catch(e){say(e.message,true);}
  }
  function card(result,i){
    const r=result.record,box=make(doc,"article","lookup-card");
    box.id="lookup-result-"+i;
    const head=make(doc,"div","match-row");
    head.append(make(doc,"span","rank-pill rank-"+r.rank,r.rank));
    const m=mentions.get(r.id);
    if(m?.count)head.append(make(doc,"span","lookup-presence",(context?.pdf?"In this PDF":"On this page")+" · "+m.count));
    if(r.provisional)head.append(make(doc,"span","lookup-review","Provisional"));
    if(r.extinct)head.append(make(doc,"span","lookup-review","Extinct"));
    if(result.limitedRecord)head.append(make(doc,"span","lookup-review","Limited record"));
    box.append(head);
    const name=make(doc,"button","lookup-name",r.name+(r.extinct?" †":""));
    name.type="button";if(["species","genus"].includes(r.rank))name.classList.add("scientific");
    name.setAttribute("aria-label","Select "+r.name);
    name.addEventListener("click",()=>{setActive(i);name.focus();});
    box.append(name);
    const groupDesc=describeTaxonGroup(r,{style:"sentence"});
    if(groupDesc){
      const gd=make(doc,"p","lookup-group-desc",groupDesc);
      gd.dataset.noI18n="";
      box.append(gd);
    }
    if(result.tier>=6)box.append(make(doc,"p","lookup-suggestion",result.tier===6?"Possible Latin ending variation — check name":"Did you mean? · "+result.distance+" edit"+(result.distance===1?"":"s")));
    if(result.subgenus)box.append(make(doc,"p","lookup-note","Parenthesized subgenus: "+result.queryName));
    if(result.reviewReason)box.append(make(doc,"p","lookup-review",result.reviewReason));
    if(result.ambiguous)box.append(make(doc,"p","lookup-review","Multiple taxon concepts for this name — verify before choosing."));
    if(result.normalized)box.append(make(doc,"p","lookup-note","Matched with normalized spelling"));
    if(result.matchedName!==r.name){
      const label=result.kind==="reader_verified_combination"?"Reviewed combination: ":result.kind==="spelling_variant"?"Curated spelling: ":result.kind==="former_genus"?"Historical genus: ":result.kind==="accepted"?"Matched name: ":"Synonym: ";
      const text=result.kind==="vernacular"?((globalThis.fthI18n?.t?.("Common name: {name}",{name:result.matchedName}))??("Common name: "+result.matchedName)):(label+result.matchedName);
      const note=make(doc,"p","lookup-note",text);
      if(result.kind==="vernacular")note.dataset.noI18n="";
      box.append(note);
    }
    if(result.known)box.append(make(doc,"p","lookup-note","Indexed spelling: "+result.known));
    if(result.historical)box.append(make(doc,"p","lookup-note","Historical combination: "+result.historical));
    const ancestors=r.lineage.filter(a=>a.id!==r.id&&a.rank!=="species");
    if(ancestors.length){
      const nav=make(doc,"nav","lookup-lineage");
      nav.setAttribute("aria-label","Classification");
      nav.dataset.noI18n="";
      ancestors.forEach((a,idx)=>{
        if(idx)nav.append(doc.createTextNode(" › "));
        const count=index?.speciesCountFor?index.speciesCountFor(a.id):0;
        const btn=make(doc,"button","text-button lineage-crumb",a.name);
        btn.type="button";btn.dataset.noI18n="";
        const tpl=(globalThis.fthI18n?.t?.("Browse species in {name} ({n})"))??"Browse species in {name} ({n})";
        const crumbGroup=describeTaxonGroup({rank:a.rank,name:a.name});
        btn.title=(crumbGroup?crumbGroup+" · ":"")+tpl.replace("{name}",a.name).replace("{n}",String(count));
        btn.addEventListener("click",()=>{const rec=index?.recordFor?.(a.id);if(rec)browse(rec);});
        nav.append(btn);
      });
      box.append(nav);
    }
    const traits=make(doc,"div","reference-traits");
    if(r.environment_text)traits.append(make(doc,"span","environment-pill",r.environment_text));
    if(r.water_range){
      const wrText=formatWaterRange(r.water_range);
      if(wrText){
        const wr=make(doc,"span","water-range-pill",wrText);
        wr.dataset.noI18n="";
        wr.title=formatWaterRangeTitle(r.water_range);
        traits.append(wr);
      }
    }
    const cardIucn=r.iucn_category||(basinMapState.enabled&&basinMapState.doc&&r.rank==="species"?lookupBasinMapSpecies(basinMapState.doc,r)?.iucn||"":"");
    if(cardIucn){
      const category=make(doc,"span","conservation-pill iucn-"+cardIucn,cardIucn+" · "+(IUCN_LABELS[cardIucn]||""));
      category.title=r.iucn_category?("IUCN Red List "+r.iucn_version):((globalThis.fthI18n?.t?.("IUCN Red List (via BasinMap)"))??"IUCN Red List (via BasinMap)");traits.append(category);
    }
    if(traits.childElementCount)box.append(traits);
    const bmTarget=basinMapState.enabled&&basinMapState.doc
      ?appendBasinMapCards(doc,box,r,basinMapState.doc,{interactive:true})
      :null;
    // An indexed exact lookup may carry its matched alias; approximate or
    // ambiguous suggestions do not promote a provider on the user's behalf.
    const evidence=[{written:result.tier<=2?result.matchedName:r.name,alias_status:result.kind,
      uncertain:Boolean(result.ambiguous||result.reviewReason||result.tier>=6)}];
    const refs=make(doc,"div","reference-group lookup-links");renderTaxonExternalLinks(refs,packIndex.decorate(r),evidence);renderLiteratureLinks(refs,r,evidence);if(refs.childElementCount)box.append(refs);
    const actions=make(doc,"div","lookup-actions");
    if(r.rank==="species"&&storageApi){
      const bmKey=bookmarkKeyFor(r), isSaved=Boolean(bookmarksMap[bmKey]);
      const star=action(actions,isSaved?"★":"☆",async()=>{
        const res=await toggleBookmark(storageApi,r);
        bookmarksMap=res.bookmarks;
        star.textContent=res.saved?"★":"☆";
        star.setAttribute("aria-pressed",String(res.saved));
        syncSavedToggle();renderSavedPanel();
      },"Save species locally with notes","secondary bookmark-btn");
      star.dataset.bmKey=bmKey;star.setAttribute("aria-pressed",String(isSaved));
    }
    const copyMenuEl=doc.createElement("details");
    copyMenuEl.className="copy-menu lookup-copy-menu";
    const copySummary=make(doc,"summary","","⧉ Copy…");
    copySummary.title=(globalThis.fthI18n?.t?.("Copy name, links & citations"))??"Copy name, links & citations";
    const copyItems=make(doc,"div","copy-items");
    action(copyItems,"Copy name",()=>copy(r,"plain"));
    if(r.external_links.some(link=>link.sourceKey==="col")){
      action(copyItems,"Copy linked name",event=>copy(r,event.shiftKey?"markdown":"rich",evidence),"Copy rich text; Shift-click for Markdown");
      action(copyItems,"Markdown",()=>copy(r,"markdown",evidence),"Copy Markdown scientific-name link");
    }
    const htmlName=formatHtmlName(r);
    if(htmlName){
      const htmlBtn=action(copyItems,"Copy HTML",async()=>{
        try{await researchExport.copyPayload({plain:htmlName},"text");htmlBtn.textContent=(globalThis.fthI18n?.t?.("Copied"))??"Copied";}
        catch{htmlBtn.textContent=(globalThis.fthI18n?.t?.("Copy unavailable"))??"Copy unavailable";}
        setTimeout(()=>{htmlBtn.textContent=(globalThis.fthI18n?.t?.("Copy HTML"))??"Copy HTML";},1200);
      },"Copy HTML italic name");
    }
    const primaryUrl=referencePresentation(packIndex.decorate(r),"preferred",evidence).primary?.url;
    const bbcode=formatBbcodeLink(r,primaryUrl);
    if(bbcode){
      const bbBtn=action(copyItems,"Copy BBCode",async()=>{
        try{await researchExport.copyPayload({plain:bbcode},"text");bbBtn.textContent=(globalThis.fthI18n?.t?.("Copied"))??"Copied";}
        catch{bbBtn.textContent=(globalThis.fthI18n?.t?.("Copy unavailable"))??"Copy unavailable";}
        setTimeout(()=>{bbBtn.textContent=(globalThis.fthI18n?.t?.("Copy BBCode"))??"Copy BBCode";},1200);
      },"Copy BBCode forum link");
    }
    const citation=formatTaxonCitation(r);
    if(citation){
      const citeBtn=action(copyItems,"Copy citation",async()=>{
        try{
          await researchExport.copyPayload({plain:citation},"text");
          citeBtn.textContent=(globalThis.fthI18n?.t?.("Copied"))??"Copied";
        }catch{
          citeBtn.textContent=(globalThis.fthI18n?.t?.("Copy unavailable"))??"Copy unavailable";
        }
        setTimeout(()=>{citeBtn.textContent=(globalThis.fthI18n?.t?.("Copy citation"))??"Copy citation";},1200);
      },"Copy Catalogue of Life citation");
    }
    const apa=formatApaCitation(r), mla=formatMlaCitation(r);
    if(apa){
      const apaBtn=action(copyItems,"Copy APA",async()=>{
        try{await researchExport.copyPayload({plain:apa},"text");apaBtn.textContent=(globalThis.fthI18n?.t?.("Copied"))??"Copied";}
        catch{apaBtn.textContent=(globalThis.fthI18n?.t?.("Copy unavailable"))??"Copy unavailable";}
        setTimeout(()=>{apaBtn.textContent=(globalThis.fthI18n?.t?.("Copy APA"))??"Copy APA";},1200);
      },"Copy APA citation");
    }
    if(mla){
      const mlaBtn=action(copyItems,"Copy MLA",async()=>{
        try{await researchExport.copyPayload({plain:mla},"text");mlaBtn.textContent=(globalThis.fthI18n?.t?.("Copied"))??"Copied";}
        catch{mlaBtn.textContent=(globalThis.fthI18n?.t?.("Copy unavailable"))??"Copy unavailable";}
        setTimeout(()=>{mlaBtn.textContent=(globalThis.fthI18n?.t?.("Copy MLA"))??"Copy MLA";},1200);
      },"Copy MLA citation");
    }
    const bibtex=formatBibtexCitation(r), ris=formatRisCitation(r);
    if(bibtex){
      const bibBtn=action(copyItems,"Copy BibTeX",async()=>{
        try{await researchExport.copyPayload({plain:bibtex},"text");bibBtn.textContent=(globalThis.fthI18n?.t?.("Copied"))??"Copied";}
        catch{bibBtn.textContent=(globalThis.fthI18n?.t?.("Copy unavailable"))??"Copy unavailable";}
        setTimeout(()=>{bibBtn.textContent=(globalThis.fthI18n?.t?.("Copy BibTeX"))??"Copy BibTeX";},1200);
      },"Copy BibTeX citation");
    }
    if(ris){
      const risBtn=action(copyItems,"Copy RIS",async()=>{
        try{await researchExport.copyPayload({plain:ris},"text");risBtn.textContent=(globalThis.fthI18n?.t?.("Copied"))??"Copied";}
        catch{risBtn.textContent=(globalThis.fthI18n?.t?.("Copy unavailable"))??"Copy unavailable";}
        setTimeout(()=>{risBtn.textContent=(globalThis.fthI18n?.t?.("Copy RIS"))??"Copy RIS";},1200);
      },"Copy RIS citation");
    }
    const embedHtml=bmTarget?formatBasinMapEmbedHtml(bmTarget):"";
    if(embedHtml){
      const embBtn=action(copyItems,"Copy BasinMap embed",async()=>{
        try{
          await researchExport.copyPayload({plain:embedHtml},"text");
          embBtn.textContent=(globalThis.fthI18n?.t?.("Copied"))??"Copied";
        }catch{
          embBtn.textContent=(globalThis.fthI18n?.t?.("Copy unavailable"))??"Copy unavailable";
        }
        setTimeout(()=>{embBtn.textContent=(globalThis.fthI18n?.t?.("Copy BasinMap embed"))??"Copy BasinMap embed";},1200);
      },"Copy iframe embed HTML for BasinMap");
    }
    copyMenuEl.append(copySummary,copyItems);
    actions.append(copyMenuEl);
    if(r.rank!=="species"){
      action(actions,"Browse species",()=>browse(r));
      action(actions,"Filter document",()=>applyFilter(r),"Set the existing document filter to this group");
    }
    if(m?.keys.length){
      action(actions,context?.pdf?"Find in PDF":"Find on page",async()=>{
        try{
          const next=0;await context.jump(r.id,m.keys[next]);occurrences.set(r.id,next);say("Occurrence 1 of "+m.keys.length);
        }catch(e){say(e.message,true);}
      });
      if(m.keys.length>1)for(const step of [-1,1])action(actions,step===1?"Next ›":"‹ Previous",async()=>{
        try{
          const before=occurrences.get(r.id)??(step===1?-1:0);
          const next=(before+step+m.keys.length)%m.keys.length;
          await context.jump(r.id,m.keys[next]);occurrences.set(r.id,next);say("Occurrence "+(next+1)+" of "+m.keys.length);
        }catch(e){say(e.message,true);}
      });
    }
    if(m?.hidden)box.append(make(doc,"p","lookup-note",m.hidden+" mention"+(m.hidden===1?"":"s")+" hidden by document filter"));
    box.append(actions);
    if(r.rank==="genus"&&index?.formerlyPlacedInGenus){
      const renderFormerBox=(genusLabel,former)=>{
        if(!former||former.total<=0)return;
        const det=doc.createElement("details");det.className="former-genus-box";
        const sum=doc.createElement("summary");sum.dataset.noI18n="";
        const tpl=(globalThis.fthI18n?.t?.("Formerly placed in {genus} ({n})"))??"Formerly placed in {genus} ({n})";
        sum.textContent=tpl.replace("{genus}",genusLabel).replace("{n}",String(former.total));
        det.append(sum);
        const listEl=make(doc,"div","former-genus-list");
        const addItem=item=>{
          const row=make(doc,"div","former-genus-item");
          const old=make(doc,"span","former-hist",item.historicalName);old.dataset.noI18n="";
          const arrow=make(doc,"span","synonym-arrow"," → ");arrow.dataset.noI18n="";
          const jumpBtn=make(doc,"button","text-button former-accepted-btn",item.acceptedName);
          jumpBtn.type="button";jumpBtn.dataset.noI18n="";
          jumpBtn.addEventListener("click",()=>{
            if(rank.value!=="all"&&rank.value!=="species"){rank.value="all";syncFilterLabel();}
            input.value=item.acceptedName;schedule(true);input.focus();
          });
          row.append(old,arrow,jumpBtn);
          listEl.append(row);
        };
        let filterEl=null;
        let moreBtn=null;
        let expanded=false;
        const renderItems=()=>{
          listEl.replaceChildren();
          const q=filterEl?filterEl.value.trim().toLowerCase():"";
          if(q){
            const filtered=former.items.filter(it=>(it.historicalName+" "+it.acceptedName).toLowerCase().includes(q));
            if(filtered.length){
              filtered.slice(0,80).forEach(addItem);
            }else{
              const empty=make(doc,"div","former-genus-empty",(globalThis.fthI18n?.t?.("No matching historical names."))??"No matching historical names.");
              empty.dataset.noI18n="";
              listEl.append(empty);
            }
            if(moreBtn)moreBtn.hidden=true;
            return;
          }
          (expanded?former.items:former.items.slice(0,12)).forEach(addItem);
          if(moreBtn)moreBtn.hidden=expanded;
        };
        if(former.total>12){
          filterEl=doc.createElement("input");filterEl.type="search";filterEl.className="former-genus-filter";
          filterEl.dataset.noI18n="";
          const filterHint=(globalThis.fthI18n?.t?.("Filter historical names…"))??"Filter historical names…";
          filterEl.placeholder=filterHint;filterEl.setAttribute("aria-label",filterHint);
          filterEl.addEventListener("input",renderItems);
          det.append(filterEl);
        }
        det.append(listEl);
        if(former.total>12){
          moreBtn=make(doc,"button","secondary former-show-all");moreBtn.type="button";moreBtn.dataset.noI18n="";
          const moreTpl=(globalThis.fthI18n?.t?.("Show all {n}"))??"Show all {n}";
          moreBtn.textContent=moreTpl.replace("{n}",String(former.total));
          moreBtn.addEventListener("click",()=>{expanded=true;renderItems();});
          det.append(moreBtn);
        }
        renderItems();
        box.append(det);
      };
      const aliasGenus=result.matchedName&&result.matchedName.toLowerCase()!==r.name.toLowerCase()?String(result.matchedName).trim():"";
      if(aliasGenus)renderFormerBox(aliasGenus,index.formerlyPlacedInGenus(aliasGenus));
      renderFormerBox(r.name,index.formerlyPlacedInGenus(r.name));
    }
    if(r.rank==="species"&&index?.synonymsFor){
      const syns=index.synonymsFor(r.id);
      if(syns.length){
        const det=doc.createElement("details");det.className="former-genus-box species-synonyms-box";
        const sum=doc.createElement("summary");sum.dataset.noI18n="";
        const tpl=(globalThis.fthI18n?.t?.("Synonyms / Also known as ({n})"))??"Synonyms / Also known as ({n})";
        sum.textContent=tpl.replace("{n}",String(syns.length));
        det.append(sum);
        const listEl=make(doc,"div","former-genus-list");
        const addSyn=syn=>{
          const row=make(doc,"div","former-genus-item synonym-history-row");
          const nm=make(doc,"i","former-hist",syn);nm.dataset.noI18n="";
          const bhl=make(doc,"a","taxon-reference","BHL ↗");
          bhl.href="https://www.biodiversitylibrary.org/name/"+encodeURIComponent(syn.replace(/\s+/g,"_"));
          bhl.target="_blank";bhl.rel="noopener noreferrer";bhl.dataset.noI18n="";
          row.append(nm,bhl);
          listEl.append(row);
        };
        syns.slice(0,10).forEach(addSyn);
        det.append(listEl);
        if(syns.length>10){
          const moreBtn=make(doc,"button","secondary former-show-all");moreBtn.type="button";moreBtn.dataset.noI18n="";
          const moreTpl=(globalThis.fthI18n?.t?.("Show all {n}"))??"Show all {n}";
          moreBtn.textContent=moreTpl.replace("{n}",String(syns.length));
          moreBtn.addEventListener("click",()=>{syns.slice(10).forEach(addSyn);moreBtn.remove();});
          det.append(moreBtn);
        }
        box.append(det);
      }
    }
    box.addEventListener("focusin",()=>setActive(i));
    return box;
  }
  function renderExactPack(query){
    if(!packResults)return {total:0,rows:[]};
    if(packQuery!==query){packQuery=query;packLimit=40;}
    const result=packIndex.lookup(query,{limit:packLimit,supplementalOnly:true});
    packResults.replaceChildren();packResults.hidden=!result.total;
    if(!result.total)return result;
    packResults.append(make(doc,"strong","","Exact reference pack records"));
    if(result.total>1){
      if(result.hasCode)packResults.append(make(doc,"p","lookup-review","Needs review"));
      packResults.append(make(doc,"p","lookup-review","Multiple reference pack candidates. Verify before choosing."));
    }
    const labels={historical:"Historical name",species_code:"Three-letter species code",collection_code:"Collection code",record_id:"Reference pack record ID",community_name:"Community name",col_name:"Accepted name"};
    for(const ref of result.rows){
      const box=make(doc,"div","lookup-card");
      const name=make(doc,"p","species-name scientific",(result.hasCode&&result.total>1?ref.name:ref.col_name||ref.name));name.dataset.noI18n="";box.append(name);
      if(!ref.col_id)box.append(make(doc,"p","lookup-review","Provider-only record — no confirmed CoL mapping."));
      else if(ref.shared_col)box.append(make(doc,"p","lookup-review","Multiple provider records share this CoL species."));
      const meta=make(doc,"p","lookup-note",ref.title+" · "+ref.version+" · "+ref.record_id+" · "+ref.name);meta.dataset.noI18n="";box.append(meta);
      const explanation=make(doc,"p","lookup-note",ref.match_types.map(k=>labels[k]||k).join(" · "));box.append(explanation);
      const links=make(doc,"div","reference-group");
      const aka=ref.pack_id==="aka-kmi-local-review"&&ref.reference_origin==="https://aka.org";
      const a=make(doc,"a","taxon-reference pack-reference"+(aka?" aka-reference":""),ref.title+" ↗");
      a.dataset.noI18n="";a.href=ref.url;a.target="_blank";a.rel="noopener noreferrer";links.append(a);
      if(ref.col_id){const col=make(doc,"a","taxon-reference","CoL ↗");col.href="https://www.catalogueoflife.org/data/taxon/"+encodeURIComponent(ref.col_id);col.target="_blank";col.rel="noopener noreferrer";links.append(col);}
      box.append(links);packResults.append(box);
    }
    if(result.rows.length<result.total){
      packResults.append(make(doc,"p","notice","Showing "+result.rows.length+" of "+result.total+" reference pack candidates"));
      action(packResults,"More pack candidates",()=>{packLimit+=40;renderExactPack(query);});
    }
    return result;
  }
  function render(response,append=false){
    if(!append){clearResults();}
    const start=results.length;results.push(...response.rows);
    for(let i=start;i<results.length;i++)cards.append(card(results[i],i));
    if(results.length&&!append)setActive(0);
    more.hidden=!response.limited;
    renderExactPack(input.value);
    say(response.total?("Showing "+results.length+" of "+response.total+(response.total===1?" result":" results")+(response.suggestionsLimited?" · suggestions limited":"")):"No matching fish names. Covers fishes only (shrimp, snails, frogs, and axolotls are not included).");
  }
  async function run(append=false){
    const token=++revision,query=input.value.trim();
    if(!enabled)return;
    const exactCode=packIndex.lookup(query,{limit:40}).hasCode;
    if(exactCode&&!group){
      clearResults();renderExactPack(query);say("Exact reference pack code lookup");more.disabled=false;return;
    }
    if((!group||query.length>0)&&query.length<3){clearResults();say("Type at least 3 characters to look up a scientific or common name.");return;}
    if(query.length>100){clearResults();say("Use a name of up to 100 characters.");return;}
    if(!append){clearResults();say(index?"Searching…":"Loading local taxonomy…");}
    more.disabled=true;
    try{
      if(!index)await new Promise(r=>setTimeout(r,0));
      const lookup=await ensureIndex();if(token!==revision||!enabled)return;
      const bmMode=bmFilter&&!bmFilterWrap?.hidden?bmFilter.value:"all";
      const response=lookup.search(query,{filters:readFilters(),group:group?.id,mentions,offset:bmMode!=="all"?0:(append?results.length:0),limit:bmMode!=="all"?Math.max(LOOKUP_LIMIT*10,400):LOOKUP_LIMIT});
      if(token!==revision||!enabled)return;
      if(bmMode!=="all"&&basinMapState.doc){
        const filtered=response.rows.filter(row=>matchesBasinMapFilter(basinMapState.doc,row.record,bmMode));
        const start=append?results.length:0;
        const slice=filtered.slice(start,start+LOOKUP_LIMIT);
        render({rows:slice,total:filtered.length,offset:start,limited:start+slice.length<filtered.length,suggestionsLimited:response.suggestionsLimited},append);
      }else{
        render(response,append);
      }
    }catch(e){if(token===revision&&enabled)say(e.message,true);}
    finally{if(token===revision)more.disabled=false;}
  }
  function schedule(immediate=false){
    clearTimeout(timer);revision++;more.disabled=true;
    if(immediate)void run();else timer=setTimeout(()=>run(),65);
  }
  async function refreshContext(){
    if(!enabled||!context?.available)return;
    const epoch=generation,contextToken=++contextRevision;
    const [next,settings]=await Promise.all([context.snapshot(),storage.local.get("taxonFilter").catch(()=>({}))]);
    if(!enabled||epoch!==generation||contextToken!==contextRevision)return;
    const nextMentions=lookupMentions(next,settings.taxonFilter);
    const signature=JSON.stringify([...nextMentions]);
    if(searchState===signature)return;
    searchState=signature;mentions=nextMentions;occurrences.clear();
    if(input.value.trim().length>=3||group)schedule(true);
  }
  async function enable(value,prefill=false){
    if(enabled===value){toggle.checked=value;body.hidden=!value;return;}
    enabled=value;generation++;revision++;clearTimeout(timer);toggle.checked=value;body.hidden=!value;
    if(!value){
      loadController?.abort();loadController=null;index=null;indexPromise=null;input.value="";group=null;groupBar.hidden=true;input.placeholder=(globalThis.fthI18n?.t?.("Search scientific or common names (e.g. lyretail, guppy)…"))??"Search scientific or common names (e.g. lyretail, guppy)…";
      clearResults();mentions.clear();occurrences.clear();searchState=null;rank.value="all";habitat.value="all";threatened.checked=false;if(bmFilter)bmFilter.value="all";filters.hidden=true;filterToggle.setAttribute("aria-expanded","false");syncFilterLabel();return;
    }
    say("Type at least 3 characters to look up a scientific or common name.");
    void refreshContext();
    const epoch=generation;
    if(prefill){
      if(doc.activeElement===doc.body)input.focus();
      const selectionRevision=revision;
      const selection=await Promise.resolve().then(()=>context?.selection?.()).catch(()=>"");
      if(!enabled||generation!==epoch)return;
      const text=selectionLookupText(selection);
      if(text&&!input.value&&selectionRevision===revision){input.value=text;schedule(true);}
      // Do not steal focus if the user already clicked another popup control.
      if(doc.activeElement===doc.body||doc.activeElement===input||doc.activeElement===toggle){input.focus();if(text&&input.value===text)input.select();}
    }else input.focus();
  }
  toggle.addEventListener("change",async()=>{
    const value=toggle.checked;storageRevision++;
    void enable(value);
    try{await storage.local.set({[LOOKUP_SETTING]:value});}
    catch(e){await enable(!value);say(e.message,true);}
  });
  input.addEventListener("input",()=>schedule());
  input.addEventListener("focus",()=>{if(enabled&&!index&&!indexPromise)void ensureIndex().catch(()=>{});},{once:true});
  filterToggle.addEventListener("click",()=>{filters.hidden=!filters.hidden;filterToggle.setAttribute("aria-expanded",String(!filters.hidden));});
  for(const control of [habitat,rank,threatened,bmFilter].filter(Boolean))control.addEventListener("change",()=>{syncFilterLabel();schedule(true);});
  more.addEventListener("click",()=>run(true));
  input.addEventListener("keydown",event=>{
    if(event.key==="Escape"){event.preventDefault();event.stopPropagation();input.value="";schedule(true);return;}
    if(!results.length)return;
    if(event.key==="ArrowDown"||event.key==="ArrowUp"){
      event.preventDefault();setActive(selected+(event.key==="ArrowDown"?1:-1),true);
    }else if(event.key==="Enter"){
      event.preventDefault();cards.children[Math.max(selected,0)]?.querySelector(".lookup-name")?.focus();
    }
  });
  cards.addEventListener("keydown",event=>{
    if(event.key==="Escape"){event.preventDefault();event.stopPropagation();input.focus();input.select();}
  });
  storage.onChanged.addListener((changes,area)=>{
    if(area!=="local")return;
    if(changes[LOOKUP_SETTING]&&!alwaysOn){storageRevision++;void enable(changes[LOOKUP_SETTING].newValue!==false);}
    if(changes.taxonFilter)void refreshContext();
    if(changes[BOOKMARKS_KEY]&&savedToggle)void refreshBookmarks();
    if(changes.tempUnit){
      globalThis.fthTempUnit=changes.tempUnit.newValue==="f"?"f":"c";
      if(results.length)render({rows:[...results],total:results.length,offset:0,limited:!more.hidden},false);
    }
    if((changes[BASINMAP_ENABLED_KEY]||changes[BASINMAP_TARGET_KEY]||changes[BASINMAP_CACHE_KEY])&&bmApi){
      void loadBasinMapState(bmApi).then(bm=>{
        basinMapState=bm;
        if(bmFilterWrap)bmFilterWrap.hidden=!(bm.enabled&&bm.doc);
        if(!(bm.enabled&&bm.doc)&&bmFilter&&bmFilter.value!=="all")bmFilter.value="all";
        syncFilterLabel();
        if(results.length)render({rows:[...results],total:results.length,offset:0,limited:!more.hidden},false);
      }).catch(()=>{});
    }
  });
  const offI18n=globalThis.fthI18n?.onChange?.(()=>{
    syncSavedToggle();
    if(savedPanel&&!savedPanel.hidden)renderSavedPanel();
    if(listPanel&&!listPanel.hidden)renderListPanel();
    if(results.length)render({rows:[...results],total:results.length,offset:0,limited:!more.hidden},false);
  });
  void packClient.start(next=>{
    const had=packIndex.packs.length;
    packIndex=next;
    if(enabled&&(had||next.packs.length)&&(input.value.trim().length>=3||group)){
      // Clear stale secondary links immediately; then rebuild local results.
      clearResults();schedule(true);
    }
  });
  const initialRevision=storageRevision;
  // Always on (no switch): the index still loads only on the first search.
  if(alwaysOn)toggle.closest("label")?.classList.add("lookup-always-on");
  const ready=(alwaysOn?Promise.resolve({[LOOKUP_SETTING]:true}):storage.local.get(LOOKUP_SETTING)).then(value=>{if(initialRevision===storageRevision)return enable(alwaysOn||value[LOOKUP_SETTING]!==false,true);})
    .catch(e=>{say(e.message,true);});
  return {ready,refreshContext,async lookupSelection(value){
    await ready;
    if(typeof value!=="string"||!value.trim()||value.length>180)return;
    await enable(true,false);input.value=value;input.focus();input.select();schedule(true);
  },dispose(){offI18n?.();packClient.dispose();loadController?.abort();clearTimeout(timer);}};
}
