// Keep all PDF.js resources pinned to this extension's bundled package.
// The upstream interactive viewer/sandbox is deliberately not used.
export const PDFJS_VERSION = "6.5.438";

export function localPdfOptions(data, resolveAsset = path => chrome.runtime.getURL(path), {workerFetch = true, useWasm = true} = {}) {
  const root = "vendor/pdfjs/";
  return {
    data,
    cMapUrl: resolveAsset(root + "cmaps/"),
    cMapPacked: true,
    standardFontDataUrl: resolveAsset(root + "standard_fonts/"),
    iccUrl: resolveAsset(root + "iccs/"),
    wasmUrl: resolveAsset(root + "wasm/"),
    useWasm,
    useWorkerFetch: workerFetch,
    // Preserve the existing main-thread canvas and render queue. Only the
    // document parsing worker is enabled; no upstream renderer/scripting worker.
    disableWorkerRendering: true,
    enableXfa: false,
  };
}
