import {webPdfUrl} from "./pdf-navigation.mjs";
import {isPdfReaderUrl} from "./pdf-panel-bridge.mjs";

// Chrome hides Tab.url without activeTab/host access. A missing URL is
// unknown, not a restricted page. Only a known non-web URL disables Scan.
export function panelTabKind(tab, readerUrl) {
  if (!Number.isInteger(tab?.id)) return "none";
  const url=tab.url||"";
  if (!url) return "unknown";
  if (isPdfReaderUrl(url,readerUrl)) return "reader";
  if (webPdfUrl(url)) return "pdf";
  return /^https?:\/\//i.test(url) ? "web" : "restricted";
}
export const canScanPanelTab=kind=>kind==="web"||kind==="unknown";
// A manual "scan" on a recognized native PDF belongs in the reader, never
// the page injector. Keep this distinct from webpage highlighting controls.
export const canStartPanelScan=kind=>canScanPanelTab(kind)||kind==="pdf";
export function paintPanelActions(doc,kind,busy=false) {
  const scan=doc.getElementById("panel-scan"),pdf=doc.getElementById("panel-pdf");
  const native=kind==="pdf";
  scan.hidden=native||kind==="reader";
  scan.disabled=busy||!canScanPanelTab(kind);
  pdf.hidden=!native&&kind!=="unknown";
  pdf.disabled=busy;
  pdf.textContent=native?"Open this PDF":"Open web PDF…";
  pdf.classList.toggle("primary",native);
}

const accessMessage="Scan unavailable. Click the extension icon on this tab or enable site access in Controls.";
const isAccessError=error=>/cannot access|host permission|permission|activeTab|not allowed|not authorized|access denied/i.test(String(error?.message||error));

// Retain at most one explicit manual scan intent, for the current document.
// Never retry an old tab or carry a manual request over to another page.
export function createPanelScanFlow({current,queryActive,request,onStatus,onBusy,onRefresh}) {
  let pending=null,running=null;
  const same=target=>{
    const now=current();
    return now?.id===target.id&&now?.generation===target.generation;
  };
  function invalidate() {
    pending=null;
    running=null;
    onBusy(false);
  }
  async function scan(id=current()?.id) {
    const target=current();
    if (!canStartPanelScan(target?.kind)||target.id!==id) return false;
    if (running&&same(running.target)) return running.promise;
    pending=null;
    const operation={target,promise:null};
    running=operation;
    onBusy(true);onStatus("Scanning…");
    operation.promise=(async()=>{
      try {
        const tab=await queryActive();
        if (!same(target)) return false;
        if (tab?.id!==target.id||(tab.kind&&!canStartPanelScan(tab.kind))||
            (target.kind==="pdf"&&(tab.kind!=="pdf"||
              (target.url&&webPdfUrl(tab.url)!==webPdfUrl(target.url))))) {
          onStatus("");await onRefresh();return false;
        }
        if (tab.status==="loading") {
          pending={target,reason:"loading"};
          return false;
        }
        if(tab.kind==="pdf")onStatus("Opening PDF…");
        const r=await request(target.id,tab);
        if (r?.error) throw Error(r.error);
        if (!r?.ok) throw Error("Scan unavailable.");
        if (!same(target)) return false;
        if(r.pdfNeedsAccess){
          // A real user click on the now-visible PDF action is required to
          // request the optional origin. Do not launch an empty reader.
          onStatus("Native PDF · open viewer for links");
          await onRefresh();
          return false;
        }
        onStatus("");
        await onRefresh();
        return true;
      } catch(error) {
        if (!same(target)) return false;
        // Unknown tabs may need an activeTab grant before Chrome allows
        // injection. For known pages, retry only actual access failures.
        if (target.kind==="unknown"||isAccessError(error)) {
          pending={target,reason:"access"};
          onStatus(accessMessage,true);
        } else onStatus(error?.message||"Scan unavailable.",true);
        return false;
      } finally {
        if (running===operation) {
          running=null;
          if (same(target)) onBusy(false);
        }
      }
    })();
    return operation.promise;
  }
  async function retry(reason,id=current()?.id) {
    if (!pending||pending.reason!==reason||pending.target.id!==id||!same(pending.target)) return false;
    return scan(id);
  }
  return {scan,retry,invalidate,get busy(){return running!==null;}};
}
