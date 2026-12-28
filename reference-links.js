(() => {
  if (globalThis.fthReferenceVersion === 11) return;
  globalThis.fthReferenceVersion = 11;
const COL_XR_CHECKLIST = "7ddf754f-d193-4cc9-b351-99906754a03b";

function buildTaxonExternalLinks(taxon) {
  const accepted = taxon?.accepted_taxon ?? taxon;
  if (!accepted) return [];
  const links = [];
  const add = (label, url, sourceKey) => links.push({label, url, sourceKey});
  const encode = encodeURIComponent;
  const colId = typeof accepted.col_id === "string" ? accepted.col_id.trim() : "";
  const numericId = value => /^[1-9][0-9]*$/.test(String(value ?? "")) ? String(value) : "";
  const gbifKey = numericId(accepted.gbif_backbone_key);
  const specCode = numericId(accepted.fb_spec_code);
  if (colId) {
    add("CoL", "https://www.catalogueoflife.org/data/taxon/" + encode(colId), "col");
    add("GBIF", "https://www.gbif.org/taxon/" + encode(colId), "gbif");
  } else if (gbifKey) {
    add("GBIF", "https://www.gbif.org/species/" + encode(gbifKey), "gbif");
  } else if(typeof accepted.accepted_name==="string"&&accepted.accepted_name.trim()&&accepted.is_fish===true){
    add("GBIF search","https://www.gbif.org/taxon/search?q="+encode(accepted.accepted_name),"gbif");
  }
  const fishbaseName = typeof accepted.fishbase_name === "string" ? accepted.fishbase_name : accepted.accepted_name;
  const binomial = typeof fishbaseName === "string" &&
    fishbaseName.match(/^([\p{Lu}][\p{L}\p{M}-]+) ([\p{Ll}][\p{L}\p{M}-]+)$/u);
  // The caller must explicitly identify fish; do not guess from a name.
  if (accepted.is_fish === true && accepted.rank?.toLowerCase() === "species" && (specCode || accepted.fishbase_name || !accepted.fishbase_checked) && binomial && !["sp", "spp", "cf", "aff"].includes(binomial[2])) {
    if (specCode) {
      add("FishBase", "https://www.fishbase.se/summary/" + encode(specCode), "fishbase");
    } else {
      add("FishBase", "https://www.fishbase.ca/summary/" + encode(binomial[1]) + "-" + encode(binomial[2]) + ".html", "fishbase");
    }
  }
  const inatId = numericId(accepted.inat_taxon_id);
  if (inatId) add("iNaturalist", "https://www.inaturalist.org/taxa/" + encode(inatId), "inat");
  const iucnId = numericId(accepted.iucn_taxon_id);
  const assessmentId = numericId(accepted.iucn_assessment_id);
  if (accepted.rank?.toLowerCase() === "species" && iucnId && assessmentId) {
    add("IUCN", "https://www.iucnredlist.org/species/" + encode(iucnId) + "/" + encode(assessmentId), "iucn");
  }
  if (Array.isArray(globalThis.fthExternalProviders)) {
    for (const provider of globalThis.fthExternalProviders) {
      try {
        const out = typeof provider?.buildLink === "function" ? provider.buildLink(accepted, colId) : null;
        if (out?.label && out?.url && /^https:\/\//i.test(out.url)) {
          add(String(out.label), String(out.url), String(out.sourceKey || "external"));
        }
      } catch {}
    }
  }
  return links;
}


  // Canonical links remain a separate, stable API. Preference changes only the
  // destination of extension-generated actions, never the scientific identity.
  function referencePresentation(record, mode="preferred", mentions) {
    if(!record)return {primary:null,links:[]};
    const base=buildTaxonExternalLinks(record);
    const col=base.find(l=>l.sourceKey==="col");
    const name=record.accepted_name??record.name;
    const packs=[];
    // AKA-only names: an exact AKA record name with no CoL counterpart in this
    // edition. The pack profile is the only destination; no CoL link is made.
    if(record.provider_only){
      for(const ref of record.pack_references||[]){
        let url;
        try{
          url=new URL(ref.url);
          if(url.protocol!=="https:"||url.origin!==ref.reference_origin||url.username||url.password)continue;
        }catch{continue;}
        const aka=ref.pack_id==="aka-kmi-local-review"&&url.origin==="https://aka.org";
        packs.push({label:aka?"AKA KMI":String(ref.title),shortLabel:aka?"AKA":"Pack",url:url.href,
          sourceKey:"pack:"+ref.pack_id+":"+ref.record_id,providerKey:ref.pack_id,isPack:true,isAKA:aka,ref});
      }
      const only=packs[0]||null;
      return {primary:only?{...only,primary:true}:null,providerOnly:true,
        links:packs.map((l,i)=>({...l,primary:i===0}))};
    }
    if(col&&record.rank==="species"&&!record.provisional){
      for(const ref of record.pack_references||[]){
        if(ref.col_id!==record.col_id||ref.col_name!==name||!ref.pack_id||!ref.record_id)continue;
        let url;
        try{
          url=new URL(ref.url);
          if(url.protocol!=="https:"||url.origin!==ref.reference_origin||url.username||url.password)continue;
        }catch{continue;}
        const aka=ref.pack_id==="aka-kmi-local-review"&&url.origin==="https://aka.org";
        packs.push({label:aka?"AKA KMI":String(ref.title),shortLabel:aka?"AKA":"Pack",url:url.href,
          sourceKey:"pack:"+ref.pack_id+":"+ref.record_id,providerKey:ref.pack_id,isPack:true,isAKA:aka,ref});
      }
    }
    const chosen=mode==="preferred"?record.preferred_provider:mode.replace(/^pack:/,"");
    const candidates=packs.filter(l=>l.providerKey===chosen);
    // Resolve the outbound profile only after the core has confirmed a taxon.
    // Exact as-written names take precedence over aliases; inferred full names
    // support documented genus abbreviations and rejoined PDF line breaks.
    // Never use approximate spelling, collection codes or array order to choose.
    const key=value=>String(value??"").normalize("NFC").trim().replace(/\s+/gu," ").toLocaleLowerCase("en");
    const decide=mention=>{
      if(mention?.uncertain)return null;
      const names=[...new Set([mention?.written,mention?.inferred_name].map(key).filter(Boolean))];
      if(!names.length)names.push(key(name));
      for(const n of names){
        const exact=candidates.filter(link=>key(link.ref.name)===n);
        if(exact.length)return exact.length===1?exact[0]:null;
      }
      for(const n of names){
        const aliases=candidates.filter(link=>(link.ref.historical_names||[]).some(alias=>key(alias)===n));
        if(aliases.length)return aliases.length===1?aliases[0]:null;
      }
      // A curated reader-verified genus combination (not an arbitrary
      // historical synonym) explicitly resolves the spelling to the current
      // species name. Honor that name only after pack-level exact/alias checks.
      if(mention?.alias_status==="reader_verified_combination"){
        const verified=candidates.filter(link=>key(link.ref.name)===key(name));
        if(verified.length)return verified.length===1?verified[0]:null;
      }
      return candidates.length===1&&!candidates[0].ref.shared_col?candidates[0]:null;
    };
    let primary=col;
    if(chosen&&chosen!=="col"&&candidates.length){
      const evidence=Array.isArray(mentions)&&mentions.length?mentions:[null];
      const first=decide(evidence[0]);
      // An aggregate row must not redirect all of its differently written
      // mentions to one provider profile. Keep CoL and the separate links.
      if(first&&evidence.every(m=>decide(m)?.sourceKey===first.sourceKey))primary=first;
    }
    if(mode==="preferred"&&primary===col&&Array.isArray(globalThis.fthExternalProviders)){
      for(const provider of globalThis.fthExternalProviders){
        try{
          if(typeof provider?.isDefaultPrimary!=="function"||!provider.isDefaultPrimary(record,record.col_id))continue;
          const matched=base.find(l=>l.sourceKey===(provider.sourceKey||"external"));
          if(matched){
            if(provider.shortLabel)matched.shortLabel=String(provider.shortLabel);
            primary=matched;
            break;
          }
        }catch{}
      }
    }
    const links=[...base,...packs];
    return {primary:primary?{...primary,shortLabel:primary.shortLabel||"CoL"}:null,
      links:links.sort((a,b)=>Number(b===primary)-Number(a===primary)).map(l=>({...l,primary:l===primary}))};
  }
  function buildLiteratureLinks(taxon, mentions) {
    const accepted = taxon?.accepted_taxon ?? taxon;
    if (!accepted) return [];
    const rank = String(accepted.rank || "").toLowerCase();
    const name = String(accepted.accepted_name || accepted.name || "").trim();
    if (!name || !["species", "genus"].includes(rank)) return [];
    const encode = encodeURIComponent;
    const rawLocale = String(globalThis.fthI18n?.locale || "en");
    const uiLang = rawLocale.split("_")[0].toLowerCase();
    const wikiLang = ["en", "es", "fr", "de", "pt", "zh", "ru"].includes(uiLang) ? uiLang : "en";
    const links = [
      {
        label: "BHL",
        url: "https://www.biodiversitylibrary.org/name/" + encode(name.replace(/\s+/g, "_")),
        sourceKey: "bhl",
      },
      {
        label: "Wikipedia",
        url: "https://" + wikiLang + ".wikipedia.org/w/index.php?search=" + encode(name),
        sourceKey: "wikipedia",
      },
    ];
    if (rank === "species" && Array.isArray(mentions) && mentions.length) {
      const seenSyn = new Set([name.toLowerCase()]);
      let synCount = 0;
      for (const m of mentions) {
        if (!m || m.uncertain || m.form === "common-name") continue;
        for (const raw of [m.written, m.inferred_name]) {
          const clean = String(raw || "").trim().replace(/\s+/g, " ");
          if (!/^[A-Z][a-zA-Z-]+\s+[a-z][a-z-]+$/.test(clean)) continue;
          const lower = clean.toLowerCase();
          if (seenSyn.has(lower)) continue;
          seenSyn.add(lower);
          links.push({
            label: "BHL (" + clean + ")",
            url: "https://www.biodiversitylibrary.org/name/" + encode(clean.replace(/\s+/g, "_")),
            sourceKey: "bhl-synonym",
            synonym: clean,
          });
          synCount += 1;
          if (synCount >= 2) return links;
        }
      }
    }
    return links;
  }

  function formatWaterRange(entry) {
    if (!Array.isArray(entry) || entry.length < 4) return "";
    const [tMin, tMax, phMin, phMax] = entry;
    const parts = [];
    if (Number.isFinite(tMin) && Number.isFinite(tMax)) {
      const fMin = Math.round((tMin * 9) / 5 + 32);
      const fMax = Math.round((tMax * 9) / 5 + 32);
      const tStr = tMin === tMax ? String(tMin) : tMin + "–" + tMax;
      const fStr = fMin === fMax ? String(fMin) : fMin + "–" + fMax;
      parts.push(tStr + " °C (" + fStr + " °F)");
    }
    if (Number.isFinite(phMin) && Number.isFinite(phMax)) {
      const fmt = n => Number.isInteger(n) ? n + ".0" : String(n);
      parts.push(phMin === phMax ? "pH " + fmt(phMin) : "pH " + fmt(phMin) + "–" + fmt(phMax));
    }
    return parts.join(" · ");
  }

  globalThis.fthFormatWaterRange=formatWaterRange;
  globalThis.fthBuildLiteratureLinks=buildLiteratureLinks;
  globalThis.fthReferencePresentation=referencePresentation;
  globalThis.fthBuildTaxonExternalLinks=buildTaxonExternalLinks;
  globalThis.fthColXrChecklist=COL_XR_CHECKLIST;
})();
