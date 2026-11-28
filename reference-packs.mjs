import {PACK_CHANGE,PACK_MAX_INSTALLED,PackError,packMetadata,buildPackIndex,emptyPackIndex,matchesPackRelease,normalizePackLookup} from "./pack-schema.mjs";

export const PRIMARY_PROVIDER="referencePrimaryProvider";
export const REMOTE_CHANGE="referenceRemoteRevision";
const revisionToken=()=>globalThis.crypto?.randomUUID?.()??String(Date.now())+Math.random();
export const remoteStamp=meta=>meta?JSON.stringify([meta.pack_id,meta.version,meta.installed_at,meta.remote?.revision??null]):null;
function ensureRemoteStamp(meta,expected,requireActive=false){
  if(remoteStamp(meta)!==expected||requireActive&&(!meta?.enabled||!meta.remote?.auto))throw new PackError("Installed pack changed. Review the file again.");
}
export async function notifyRemoteStatus(storage=chrome.storage){
  await storage.local.set({[REMOTE_CHANGE]:revisionToken()});
}
const DB_NAME="fth-reference-packs-v1";
let dbPromise,releasePromise;
// metadata is separate from payloads so disabled packs are never loaded by
// a normal lookup or sidebar render. Both are committed in one transaction.
export function createPackStore(factory=globalThis.indexedDB){
  let connection;
  const db=()=>{
    if(!factory)return Promise.reject(new PackError("Local pack storage is unavailable."));
    if(!connection)connection=new Promise((resolve,reject)=>{
      const request=factory.open(DB_NAME,2);
      request.onupgradeneeded=()=>{
        const d=request.result;
        for(const name of ["metadata","payloads","backups"])if(!d.objectStoreNames.contains(name))d.createObjectStore(name,{keyPath:"pack_id"});
      };
      request.onerror=()=>reject(new PackError("Local pack storage is unavailable."));
      request.onblocked=()=>reject(new PackError("Local pack storage is unavailable."));
      request.onsuccess=()=>{
        const d=request.result;d.onversionchange=()=>{d.close();connection=null;};resolve(d);
      };
    }).catch(error=>{connection=null;throw error;});
    return connection;
  };
  const requestResult=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
  async function transact(names,mode,work){
    const d=await db(),tx=d.transaction(names,mode);
    const complete=new Promise((resolve,reject)=>{
      tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error||new PackError("Local pack storage is unavailable."));tx.onerror=()=>{};
    });
    // Attach a handler immediately; failures in work must not produce an
    // unhandled rejection. A transaction is committed only on completion.
    complete.catch(()=>{});
    try{const value=await work(tx);await complete;return value;}
    catch(error){try{tx.abort();}catch{}await complete.catch(()=>{});throw error;}
  }
  return {
    available:Boolean(factory),
    list:()=>transact(["metadata"],"readonly",tx=>requestResult(tx.objectStore("metadata").getAll())),
    active:core=>transact(["metadata","payloads"],"readonly",async tx=>{
      const entries=await requestResult(tx.objectStore("metadata").getAll());
      const eligible=entries.filter(m=>m.enabled===true&&matchesPackRelease(m,core));
      const payload=tx.objectStore("payloads");
      // Enqueue every read in the same transaction before yielding again.
      const packs=await Promise.all(eligible.map(async m=>{
        const p=await requestResult(payload.get(m.pack_id));
        return p?{...p,lookup_options:normalizePackLookup(m.lookup_options)}:null;
      }));
      return packs.filter(Boolean);
    }),
    getMetadata:id=>transact(["metadata"],"readonly",tx=>requestResult(tx.objectStore("metadata").get(id))),
    install:(pack,expectedVersion=null)=>transact(["metadata","payloads","backups"],"readwrite",async tx=>{
      const meta=tx.objectStore("metadata");
      const prior=await requestResult(meta.get(pack.pack_id));
      // Guard against another window replacing during the review.
      if((prior?.version??null)!==expectedVersion)throw new PackError("Installed pack changed. Review the file again.");
      const count=await requestResult(meta.count());
      if(!prior&&count>=PACK_MAX_INSTALLED)throw new PackError("Too many installed reference packs.");
      const metadata={...packMetadata(pack,false),installed_at:new Date().toISOString()};
      await Promise.all([requestResult(meta.put(metadata)),requestResult(tx.objectStore("payloads").put(pack)),requestResult(tx.objectStore("backups").delete(pack.pack_id))]);
      return metadata;
    }),
    // Downloaded and validated data replace atomically, with one rollback
    // snapshot. Never discard an installed pack before all checks succeed.
    installRemote:(pack,remote,expected=null,{requireActive=false}={})=>transact(["metadata","payloads","backups"],"readwrite",async tx=>{
      const meta=tx.objectStore("metadata"),payload=tx.objectStore("payloads"),backups=tx.objectStore("backups");
      const prior=await requestResult(meta.get(pack.pack_id));ensureRemoteStamp(prior,expected,requireActive);
      if(!prior&&(await requestResult(meta.count()))>=PACK_MAX_INSTALLED)throw new PackError("Too many installed reference packs.");
      if(prior){
        const previous=await requestResult(payload.get(pack.pack_id));
        if(!previous)throw new PackError("Local pack storage is unavailable.");
        await requestResult(backups.put({pack_id:pack.pack_id,metadata:prior,payload:previous}));
      }
      const metadata={...packMetadata(pack,prior?.enabled===true),installed_at:new Date().toISOString(),
        remote:{...remote,revision:revisionToken()},has_backup:Boolean(prior)};
      if(pack.schema_version===2)metadata.lookup_options=normalizePackLookup(prior?.lookup_options);
      await Promise.all([requestResult(meta.put(metadata)),requestResult(payload.put(pack))]);return metadata;
    }),
    setRemoteStatus:(id,expected,status,{requireActive=false}={})=>transact(["metadata"],"readwrite",async tx=>{
      const store=tx.objectStore("metadata"),meta=await requestResult(store.get(id));ensureRemoteStamp(meta,expected,requireActive);
      if(!meta?.remote)throw new PackError("Reference pack is no longer installed.");
      const updated={...meta,remote:{...meta.remote,last_checked_at:status.last_checked_at,next_check_at:status.next_check_at,status:status.status}};
      await requestResult(store.put(updated));return updated;
    }),
    setRemoteAuto:(id,expected,auto,nextCheck)=>transact(["metadata"],"readwrite",async tx=>{
      const store=tx.objectStore("metadata"),meta=await requestResult(store.get(id));ensureRemoteStamp(meta,expected);
      if(!meta?.remote)throw new PackError("Reference pack is no longer installed.");
      const updated={...meta,remote:{...meta.remote,auto:Boolean(auto),next_check_at:nextCheck,revision:revisionToken()}};
      await requestResult(store.put(updated));return updated;
    }),
    disconnectRemote:(id,expected)=>transact(["metadata"],"readwrite",async tx=>{
      const store=tx.objectStore("metadata"),meta=await requestResult(store.get(id));ensureRemoteStamp(meta,expected);
      if(!meta)throw new PackError("Reference pack is no longer installed.");
      const {remote,...updated}=meta;await requestResult(store.put(updated));return updated;
    }),
    rollbackRemote:(id,expected)=>transact(["metadata","payloads","backups"],"readwrite",async tx=>{
      const store=tx.objectStore("metadata"),payload=tx.objectStore("payloads"),backups=tx.objectStore("backups");
      const prior=await requestResult(store.get(id));ensureRemoteStamp(prior,expected);
      const backup=await requestResult(backups.get(id));
      if(!backup?.payload||!backup.metadata)throw new PackError("No previous reference pack is available.");
      const restored={...backup.metadata,enabled:prior.enabled===true,has_backup:false,installed_at:new Date().toISOString()};
      if(restored.schema_version===2)restored.lookup_options=normalizePackLookup(prior.lookup_options);
      // A rollback is a deliberate user action. Automatic updates stay paused.
      if(restored.remote)restored.remote={...restored.remote,auto:false,revision:revisionToken(),status:"Previous pack restored."};
      await Promise.all([requestResult(store.put(restored)),requestResult(payload.put(backup.payload)),requestResult(backups.delete(id))]);return restored;
    }),
    setEnabled:(id,enabled,core)=>transact(["metadata"],"readwrite",async tx=>{
      const store=tx.objectStore("metadata"),meta=await requestResult(store.get(id));
      if(!meta)throw new PackError("Reference pack is no longer installed.");
      if(enabled&&!matchesPackRelease(meta,core))throw new PackError("Pack does not match this Catalogue of Life release.");
      const updated={...meta,enabled:Boolean(enabled)};
      if(meta.remote)updated.remote={...meta.remote,revision:revisionToken()};
      await requestResult(store.put(updated));return updated;
    }),
    setLookupOptions:(id,options)=>transact(["metadata"],"readwrite",async tx=>{
      const store=tx.objectStore("metadata"),meta=await requestResult(store.get(id));
      if(!meta||meta.schema_version!==2)throw new PackError("Reference pack is no longer installed.");
      const updated={...meta,lookup_options:normalizePackLookup(options)};
      await requestResult(store.put(updated));return updated;
    }),
    remove:id=>transact(["metadata","payloads","backups"],"readwrite",tx=>Promise.all([
      requestResult(tx.objectStore("metadata").delete(id)),requestResult(tx.objectStore("payloads").delete(id)),requestResult(tx.objectStore("backups").delete(id))]))
  };
}
export const getPackStore=()=>dbPromise??=(createPackStore());
export async function loadCorePackRelease(){
  if(!releasePromise)releasePromise=fetch(chrome.runtime.getURL("DATA_SOURCES.json")).then(r=>{if(!r.ok)throw new PackError("Local taxonomy is unavailable.");return r.json();}).then(data=>{
    const col=data.sources.find(s=>s.key==="col");if(!col)throw new PackError("Local taxonomy is unavailable.");
    return {release:col.version,dataset:String(col.dataset)};
  }).catch(error=>{releasePromise=null;throw error;});
  return releasePromise;
}
export async function notifyPackChange(storage=chrome.storage){
  // Only a small local invalidation token and manifest metadata are mirrored.
  // IndexedDB remains the authoritative transaction for settings and payload.
  const metadata=await getPackStore().list();
  await storage.local.set({[PACK_CHANGE]:globalThis.crypto?.randomUUID?.()??String(Date.now())+Math.random(),
    referencePackMetadata:metadata.map(m=>({pack_id:m.pack_id,title:m.title,version:m.version,enabled:m.enabled,record_count:m.record_count,col_release:m.col_release,col_dataset:m.col_dataset,lookup_options:normalizePackLookup(m.lookup_options)}))});
}
export function createPackClient({store=getPackStore(),storage=globalThis.chrome?.storage,release=loadCorePackRelease}={}){
  let revision=0,index=emptyPackIndex(),onUpdate=()=>{},started=false;
  async function refresh(){
    const token=++revision;
    if(!store.available)return index;
    try{
      const meta=await store.list();
      if(token!==revision)return index;
      // No payload parse/index construction or release fetch if all disabled.
      if(!meta.some(m=>m.enabled===true)){
        index=emptyPackIndex();onUpdate(index);return index;
      }
      const core=await release(),packs=await store.active(core);
      const pref=await storage?.local?.get?.(PRIMARY_PROVIDER);
      if(token!==revision)return index;
      index=buildPackIndex(packs,core,pref?.[PRIMARY_PROVIDER]);onUpdate(index);
    }catch{
      if(token===revision){index=emptyPackIndex();onUpdate(index);}
    }
    return index;
  }
  const changed=(changes,area)=>{
    if(area==="local"&&(changes[PACK_CHANGE]||changes[PRIMARY_PROVIDER])){
      // Immediately remove stale optional links before loading the new state.
      revision++;index=emptyPackIndex();onUpdate(index);void refresh();
    }
  };
  return {
    start(callback){onUpdate=callback;if(!started){started=true;storage?.onChanged?.addListener(changed);}return refresh();},
    refresh,
    get index(){return index;},
    dispose(){revision++;storage?.onChanged?.removeListener?.(changed);started=false;onUpdate=()=>{};},
  };
}
// Pure DOM rendering; external URLs are shown only after locally validated
// data import/activation. No HTML interpolation or fetch is involved.
export function appendPackReferences(container,record,index){
  const references=index?.referencesFor(record)||[];
  if(references.some(r=>r.shared_col)){
    const note=container.ownerDocument.createElement("span");note.className="pack-community-name lookup-review";
    note.textContent="Multiple provider records share this CoL species.";container.append(note);
  }
  for(const ref of references){
    const a=container.ownerDocument.createElement("a");
    a.className="taxon-reference pack-reference";
    a.textContent=(ref.shared_col?ref.title+" · "+ref.name:ref.title)+" ↗";a.dataset.noI18n="";a.dataset.packId=ref.pack_id;
    a.href=ref.url;a.target="_blank";a.rel="noopener noreferrer";
    a.title=ref.title+" · "+ref.version+" · "+ref.name+" · "+ref.record_id;
    if(ref.shared_col)a.classList.add("pack-shared-reference");
    container.append(a);
    if(ref.name!==ref.col_name&&!ref.shared_col){const label=container.ownerDocument.createElement("span");label.className="pack-community-name";label.dataset.noI18n="";label.textContent=ref.name+" ("+ref.title+")";container.append(label);}
  }
  return references.length;
}
