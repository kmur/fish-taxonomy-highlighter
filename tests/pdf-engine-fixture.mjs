import {fileURLToPath} from "node:url";
import {localPdfOptions} from "../pdf-engine.mjs";

export function nodePdfOptions(bytes) {
  return localPdfOptions(bytes, path => fileURLToPath(new URL("../" + path, import.meta.url)), {workerFetch:false});
}
