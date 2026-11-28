import {fileURLToPath} from "node:url";
import {localPdfOptions} from "../pdf-engine.mjs";
// Reproduce image-layer decoding on a local JPEG 2000 PDF. No external requests.
// Usage: node tools/check_jpx.mjs /path/to/catalogue.pdf [--deny-wasm]
import {readFileSync} from "node:fs";
const file=process.argv[2];
if(!file)throw new Error("Supply a local scanned PDF");
if(process.argv.includes("--deny-wasm")){
  // Simulate an extension policy that disallows WebAssembly compilation.
  WebAssembly.Module=function(){throw new EvalError("WebAssembly compilation disallowed by test policy");};
}
const pdfjs=await import("../vendor/pdfjs/pdf.min.mjs");
const {inspectBlankPage}=await import("../pdf-render-health.mjs");
pdfjs.GlobalWorkerOptions.workerSrc=new URL("../vendor/pdfjs/pdf.worker.min.mjs",import.meta.url).href;
const pdf=await pdfjs.getDocument({...localPdfOptions(new Uint8Array(readFileSync(file)),path=>fileURLToPath(new URL("../"+path,import.meta.url)),{workerFetch:false,useWasm:!process.argv.includes("--deny-wasm")}),isOffscreenCanvasSupported:false}).promise;
try{
  const pg=await pdf.getPage(1);
  console.log(JSON.stringify({pages:pdf.numPages,page:1,wasmAllowed:!process.argv.includes("--deny-wasm"),...(await inspectBlankPage(pg,pdfjs.OPS))}));
}finally{await pdf.loadingTask.destroy();}
