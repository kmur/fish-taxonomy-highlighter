import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import * as pdfjs from "../vendor/pdfjs/pdf.min.mjs";
import {localPdfOptions,PDFJS_VERSION} from "../pdf-engine.mjs";
pdfjs.GlobalWorkerOptions.workerSrc=new URL("../vendor/pdfjs/pdf.worker.min.mjs",import.meta.url).href;

test("PDF.js 6.5.438 and all decoder resources are bundled, no scripting or renderer worker",()=>{
  assert.equal(pdfjs.version,PDFJS_VERSION);
  assert.equal(PDFJS_VERSION,"6.5.438");
  const base="chrome-extension://fixture/";
  const data=new Uint8Array([1,2]);
  const options=localPdfOptions(data,p=>base+p);
  for(const path of ["cMapUrl","standardFontDataUrl","iccUrl","wasmUrl"]){
    assert.ok(options[path].startsWith(base+"vendor/pdfjs/"));
    assert.ok(options[path].endsWith("/"));
    assert.ok(existsSync(new URL("../"+options[path].slice(base.length),import.meta.url)));
  }
  assert.equal(options.data,data);
  assert.equal(options.disableWorkerRendering,true);
  assert.equal(options.enableXfa,false);
  assert.equal(options.useWorkerFetch,true);
  assert.equal(options.useWasm,true);
  for(const f of ["pdf.worker.min.mjs","wasm/openjpeg.wasm","wasm/openjpeg_nowasm_fallback.js","wasm/jbig2.wasm","wasm/jbig2_nowasm_fallback.js","wasm/qcms_bg.wasm","iccs/CGATS001Compat-v2-micro.icc"]){
    assert.ok(existsSync(new URL("../vendor/pdfjs/"+f,import.meta.url)),f);
  }
  for(const f of ["pdf.sandbox.min.mjs","pdf.renderer.min.mjs","wasm/quickjs-eval.wasm","wasm/quickjs-eval.js"]){
    assert.equal(existsSync(new URL("../vendor/pdfjs/"+f,import.meta.url)),false,f);
  }
  const manifest=JSON.parse(readFileSync(new URL("../manifest.json",import.meta.url)));
  assert.equal(manifest.minimum_chrome_version,"125");
  assert.equal(manifest.offline_enabled,true);
});

test("synthetic JPEG 2000 PDF decodes with bundled Wasm and local JS fallback",async()=>{
  const {fileURLToPath}=await import("node:url");
  const {inspectBlankPage}=await import("../pdf-render-health.mjs");
  for(const useWasm of [true,false]){
    const data=new Uint8Array(readFileSync(new URL("./fixtures/pdfjs-jpx-color.pdf",import.meta.url)));
    const task=pdfjs.getDocument({...localPdfOptions(data,p=>fileURLToPath(new URL("../"+p,import.meta.url)),{workerFetch:false,useWasm}),isOffscreenCanvasSupported:false});
    try{
      const pdf=await task.promise;
      assert.equal(pdf.numPages,1);
      const health=await inspectBlankPage(await pdf.getPage(1),pdfjs.OPS);
      assert.deepEqual(health,{imageCount:1,missing:0});
    }finally{await task.destroy();}
  }
});
