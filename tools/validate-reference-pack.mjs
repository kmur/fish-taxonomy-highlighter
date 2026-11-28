import {readFileSync,writeFileSync,statSync} from "node:fs";
import {parseReferencePack,PACK_MAX_BYTES} from "../pack-schema.mjs";
const [input,output,...rest]=process.argv.slice(2);
if(!input||rest.length){console.error("Usage: node tools/validate-reference-pack.mjs INPUT.json [NEW_OUTPUT.json]");process.exit(2);}
try{
  if(statSync(input).size>PACK_MAX_BYTES)throw Error("Pack exceeds the size limit.");
  const core=JSON.parse(readFileSync(new URL("../data/fish.json",import.meta.url),"utf8"));
  const pack=parseReferencePack(readFileSync(input,"utf8"),core);
  if(output)writeFileSync(output,JSON.stringify(pack,null,2)+"\n",{flag:"wx"});
  console.log("Valid local pack:",pack.pack_id,pack.version,pack.record_count,"records; CoL",pack.col_release);
}catch(e){console.error(e.message,e.detail||"");process.exit(1);}
