// Hand a local PDF chosen in the side panel to the PDF reader tab without
// opening it in Chrome first. The bytes go through the extension's own
// IndexedDB (never leave the computer) and are deleted when the reader takes
// them; anything not collected within 10 minutes is purged.
const DB="fth-local-handoff",STORE="files",TTL=10*60*1000;
function open(idb=globalThis.indexedDB){
  return new Promise((resolve,reject)=>{
    const request=idb.open(DB,1);
    request.onupgradeneeded=()=>request.result.createObjectStore(STORE);
    request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
  });
}
const done=tx=>new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onerror=tx.onabort=()=>reject(tx.error);});
export async function putLocalPdf({name,bytes},{idb,now=Date.now()}={}){
  const db=await open(idb),id=now.toString(36)+Math.random().toString(36).slice(2,10);
  const tx=db.transaction(STORE,"readwrite"),store=tx.objectStore(STORE);
  const keys=await new Promise(r=>{const q=store.getAllKeys();q.onsuccess=()=>r(q.result);q.onerror=()=>r([]);});
  for(const key of keys)if(now-parseInt(String(key).slice(0,8),36)>TTL)store.delete(key);
  store.put({name:String(name||"document.pdf").slice(0,240),bytes,at:now},id);
  await done(tx);db.close();return id;
}
export async function takeLocalPdf(id,{idb}={}){
  if(!/^[a-z0-9]{8,24}$/.test(String(id||"")))return null;
  const db=await open(idb),tx=db.transaction(STORE,"readwrite"),store=tx.objectStore(STORE);
  const value=await new Promise(r=>{const q=store.get(id);q.onsuccess=()=>r(q.result||null);q.onerror=()=>r(null);});
  store.delete(id);await done(tx);db.close();
  return value&&value.bytes?value:null;
}
