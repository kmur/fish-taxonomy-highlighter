import {fileURLToPath} from "node:url";
import {localPdfOptions} from "../pdf-engine.mjs";
import {pdfMatchRequest,mergePdfMatch} from "../pdf-scan.mjs";
import {readFileSync} from "node:fs";
import * as pdfjs from "../vendor/pdfjs/pdf.min.mjs";
import {extractText} from "../pdf-text.mjs";
import {createMatcher} from "../taxonomy.mjs";
const file=process.argv[2];
if(!file)throw new Error("Usage: node tools/check_pdf.mjs document.pdf");
pdfjs.GlobalWorkerOptions.workerSrc=new URL("../vendor/pdfjs/pdf.worker.min.mjs",import.meta.url).href;
const source=JSON.parse(readFileSync(new URL("../data/fish.json",import.meta.url)));
const create=process.argv[3]?(await import(process.argv[3])).createMatcher:createMatcher;
const matcher=create(source);
const pdf=await pdfjs.getDocument(localPdfOptions(new Uint8Array(readFileSync(file)),path=>fileURLToPath(new URL("../"+path,import.meta.url)),{workerFetch:false})).promise;
const extracted=[];
for(let i=1;i<=pdf.numPages;i++){
 const page=await pdf.getPage(i);extracted.push(extractText(await page.getTextContent(),page.getViewport({scale:1})));
}
for(const settings of [{context:true,quotes:true},{context:true,quotes:false},{context:false,quotes:true}]){
 let context={},hits=[],records={};
 for(let i=0;i<extracted.length;i++){
  const req=pdfMatchRequest(extracted[i],settings,context);
  const result=matcher.scanBlocks(req.blocks,req.options,req.context,[],req.pdfHyphens);
  const merged=mergePdfMatch(extracted[i],result);
  context=merged.context;Object.assign(records,merged.records);hits.push(...merged.hits.map(hit=>({...hit,page:i+1})));
 }
 const confirmed=hits.filter(h=>!h.uncertain),species=confirmed.filter(h=>records[h.ids[0]]?.rank==="species");
 console.log(JSON.stringify({settings,pages:pdf.numPages,mentions:hits.length,confirmed:confirmed.length,
   speciesMentions:species.length,distinctSpecies:new Set(species.map(h=>h.ids[0])).size,
   contextMentions:hits.filter(h=>h.form==="context").length,quotedMentions:hits.filter(h=>h.quoted).length,
   review:hits.filter(h=>h.uncertain).length,inatMentions:confirmed.filter(h=>records[h.ids[0]]?.inat).length}));
 if(!process.argv[3]&&settings.context&&settings.quotes){
  console.log("Examples:",hits.filter(h=>h.form==="context"&&h.quoted).slice(0,8).map(h=>({page:h.page,written:h.written,accepted:records[h.ids[0]]?.name,inat:records[h.ids[0]]?.inat})));
 }
}
await pdf.loadingTask.destroy();
