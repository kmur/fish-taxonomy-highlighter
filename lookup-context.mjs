import {normalizeFilter,isVisibleHit} from "./taxonomy.mjs";
import {selectionLookupText} from "./quick-lookup.mjs";

// Only collect a short, explicitly selected text fragment. Do not scan
// or inject persistent helpers on the website.
export function readSelectedText() {
  const selection=window.getSelection();
  if(!selection||selection.isCollapsed||selection.rangeCount!==1)return "";
  let text="";
  for(let i=0;i<selection.rangeCount;i++){
    const fragment=selection.getRangeAt(i).cloneContents();
    fragment.querySelectorAll("[data-fth-managed-badge],[data-fth-badge],[data-fth-preview],.pdf-badge,.pdf-mark").forEach(node=>node.remove());
    text+=fragment.textContent||"";
  }
  if(!text)text=selection.toString();
  text=text.trim();
  return text.length<=60&&!/[\r\n]/.test(text)&&!/[\r\n]/.test(selection.toString().trim())?text:"";
}

export function lookupMentions(snapshot,rawFilter) {
  const entries=new Map(),filter=normalizeFilter(rawFilter);
  for(const hit of snapshot?.hits||[]){
    // Ambiguous/provisional hits belong to review, not confirmed presence.
    if(hit.uncertain||hit.ids.length!==1)continue;
    const record=snapshot.records?.[hit.ids[0]];
    if(!record||record.provisional)continue;
    const visible=isVisibleHit(hit,filter,snapshot.records);
    for(const ancestor of record.lineage||[{id:record.id}]){
      if(!entries.has(ancestor.id))entries.set(ancestor.id,{count:0,keys:[],hidden:0});
      const e=entries.get(ancestor.id);
      e.count++;
      if(visible&&hit.key)e.keys.push(hit.key);
      else e.hidden++;
    }
  }
  return entries;
}

export function createLookupContext(tab,api=chrome) {
  const pdf=Boolean(tab?.url&&tab.url.split(/[?#]/)[0]===api.runtime.getURL("pdf.html"));
  const web=/^https?:\/\//i.test(tab?.url||"");
  const available=tab?.id!=null&&(pdf||web);
  function pdfMessage(command,fields={}){
    return api.runtime.sendMessage({type:"lookup-pdf-context",tabId:tab.id,command,...fields});
  }
  async function snapshot(){
    if(!available)return null;
    try{
      return pdf?await pdfMessage("snapshot"):await api.tabs.sendMessage(tab.id,{type:"get-page"});
    }catch{return null;}
  }
  async function selection(){
    if(!available)return "";
    try{
      if(pdf)return selectionLookupText((await pdfMessage("selection"))?.text);
      const [result]=await api.scripting.executeScript({target:{tabId:tab.id},func:readSelectedText});
      return selectionLookupText(result?.result);
    }catch{return "";}
  }
  async function jump(id,key){
    if(!available)throw new Error("No scanned document is open.");
    const result=pdf?await pdfMessage("jump",{id,key}):await api.tabs.sendMessage(tab.id,{type:"lookup-jump",id,key});
    if(!result?.ok)throw new Error(result?.error||"Scan the document again to locate the match.");
  }
  return {available,pdf,selection,snapshot,jump};
}

export function createPdfLookupHandler({tabId,extensionId,getSnapshot,getFilter,focus,selection=readSelectedText}){
  return (message,sender,respond)=>{
    if(sender.id!==extensionId||message.type!=="lookup-pdf-context"||tabId==null||message.tabId!==tabId)return;
    const data=getSnapshot();
    if(message.command==="snapshot")respond({...data,version:5});
    else if(message.command==="selection")respond({text:selectionLookupText(selection())});
    else if(message.command==="jump"){
      const hit=data.hits.find(h=>h.key===message.key);
      if(!hit||hit.uncertain||!isVisibleHit(hit,getFilter(),data.records)||!hit.ids.some(id=>data.records[id]?.lineage.some(a=>a.id===message.id))){
        respond({error:"This occurrence is no longer visible."});return;
      }
      focus(message.id,message.key);respond({ok:true});
    }
  };
}
