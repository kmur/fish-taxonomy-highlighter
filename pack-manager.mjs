import {PACK_MAX_BYTES,PACK_CHANGE,PackError,parseReferencePack,matchesPackRelease,normalizePackLookup} from "./pack-schema.mjs";
import {getPackStore,loadCorePackRelease,notifyPackChange,notifyRemoteStatus,remoteStamp,REMOTE_CHANGE,PRIMARY_PROVIDER} from "./reference-packs.mjs";
import {SUGGESTED_MANIFEST,remoteManifestURL,remoteOriginPermission,checkRemoteCandidate,remoteState,nextRemoteCheck} from "./pack-remote.mjs";

const el=(doc,tag,text,cls)=>{const node=doc.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;};
const raw=(doc,tag,value,cls)=>{const node=el(doc,tag,value,cls);node.dataset.noI18n="";return node;};
const localFetch=async path=>{const r=await fetch(chrome.runtime.getURL(path));if(!r.ok)throw new PackError("Local taxonomy is unavailable.");return r;};
// Local import remains independent. Remote downloads are available only
// following an explicit source URL, user gesture, permission and pack review.
export function mountPackManager(root,{store=getPackStore(),storage=chrome.storage,release=loadCorePackRelease,
  loadSource=async()=> (await localFetch("data/fish.json")).json(),
  loadDemo=async()=> (await localFetch("data/reference-pack-demo.json")).text(),
  loadCodeDemo=async()=> (await localFetch("data/reference-pack-code-demo.json")).text(),
  notify=()=>notifyPackChange(storage),notifyRemote=()=>notifyRemoteStatus(storage),
  permissions=globalThis.chrome?.permissions,remoteRequest=globalThis.fetch}={}){
  const doc=root.ownerDocument,button=(caption,fn,cls="")=>{const b=el(doc,"button",caption,cls);b.type="button";b.addEventListener("click",fn);return b;};
  const explanation=el(doc,"p","Install optional local reference packs. Catalogue of Life remains the taxonomic authority.","notice");
  const top=el(doc,"div",undefined,"actions"),file=el(doc,"input");file.type="file";file.accept=".json,application/json";file.hidden=true;
  const importButton=button("Import local JSON…",()=>file.click()),demo=button("Load sample pack",()=>void reviewDemo(loadDemo)),codeDemo=button("Load code sample pack",()=>void reviewDemo(loadCodeDemo));
  // Sample packs are for trying the feature out; kept out of the way.
  const samples=el(doc,"details",undefined,"pack-samples");samples.append(el(doc,"summary","Testing and samples"),demo,codeDemo);
  top.append(importButton,file);
  const status=el(doc,"p","","notice");status.setAttribute("role","status");status.setAttribute("aria-live","polite");
  const review=el(doc,"section",undefined,"pack-review");review.hidden=true;
  const collection=el(doc,"div",undefined,"pack-list");
  const remote=el(doc,"details",undefined,"pack-remote settings-card");
  remote.append(el(doc,"summary","Download reference pack"),el(doc,"p","Optional HTTPS data source. No downloads occur until you choose a source. Cloud hosting must be configured separately.","notice"));
  const urlLabel=el(doc,"label","Manifest URL"),urlInput=el(doc,"input");urlInput.type="url";urlInput.placeholder=SUGGESTED_MANIFEST;urlInput.autocomplete="off";urlInput.spellcheck=false;urlInput.className="remote-manifest-url";urlLabel.append(urlInput);
  const download=button("Download and review",()=>void reviewRemote(urlInput.value.trim()),"primary");
  remote.append(urlLabel,download,el(doc,"p","Only the approved download host receives requests. Pack data remains usable offline.","notice"));
  root.replaceChildren(explanation,top,remote,samples,status,review,collection);
  let pending=null,busy=false,generation=0,listRevision=0,disposed=false;
  const say=(message,error=false,detail="")=>{
    status.replaceChildren(el(doc,"span",message));if(detail)status.append(" ",raw(doc,"span",detail));
    status.classList.toggle("error",error);
  };
  const error=e=>say(e instanceof PackError?e.code:"Local pack operation failed.",true,e instanceof PackError?e.detail:"");
  function setBusy(value){
    busy=value;importButton.disabled=value;demo.disabled=value;codeDemo.disabled=value;download.disabled=value;urlInput.disabled=value;
    for(const b of collection.querySelectorAll("button,input"))b.disabled=value||b.dataset.incompatible==="1";
    for(const b of review.querySelectorAll("button"))b.disabled=value;
  }
  function field(parent,key,value){
    const p=el(doc,"p",undefined,"pack-field");p.append(el(doc,"strong",key),doc.createTextNode(": "),raw(doc,"span",String(value)));parent.append(p);
  }
  function info(parent,m){
    field(parent,"Pack version",m.version);
    field(parent,"Updated",m.updated_at);
    field(parent,"Records",m.record_count);
    const coverage=m.coverage??(m.schema_version===2&&m.records?{
      mapped:m.records.filter(r=>r.col_id).length,unmapped:m.records.filter(r=>!r.col_id).length,
      distinct_col:new Set(m.records.map(r=>r.col_id).filter(Boolean)).size,
      historical:m.records.reduce((n,r)=>n+r.historical_names.length,0),
      species_codes:m.records.reduce((n,r)=>n+r.species_codes.length,0),
      collection_codes:m.records.reduce((n,r)=>n+r.collection_codes.length,0)
    }:null);
    if(coverage){
      field(parent,"CoL-mapped records",coverage.mapped);field(parent,"Provider-only records",coverage.unmapped);
      field(parent,"Distinct CoL species",coverage.distinct_col);
      if(coverage.shared_col!==undefined)field(parent,"Records sharing a CoL species",coverage.shared_col);
      field(parent,"Historical names",coverage.historical);field(parent,"Species code entries",coverage.species_codes);field(parent,"Collection code entries",coverage.collection_codes);
    }
    field(parent,"Taxonomy release",m.col_release);
    field(parent,"Reference origin",m.reference_origin);
    field(parent,"License",m.license);
    field(parent,"Attribution",m.attribution);
  }
  function closeReview(){pending=null;review.hidden=true;review.replaceChildren();}
  async function runMutation(work,message,{statusOnly=false}={}){
    if(busy)return;
    setBusy(true);
    try{
      await work();closeReview();
      try{await (statusOnly?notifyRemote():notify());say(message);}catch{say("Pack saved. Reopen other panels to refresh.",false);}
      await refresh();
    }catch(e){error(e);await refresh();}
    finally{setBusy(false);}
  }
  function showReview(pack,existing,remoteConfig=null){
    pending={pack,expectedVersion:existing?.version??null,expectedStamp:remoteStamp(existing),remoteConfig};
    review.hidden=false;
    review.append(el(doc,"h3","Review reference pack"),raw(doc,"strong",pack.title),el(doc,"p","Only install packs you are authorized to use. The listed links are supplied by the pack, not verified by the extension.","notice"));
    info(review,pack);
    if(remoteConfig){
      const manifest=remoteConfig.manifest;
      field(review,"Publisher",manifest.publisher.name);field(review,"Publisher website",manifest.publisher.url);
      field(review,"Manifest URL",remoteConfig.manifest_url);field(review,"Release sequence",manifest.sequence);
      field(review,"SHA-256",manifest.sha256);field(review,"Download bytes",manifest.byte_count);
      review.append(el(doc,"p","Checksum verified. Confirm that you trust the publisher and are authorized to use this data.","notice"));
      if(existing)review.append(el(doc,"p","This update preserves your activation and lookup settings. One previous version is kept for rollback.","notice"));
    }else if(existing)review.append(el(doc,"p","This replaces the installed version and leaves the pack disabled until you enable it.","notice"));
    const actions=el(doc,"div",undefined,"actions");
    actions.append(button(remoteConfig?(existing?"Install reviewed update":"Install download (disabled)"):(existing?"Replace pack (disabled)":"Install pack (disabled)"),()=>{
      const p=pending;if(!p)return;
      void runMutation(async()=>{
        if(p.remoteConfig){
          // Permission may have been revoked while the review was open.
          if(!await permissions?.contains({origins:[remoteOriginPermission(p.remoteConfig.manifest_url)]}))throw new PackError("Download site access is not granted.");
          await store.installRemote(p.pack,p.remoteConfig,p.expectedStamp);
        }else await store.install(p.pack,p.expectedVersion);
      },remoteConfig?(existing?"Remote pack updated.":"Pack installed. Enable it to use its references."):"Pack installed. Enable it to use its references.");
    },"primary"),button("Cancel",()=>{closeReview();say("");}));review.append(actions);
    say("Pack validated. Review before installing.");
  }
  async function prepare(text){
    if(busy)return;
    const token=++generation;closeReview();setBusy(true);say("Validating local pack…");
    try{
      const source=await loadSource(),pack=parseReferencePack(text,source);
      const existing=await store.getMetadata(pack.pack_id);
      if(!disposed&&token===generation)showReview(pack,existing);
    }catch(e){if(token===generation)error(e);}
    finally{if(token===generation)setBusy(false);}
  }
  // The permission request is invoked directly from the click handler,
  // without any asynchronous work before requesting permission.
  async function reviewRemote(input,expectedId=null){
    if(busy)return;
    let url,prompt;
    try{
      url=remoteManifestURL(input);
      if(!permissions?.request)throw new PackError("Download site access is not granted.");
      prompt=permissions.request({origins:[remoteOriginPermission(url)]});
    }catch(e){error(e);return;}
    const token=++generation;closeReview();setBusy(true);say("Checking remote pack…");
    let checkedMeta=null;
    try{
      if(!await prompt)throw new PackError("Download site access is not granted.");
      if(expectedId)checkedMeta=await store.getMetadata(expectedId);
      const result=await checkRemoteCandidate(url,{store,release,loadSource,request:remoteRequest,expectedId,canAccess:source=>permissions.contains({origins:[remoteOriginPermission(source)]})});
      if(disposed||token!==generation)return;
      if(result.current){
        const now=Date.now();
        await store.setRemoteStatus(result.meta.pack_id,remoteStamp(result.meta),{last_checked_at:now,next_check_at:nextRemoteCheck({now}),status:"Remote pack is up to date."});
        await notifyRemote();say("Remote pack is up to date.");await refresh();return;
      }
      // A different source or publisher must never silently inherit auto-update consent.
      const prior=result.meta?.remote,manifest=result.manifest;
      const keepAuto=prior?.auto===true&&prior.manifest_url===url&&prior.manifest.publisher.name===manifest.publisher.name&&
        prior.manifest.publisher.url===manifest.publisher.url&&prior.manifest.pack.license===manifest.pack.license&&prior.manifest.pack.reference_origin===manifest.pack.reference_origin;
      showReview(result.pack,result.meta,remoteState(url,manifest,keepAuto));
    }catch(e){
      if(token===generation){
        error(e);
        if(checkedMeta?.remote?.manifest_url===url){
          const now=Date.now();
          try{
            await store.setRemoteStatus(checkedMeta.pack_id,remoteStamp(checkedMeta),{last_checked_at:now,next_check_at:nextRemoteCheck({now,retry:true}),status:e instanceof PackError?e.code:"Remote pack download unavailable."});
            await notifyRemote();await refresh();
          }catch{/* Concurrent change or removal: leave newer state intact. */}
        }
      }
    }
    finally{if(token===generation)setBusy(false);}
  }
  function toggleAuto(meta,reauthorize=false){
    if(busy)return;
    const prior=meta.remote,expected=remoteStamp(meta),auto=reauthorize||!prior.auto;
    if(!auto){void runMutation(()=>store.setRemoteAuto(meta.pack_id,expected,false,prior.next_check_at),"Automatic updates paused.",{statusOnly:true});return;}
    let prompt;
    try{
      if(!permissions?.request)throw new PackError("Download site access is not granted.");
      prompt=permissions.request({permissions:["alarms"],origins:[remoteOriginPermission(prior.manifest_url)]});
    }catch(e){error(e);return;}
    void runMutation(async()=>{
      if(!await prompt)throw new PackError("Download site access is not granted.");
      await store.setRemoteAuto(meta.pack_id,expected,true,nextRemoteCheck());
    },"Automatic updates enabled.",{statusOnly:true});
  }
  async function reviewDemo(loader){
    if(busy)return;
    try{await prepare(await loader());}catch(e){error(e);}
  }
  file.addEventListener("change",async()=>{
    const f=file.files?.[0];file.value="";
    if(!f||busy)return;
    if(f.size>PACK_MAX_BYTES){closeReview();say("Pack exceeds the size limit.",true);return;}
    try{await prepare(await f.text());}catch(e){error(e);}
  });
  async function refresh(){
    const token=++listRevision;
    if(!store.available){collection.replaceChildren(el(doc,"p","Local pack storage is unavailable.","notice"));importButton.disabled=true;demo.disabled=true;codeDemo.disabled=true;download.disabled=true;return;}
    try{
      const entries=await store.list();
      const pref=(await storage.local?.get?.(PRIMARY_PROVIDER))?.[PRIMARY_PROVIDER]||"col";
      let alarmGranted=true;
      if(entries.some(m=>m.remote?.auto)&&permissions?.contains)alarmGranted=await permissions.contains({permissions:["alarms"]}).catch(()=>false);
      if(disposed||token!==listRevision)return;
      let core=null;if(entries.length)core=await release();
      if(disposed||token!==listRevision)return;
      collection.replaceChildren();
      if(!entries.length)collection.append(el(doc,"p","No reference packs installed.","notice"));
      for(const m of entries.sort((a,b)=>a.title.localeCompare(b.title))){
        const card=el(doc,"article",undefined,"pack-card settings-card");
        const heading=el(doc,"div",undefined,"setting-label");heading.append(raw(doc,"strong",m.title),raw(doc,"span",m.version));card.append(heading);
        const compatible=matchesPackRelease(m,core),active=compatible&&m.enabled===true;
        card.append(el(doc,"p",!compatible?"Incompatible taxonomy release":active?"Pack enabled":"Pack disabled","notice"));
        const details=el(doc,"details");details.append(el(doc,"summary","Pack details"));info(details,m);card.append(details);
        if(m.schema_version===2){
          const options=normalizePackLookup(m.lookup_options);
          const controls=el(doc,"div",undefined,"pack-code-options");
          controls.append(el(doc,"p","Exact Quick Lookup options","notice"));
          for(const [key,label,count] of [["historical","Historical names",m.coverage?.historical],["speciesCodes","Three-letter species codes",m.coverage?.species_codes],["collectionCodes","Collection codes",m.coverage?.collection_codes]]){
            const input=el(doc,"input");input.type="checkbox";input.checked=options[key];
            // Empty source columns are intentionally not presented as usable.
            if(!compatible||!count){input.disabled=true;input.dataset.incompatible="1";}
            input.addEventListener("change",()=>void runMutation(()=>store.setLookupOptions(m.pack_id,{...options,[key]:input.checked}),"Reference pack lookup options updated."));
            const row=el(doc,"label",undefined,"setting-check");row.append(input,doc.createTextNode(" "),el(doc,"span",label));controls.append(row);
          }
          if(compatible&&!m.coverage?.species_codes)controls.append(el(doc,"p","This pack has no three-letter species codes. Import a pack version that includes them to use codes.","notice"));
          controls.append(el(doc,"p","Codes must be in capitals. On webpages a code is only marked next to its own species name.","notice"));card.append(controls);
        }
        if(m.remote){
          const source=el(doc,"details",undefined,"pack-download-details");source.append(el(doc,"summary","Download and update details"));
          field(source,"Publisher",m.remote.manifest.publisher.name);field(source,"Manifest URL",m.remote.manifest_url);
          field(source,"Release sequence",m.remote.manifest.sequence);field(source,"SHA-256",m.remote.manifest.sha256);
          field(source,"Last checked",new Date(m.remote.last_checked_at).toLocaleString());
          if(m.remote.auto&&active)field(source,"Next check (approximate)",new Date(m.remote.next_check_at).toLocaleString());
          source.append(el(doc,"p",m.remote.status||"","notice"),el(doc,"p",m.remote.auto?(alarmGranted?(active?"Automatic updates enabled.":"Automatic updates wait until the pack is enabled."):"Automatic updates need scheduling permission."):"Automatic updates paused.","notice"));
          const tools=el(doc,"div",undefined,"actions");
          tools.append(button("Check now",()=>void reviewRemote(m.remote.manifest_url,m.pack_id)),
            button(m.remote.auto?"Pause automatic updates":"Enable automatic updates",()=>toggleAuto(m)),
            button("Disconnect download source",()=>void runMutation(()=>store.disconnectRemote(m.pack_id,remoteStamp(m)),"Download source disconnected. Local pack retained.",{statusOnly:true})));
          if(m.remote.auto&&!alarmGranted)tools.append(button("Reauthorize automatic updates",()=>toggleAuto(m,true)));
          source.append(tools);card.append(source);
        }
        if(m.has_backup){
          const rollback=el(doc,"div",undefined,"actions");
          rollback.append(button("Restore previous pack",()=>{
            if(rollback.querySelector(".confirm-rollback"))return;
            rollback.append(button("Confirm restore",()=>void runMutation(()=>store.rollbackRemote(m.pack_id,remoteStamp(m)),"Previous pack restored."),"confirm-rollback"),button("Cancel",()=>void refresh()));
          }));card.append(rollback);
        }
        const actions=el(doc,"div",undefined,"actions");
        const official=m.pack_id==="aka-kmi-local-review"&&m.reference_origin==="https://aka.org";
        const choose=el(doc,"input");choose.type="checkbox";choose.checked=official;
        if(!active&&compatible){
          const row=el(doc,"label",undefined,"setting-check");row.append(choose,doc.createTextNode(" "),el(doc,"span","Use this pack as my primary reference"));card.append(row);
        }
        const toggle=button(active?"Disable pack":"Enable pack",()=>void runMutation(async()=>{
          await store.setEnabled(m.pack_id,!active,core);
          if(!active&&choose.checked)await storage.local.set({[PRIMARY_PROVIDER]:m.pack_id});
          if(active&&pref===m.pack_id)await storage.local.set({[PRIMARY_PROVIDER]:"col"});
        },active?"Reference pack disabled.":"Reference pack enabled."),active?"":"primary");
        if(!compatible){toggle.dataset.incompatible="1";toggle.disabled=true;}
        if(active){
          if(pref===m.pack_id)actions.append(button("Use Catalogue of Life as primary",()=>void runMutation(()=>storage.local.set({[PRIMARY_PROVIDER]:"col"}),"Primary reference updated.")));
          else actions.append(button("Use as primary reference",()=>void runMutation(()=>storage.local.set({[PRIMARY_PROVIDER]:m.pack_id}),"Primary reference updated.")));
        }
        actions.append(toggle,button("Remove pack",()=>{
          // Inline confirmation; never deletes automatically.
          if(actions.querySelector(".pack-confirm-remove"))return;
          actions.append(button("Confirm removal",()=>void runMutation(async()=>{await store.remove(m.pack_id);if(pref===m.pack_id)await storage.local.set({[PRIMARY_PROVIDER]:"col"});},"Reference pack removed."),"pack-confirm-remove danger"),button("Cancel",()=>void refresh()));
        },"pack-remove"));card.append(actions);collection.append(card);
      }
      setBusy(busy);
    }catch(e){if(token===listRevision)error(e);}
  }
  const changed=(changes,area)=>{if(area==="local"&&(changes[PACK_CHANGE]||changes[PRIMARY_PROVIDER]||changes[REMOTE_CHANGE]))void refresh();};
  storage?.onChanged?.addListener(changed);
  const ready=refresh();
  return {ready,refresh,dispose(){disposed=true;generation++;listRevision++;storage?.onChanged?.removeListener?.(changed);}};
}
