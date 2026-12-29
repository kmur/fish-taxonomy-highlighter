import "./reference-links.js";
// Additional filters use the existing single active filter and display mode.
export const IUCN_LABELS = {LC:"Least Concern", NT:"Near Threatened", VU:"Vulnerable",
  EN:"Endangered", CR:"Critically Endangered", DD:"Data Deficient",
  EX:"Extinct", EW:"Extinct in the Wild", NE:"Not Evaluated"};
const IUCN_CHOICES = [["threatened","Threatened (VU / EN / CR)"],
  ...Object.entries(IUCN_LABELS).map(([code,label])=>[code, code+" · "+label]),
  ["missing","No linked assessment"]];
const ENV_CHOICES = [["freshwater","Freshwater"],["brackish","Brackish"],
  ["marine","Marine"],["terrestrial","Terrestrial"],["missing","Environment unknown"]];
export const EXTRA_FILTERS = {
  iucn:IUCN_CHOICES.map(([code,name],id)=>({id,code,name,rank:"iucn",parent:""})),
  environment:ENV_CHOICES.map(([code,name],id)=>({id,code,name,rank:"environment",parent:""}))
};
export const ENV_BITS = {freshwater:1,brackish:2,marine:4,terrestrial:8};
const STRICTLY_FRESHWATER_FAMILIES = new Set([
  "Alestidae",
  "Aphredoderidae",
  "Aplocheilidae",
  "Apteronotidae",
  "Balitoridae",
  "Claroteidae",
  "Cobitidae",
  "Esocidae",
  "Goodeidae",
  "Nemacheilidae",
  "Nothobranchiidae",
  "Osteoglossidae",
  "Pantodontidae",
  "Percichthyidae",
  "Percidae",
  "Percopsidae",
  "Polypteridae",
  "Psilorhynchidae",
  "Rivulidae",
  "Schilbeidae",
  "Valenciidae",
]);
export function effectiveEnvironment(record, lineage = []) {
  const raw = record?.environment;
  const isExtinct = Boolean(Number(record?.flags || 0) & 2) || Boolean(record?.extinct);
  if (
    typeof raw === "number" &&
    (raw & ENV_BITS.marine) !== 0 &&
    !isExtinct &&
    String(record?.rank || "").toLowerCase() === "genus" &&
    Array.isArray(lineage) &&
    lineage.some((n) => n?.rank === "family" && STRICTLY_FRESHWATER_FAMILIES.has(n.name))
  ) {
    return ENV_BITS.freshwater;
  }
  return raw;
}
export function environmentText(bits) {
  return Object.entries(ENV_BITS).filter(([,bit])=>bits & bit).map(([name])=>name[0].toUpperCase()+name.slice(1)).join(" / ");
}
export function formatWaterRange(entry) {
  return typeof globalThis.fthFormatWaterRange === "function" ? globalThis.fthFormatWaterRange(entry) : "";
}
export function formatWaterRangeTitle(entry) {
  return typeof globalThis.fthFormatWaterRangeTitle === "function" ? globalThis.fthFormatWaterRangeTitle(entry) : "";
}
export function describeTaxonGroup(taxon, opts) {
  return typeof globalThis.fthDescribeTaxonGroup === "function" ? globalThis.fthDescribeTaxonGroup(taxon, opts) : "";
}
export function referenceMatches(hit, filter, records) {
  // Don't infer a status for genera, families, ambiguous or provisional hits.
  if (hit.uncertain || hit.ids.length !== 1) return false;
  const row = records[hit.ids[0]];
  if (!row || row.rank !== "species") return false;
  if (filter.rank === "iucn") {
    if (filter.code === "threatened") return ["VU","EN","CR"].includes(row.iucn_category);
    if (filter.code === "missing") return !row.iucn_category;
    return row.iucn_category === filter.code;
  }
  if (filter.rank === "environment") {
    if (filter.code === "missing") return !row.environment;
    return Boolean(row.environment & (ENV_BITS[filter.code] || 0));
  }
  return false;
}
