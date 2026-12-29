import "./reference-links.js";
export const COL_XR_CHECKLIST=globalThis.fthColXrChecklist;
export const buildTaxonExternalLinks=globalThis.fthBuildTaxonExternalLinks;
export const buildLiteratureLinks=globalThis.fthBuildLiteratureLinks;

export const referencePresentation=globalThis.fthReferencePresentation;

const SOURCE_TOOLTIPS = Object.freeze({
  col: "Catalogue of Life — official accepted name & synonyms",
  gbif: "GBIF — global wild occurrence records",
  fishbase: "FishBase — biology, size, and habitat profile",
  inat: "iNaturalist — community observations & photos",
  iucn: "IUCN Red List — global conservation assessment",
  basinmap: "BasinMap — river-basin distribution map",
  bhl: "Biodiversity Heritage Library — historical scientific papers",
  "bhl-synonym": "Biodiversity Heritage Library — historical scientific papers",
  ecof: "Eschmeyer's Catalog of Fishes — primary taxonomic authority & literature",
  wikipedia: "Wikipedia — encyclopedia overview",
});

function sourceTooltip(sourceKey) {
  const key = SOURCE_TOOLTIPS[sourceKey];
  return key ? (globalThis.fthI18n?.t?.(key) ?? key) : "";
}

export function renderLiteratureLinks(container, taxon, mentions) {
  if (!container || typeof buildLiteratureLinks !== "function") return;
  const accepted = taxon?.accepted_taxon ?? taxon;
  const items = buildLiteratureLinks(taxon, mentions);
  for (const { label, url, sourceKey, synonym } of items) {
    const anchor = container.ownerDocument.createElement("a");
    anchor.className = "taxon-reference literature-reference";
    anchor.dataset.noI18n = "";
    anchor.dataset.sourceKey = sourceKey;
    anchor.textContent = label + " ↗";
    const tip = sourceTooltip(sourceKey);
    if (tip) anchor.title = tip;
    anchor.href = url;
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
    const subject = synonym || accepted?.accepted_name || accepted?.name || "";
    const site = sourceKey === "wikipedia"
      ? "Wikipedia"
      : sourceKey === "ecof"
        ? "Eschmeyer's Catalog of Fishes"
        : "Biodiversity Heritage Library";
    anchor.setAttribute("aria-label", "Search " + subject + " on " + site);
    container.append(anchor);
  }
}

// Reusable DOM renderer for any browser UI; no HTML injection or inline JS.
export function renderTaxonExternalLinks(container, taxon, mentions) {
  const accepted = taxon.accepted_taxon ?? taxon;
  for (const {label, url, sourceKey, primary,isPack,ref,isAKA} of referencePresentation(taxon,"preferred",mentions).links) {
    const anchor = container.ownerDocument.createElement("a");
    anchor.className = "taxon-reference" + (primary ? " taxon-primary" : "")+(isPack?" pack-reference":"")+(isAKA?" aka-reference":"");
    const displayLabel = !isPack && sourceKey === "gbif" && label === "GBIF search"
      ? (globalThis.fthI18n?.t?.("GBIF search") ?? label)
      : label;
    anchor.textContent = displayLabel + (ref?.shared_col?" · "+ref.name:"") + " ↗";
    if(isPack){anchor.dataset.noI18n="";anchor.dataset.packId=ref.pack_id;anchor.title=ref.title+" · "+ref.version+" · "+ref.name+" · "+ref.record_id;}
    else{const tip=sourceTooltip(sourceKey);if(tip)anchor.title=tip;}
    anchor.setAttribute("data-source-key",sourceKey);
    anchor.href = url;
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
    anchor.setAttribute("aria-label", "View " + (isPack?ref.name:accepted.accepted_name) + " on " + (sourceKey === "col" ? "Catalogue of Life" : label));
    container.append(anchor);
    if(isPack&&ref.name!==ref.col_name&&!ref.shared_col){
      const note=container.ownerDocument.createElement("span");note.className="pack-community-name";note.dataset.noI18n="";note.textContent=ref.name+" ("+label+")";container.append(note);
    }
  }
  const shared=(taxon.pack_references||[]).filter(r=>r.shared_col);
  if(shared.length&&!taxon.review_candidate){
    // Compact: "2 AKA records ⓘ", with the full sentence on hover.
    const note=container.ownerDocument.createElement("span");note.className="pack-community-name shared-records";
    const aka=shared.every(r=>/^aka-kmi/.test(String(r.pack_id)));
    note.textContent=shared.length+" "+(aka?"AKA records":"provider records")+" ⓘ";note.dataset.noI18n="";
    note.title=globalThis.fthI18n?.t?.("Multiple provider records share this CoL species.")??"Multiple provider records share this CoL species.";
    note.setAttribute("aria-label",note.title);container.append(note);

  }
}
