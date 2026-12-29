(() => {
  if (globalThis.fthReferenceVersion === 12) return;
  globalThis.fthReferenceVersion = 12;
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
    const buildEcofUrl = () => {
      const parts = name.split(/\s+/).filter(Boolean);
      const genus = parts[0] || "";
      if (rank === "species" && parts.length >= 2) {
        return "https://researcharchive.calacademy.org/research/ichthyology/catalog/fishcatget.asp?tbl=species&genus="
          + encode(genus) + "&species=" + encode(parts[1]);
      }
      return "https://researcharchive.calacademy.org/research/ichthyology/catalog/fishcatget.asp?tbl=species&genus="
        + encode(genus);
    };
    const links = [
      {
        label: "BHL",
        url: "https://www.biodiversitylibrary.org/name/" + encode(name.replace(/\s+/g, "_")),
        sourceKey: "bhl",
      },
      {
        label: "ECoF",
        url: buildEcofUrl(),
        sourceKey: "ecof",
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

  function waterUiLang() {
    return String(globalThis.fthI18n?.locale || "en").split("_")[0].toLowerCase();
  }

  function fmtWaterNum(n, useComma, forceOneDecimal = false) {
    const raw = forceOneDecimal && Number.isInteger(n) ? n + ".0" : String(n);
    return useComma ? raw.replace(".", ",") : raw;
  }

  function fmtTempRange(lo, hi, uiLang = "en", useComma = false, unitPref = globalThis.fthTempUnit) {
    const tStr = lo === hi ? fmtWaterNum(lo, useComma) : fmtWaterNum(lo, useComma) + "–" + fmtWaterNum(hi, useComma);
    const fLo = Math.round((lo * 9) / 5 + 32);
    const fHi = Math.round((hi * 9) / 5 + 32);
    const fStr = fLo === fHi ? String(fLo) : fLo + "–" + fHi;
    if (unitPref === "f") return fStr + " °F (" + tStr + " °C)";
    if (uiLang !== "en") return tStr + " °C";
    return tStr + " °C (" + fStr + " °F)";
  }

  function formatWaterRange(entry) {
    if (!entry) return "";
    const uiLang = waterUiLang();
    const useComma = ["de", "fr", "es", "pt", "ru"].includes(uiLang);
    const tr = (key, fb) => {
      const v = globalThis.fthI18n?.t?.(key);
      return v && v !== key ? v : fb;
    };
    if (Array.isArray(entry)) {
      if (entry.length < 4) return "";
      const [tMin, tMax, phMin, phMax] = entry;
      const parts = [];
      if (Number.isFinite(tMin) && Number.isFinite(tMax)) parts.push(fmtTempRange(tMin, tMax, uiLang, useComma));
      if (Number.isFinite(phMin) && Number.isFinite(phMax)) {
        parts.push(phMin === phMax ? "pH " + fmtWaterNum(phMin, useComma, true) : "pH " + fmtWaterNum(phMin, useComma, true) + "–" + fmtWaterNum(phMax, useComma, true));
      }
      return parts.join(" · ");
    }
    if (typeof entry !== "object") return "";
    const parts = [];
    if (Array.isArray(entry.t) && Number.isFinite(entry.t[0]) && Number.isFinite(entry.t[1])) {
      parts.push(fmtTempRange(entry.t[0], entry.t[1], uiLang, useComma));
      if (Array.isArray(entry.ph) && Number.isFinite(entry.ph[0]) && Number.isFinite(entry.ph[1])) {
        parts.push(entry.ph[0] === entry.ph[1] ? "pH " + fmtWaterNum(entry.ph[0], useComma, true) : "pH " + fmtWaterNum(entry.ph[0], useComma, true) + "–" + fmtWaterNum(entry.ph[1], useComma, true));
      }
      if (Array.isArray(entry.sp) && Number.isFinite(entry.sp[0]) && Number.isFinite(entry.sp[1])) {
        parts.push(tr("water.spawn", "Spawn") + " " + fmtTempRange(entry.sp[0], entry.sp[1], uiLang, useComma));
      }
      return parts.join(" · ");
    }
    if (Number.isFinite(entry.p)) parts.push(tr("water.pref", "Pref") + " " + fmtTempRange(entry.p, entry.p, uiLang, useComma));
    if (Array.isArray(entry.sp) && Number.isFinite(entry.sp[0]) && Number.isFinite(entry.sp[1])) {
      parts.push(tr("water.spawn", "Spawn") + " " + fmtTempRange(entry.sp[0], entry.sp[1], uiLang, useComma));
    }
    if (Number.isFinite(entry.u)) {
      parts.push((parts.length ? tr("water.limit", "Limit") : tr("water.upper", "Upper limit")) + " " + fmtTempRange(entry.u, entry.u, uiLang, useComma));
    }
    return parts.join(" · ");
  }

  function formatWaterRangeTitle(entry) {
    const t = k => globalThis.fthI18n?.t?.(k) || k;
    if (entry && !Array.isArray(entry) && typeof entry === "object") {
      if (entry.s === "o") return t("Freshwater thermal metrics (ORNL CONUS v1, DOI 10.21951/GMLC_Thermal_Metric/1897392)");
      if (entry.s === "wo") return t("Aquarium range (Wikipedia, CC BY-SA 4.0) & thermal metrics (ORNL CONUS v1)");
    }
    return t("Reported aquarium range (Wikipedia, CC BY-SA 4.0)");
  }

  const ORDER_GROUP_LABELS = {
    Acanthuriformes: ["surgeonfish, snapper, or drum", "Surgeonfishes, snappers & drums"],
    Acipenseriformes: ["sturgeon or paddlefish", "Sturgeons & paddlefishes"],
    Acropomatiformes: ["lanternbelly or ocean perch", "Lanternbellies & allies"],
    Albuliformes: ["bonefish", "Bonefishes"],
    Alepocephaliformes: ["slickhead or tubeshoulder", "Slickheads & tubeshoulders"],
    Amiiformes: ["bowfin", "Bowfins"],
    Anabantiformes: ["gourami, betta, or snakehead", "Gouramis, bettas & snakeheads"],
    Anguilliformes: ["eel", "True eels"],
    Apogoniformes: ["cardinalfish", "Cardinalfishes"],
    Argentiniformes: ["marine smelt or barreleye", "Marine smelts & barreleyes"],
    Ateleopodiformes: ["jellynose fish", "Jellynose fishes"],
    Atheriniformes: ["silverside or rainbowfish", "Silversides & rainbowfishes"],
    Aulopiformes: ["lizardfish or lancetfish", "Lizardfishes & lancetfishes"],
    Batrachoidiformes: ["toadfish or midshipman", "Toadfishes & midshipmen"],
    Beloniformes: ["needlefish, flying fish, or halfbeak", "Needlefishes, flying fishes & halfbeaks"],
    Beryciformes: ["alfonsino or bigscale", "Alfonsinos & bigscales"],
    Blenniiformes: ["blenny", "Blennies"],
    Callionymiformes: ["dragonet", "Dragonets"],
    Carangiformes: ["jack, pompano, marlin, or barracuda", "Jacks, pompanos & billfishes"],
    Carcharhiniformes: ["ground shark (requiem or hammerhead)", "Ground sharks"],
    Centrarchiformes: ["sunfish, black bass, or temperate perch", "Sunfishes, black basses & allies"],
    Ceratodontiformes: ["lungfish", "Lungfishes"],
    Characiformes: ["tetra, piranha, or characin", "Tetras, piranhas & characins"],
    Chimaeriformes: ["chimaera (ratfish)", "Chimaeras (ratfishes)"],
    Cichliformes: ["cichlid", "Cichlids"],
    Clupeiformes: ["herring, sardine, or anchovy", "Herrings, sardines & anchovies"],
    Coelacanthiformes: ["coelacanth", "Coelacanths"],
    Crossognathiformes: ["extinct bony fish", "Extinct bony fishes"],
    Cypriniformes: ["carp, minnow, loach, or sucker", "Carps, minnows, loaches & suckers"],
    Cyprinodontiformes: ["killifish, livebearer, or pupfish", "Killifishes, livebearers & pupfishes"],
    Dactylopteriformes: ["flying gurnard", "Flying gurnards"],
    Echinorhiniformes: ["bramble shark", "Bramble sharks"],
    Elopiformes: ["tarpon or ladyfish", "Tarpons & ladyfishes"],
    Esociformes: ["pike, pickerel, or mudminnow", "Pikes, pickerels & mudminnows"],
    Gadiformes: ["cod, hake, or burbot", "Cods, hakes & burbots"],
    Galaxiiformes: ["galaxiid", "Galaxiids"],
    Gobiesociformes: ["clingfish", "Clingfishes"],
    Gobiiformes: ["goby or sleeper", "Gobies & sleepers"],
    Gonorynchiformes: ["milkfish or beaked sandfish", "Milkfishes & beaked sandfishes"],
    Gymnotiformes: ["knifefish or electric eel", "Knifefishes & electric eels"],
    Heterodontiformes: ["bullhead shark (horn shark)", "Bullhead sharks"],
    Hexanchiformes: ["frilled or cow shark", "Frilled & cow sharks"],
    Hiodontiformes: ["mooneye or goldeye", "Mooneyes & goldeyes"],
    Holocentriformes: ["squirrelfish or soldierfish", "Squirrelfishes & soldierfishes"],
    Lamniformes: ["mackerel shark (great white, mako, thresher)", "Mackerel sharks"],
    Lampriformes: ["opah or oarfish", "Opahs & oarfishes"],
    Lepidogalaxiiformes: ["salamanderfish", "Salamanderfishes"],
    Lepisosteiformes: ["gar", "Gars"],
    Lophiiformes: ["anglerfish or frogfish", "Anglerfishes & frogfishes"],
    Mugiliformes: ["mullet", "Mullets"],
    Mulliformes: ["goatfish", "Goatfishes"],
    Myctophiformes: ["lanternfish", "Lanternfishes"],
    Myliobatiformes: ["stingray or manta ray", "Stingrays & manta rays"],
    Myxiniformes: ["hagfish", "Hagfishes"],
    Notacanthiformes: ["deep-sea spiny eel or halosaur", "Deep-sea spiny eels & halosaurs"],
    Ophidiiformes: ["cusk-eel or pearlfish", "Cusk-eels & pearlfishes"],
    Orectolobiformes: ["carpet shark (nurse or whale shark)", "Carpet sharks"],
    Osmeriformes: ["smelt", "Smelts"],
    Osteoglossiformes: ["arowana, arapaima, or elephantfish", "Bonytongues & elephantfishes"],
    Perciformes: ["perch, grouper, sea bass, or sculpin", "Perches, groupers & sculpins"],
    Percopsiformes: ["trout-perch or cavefish", "Trout-perches & cavefishes"],
    Petromyzontiformes: ["lamprey", "Lampreys"],
    Pleuronectiformes: ["flatfish (flounder, sole, or halibut)", "Flatfishes (flounders, soles, halibuts)"],
    Polymixiiformes: ["beardfish", "Beardfishes"],
    Polypteriformes: ["bichir or reedfish", "Bichirs & reedfishes"],
    Pristiophoriformes: ["sawshark", "Sawsharks"],
    Rajiformes: ["skate", "Skates"],
    Rhinopristiformes: ["sawfish or guitarfish", "Sawfishes & guitarfishes"],
    Salmoniformes: ["trout, salmon, char, or whitefish", "Trouts, salmons & whitefishes"],
    Scombriformes: ["tuna or mackerel", "Tunas & mackerels"],
    Siluriformes: ["catfish", "Catfishes"],
    Squaliformes: ["dogfish shark", "Dogfish sharks"],
    Squatiniformes: ["angelshark", "Angelsharks"],
    Stomiiformes: ["deep-sea dragonfish or hatchetfish", "Deep-sea dragonfishes"],
    Stylephoriformes: ["tube-eye", "Tube-eyes"],
    Synbranchiformes: ["swamp eel or spiny eel", "Swamp & spiny eels"],
    Syngnathiformes: ["pipefish or seahorse", "Pipefishes & seahorses"],
    Tetraodontiformes: ["pufferfish, triggerfish, or boxfish", "Pufferfishes, triggerfishes & boxfishes"],
    Torpediniformes: ["electric ray", "Electric rays"],
    Trachichthyiformes: ["roughy or slimehead", "Roughies & slimeheads"],
    Zeiformes: ["dory", "Dories"],
  };

  const FAMILY_GROUP_LABELS = {
    Abyssocottidae: ["deepwater Lake Baikal sculpin", "Deepwater sculpins"],
    Acanthuridae: ["surgeonfish or tang", "Surgeonfishes & tangs"],
    Acheilognathidae: ["bitterling", "Bitterlings"],
    Acestrorhamphidae: ["tetra or characin", "Tetras & characins"],
    Acestrorhynchidae: ["freshwater barracuda (characin)", "Freshwater barracudas"],
    Achiridae: ["American sole (flatfish)", "American soles"],
    Acipenseridae: ["sturgeon", "Sturgeons"],
    Adrianichthyidae: ["ricefish (medaka)", "Ricefishes (medakas)"],
    Aetobatidae: ["pelagic eagle ray", "Pelagic eagle rays"],
    Agonidae: ["poacher (armored sculpin)", "Poachers"],
    Ailiidae: ["Asian schilbid catfish", "Asian schilbid catfishes"],
    Akysidae: ["stream catfish", "Stream catfishes"],
    Albulidae: ["bonefish", "Bonefishes"],
    Alepocephalidae: ["slickhead", "Slickheads"],
    Alestidae: ["African tetra", "African tetras"],
    Alopiidae: ["thresher shark", "Thresher sharks"],
    Alosidae: ["shad or menhaden", "Shads & menhadens"],
    Ambassidae: ["Asiatic glassfish", "Asiatic glassfishes"],
    Amblycipitidae: ["torrent catfish", "Torrent catfishes"],
    Amblyopsidae: ["North American cavefish", "North American cavefishes"],
    Amiidae: ["bowfin", "Bowfins"],
    Ammodytidae: ["sand lance", "Sand lances"],
    Amphiliidae: ["African loach catfish", "African loach catfishes"],
    Anabantidae: ["climbing perch (bushfish)", "Climbing perches & bushfishes"],
    Anablepidae: ["four-eyed fish or livebearer", "Four-eyed fishes"],
    Anguillidae: ["freshwater eel", "Freshwater eels"],
    Anoplopomatidae: ["sablefish (black cod)", "Sablefishes"],
    Anostomidae: ["headstander or leporinus (characin)", "Headstanders & leporinus"],
    Antennariidae: ["frogfish", "Frogfishes"],
    Anthiadidae: ["anthias (reef basslet)", "Anthias"],
    Aphaniidae: ["Mediterranean pupfish", "Mediterranean pupfishes"],
    Aphredoderidae: ["pirate perch", "Pirate perches"],
    Aploactinidae: ["velvetfish", "Velvetfishes"],
    Aplocheilidae: ["Asian or Madagascar killifish", "Asian & Madagascar killifishes"],
    Apogonidae: ["cardinalfish", "Cardinalfishes"],
    Apteronotidae: ["ghost knifefish", "Ghost knifefishes"],
    Arapaimidae: ["arapaima or African bonytongue", "Arapaimas"],
    Argentinidae: ["marine argentine (herring smelt)", "Marine argentines"],
    Arhynchobatidae: ["softnose skate", "Softnose skates"],
    Ariidae: ["sea catfish", "Sea catfishes"],
    Aspredinidae: ["banjo catfish", "Banjo catfishes"],
    Astroblepidae: ["climbing Andean catfish", "Climbing Andean catfishes"],
    Atherinomoridae: ["Old World silverside (hardyhead)", "Old World silversides"],
    Atherinopsidae: ["New World silverside", "New World silversides"],
    Auchenipteridae: ["driftwood catfish", "Driftwood catfishes"],
    Badidae: ["chameleonfish (badid)", "Chameleonfishes (badids)"],
    Bagridae: ["bagrid catfish", "Bagrid catfishes"],
    Balistidae: ["triggerfish", "Triggerfishes"],
    Balitoridae: ["hillstream loach", "Hillstream loaches"],
    Barbuccidae: ["fire-eyed loach", "Fire-eyed loaches"],
    Bedotiidae: ["Madagascar rainbowfish", "Madagascar rainbowfishes"],
    Bathylagidae: ["deep-sea smelt", "Deep-sea smelts"],
    Batrachoididae: ["toadfish or midshipman", "Toadfishes & midshipmen"],
    Belonidae: ["needlefish", "Needlefishes"],
    Bembropidae: ["duckbill flathead", "Duckbills"],
    Blenniidae: ["combtooth blenny", "Combtooth blennies"],
    Bothidae: ["lefteye flounder (flatfish)", "Lefteye flounders"],
    Botiidae: ["botia loach (clown & yoyo loaches)", "Botia loaches"],
    Bramidae: ["pomfret", "Pomfrets"],
    Bregmacerotidae: ["codlet", "Codlets"],
    Bryconidae: ["brycon or dorado (characin)", "Brycons & dorados"],
    Butidae: ["sleeper goby", "Sleeper gobies"],
    Bythitidae: ["viviparous brotula", "Viviparous brotulas"],
    Caesionidae: ["fusilier", "Fusiliers"],
    Callichthyidae: ["armored catfish", "Armored catfishes"],
    Callionymidae: ["dragonet", "Dragonets"],
    Carangidae: ["jack, pompano, or amberjack", "Jacks, pompanos & amberjacks"],
    Carapidae: ["pearlfish", "Pearlfishes"],
    Carcharhinidae: ["requiem shark (bull, tiger, or reef shark)", "Requiem sharks"],
    Catostomidae: ["sucker", "Suckers"],
    Centrarchidae: ["sunfish or black bass", "Sunfishes & black basses"],
    Centrolophidae: ["medusafish or ruff", "Medusafishes"],
    Centrophoridae: ["gulper shark", "Gulper sharks"],
    Centropomidae: ["snook", "Snooks"],
    Cetomimidae: ["whalefish", "Whalefishes"],
    Cetopsidae: ["whale catfish", "Whale catfishes"],
    Chacidae: ["frogmouth catfish", "Frogmouth catfishes"],
    Chaenopsidae: ["tube blenny", "Tube blennies"],
    Chaetodontidae: ["butterflyfish", "Butterflyfishes"],
    Chalceidae: ["chalceus (characin)", "Chalceus characins"],
    Chanidae: ["milkfish", "Milkfishes"],
    Channichthyidae: ["crocodile icefish", "Crocodile icefishes"],
    Channidae: ["snakehead", "Snakeheads"],
    Characidae: ["tetra or characin", "Tetras & characins"],
    Chaunacidae: ["coffinfish (sea toad)", "Coffinfishes"],
    Cheilodactylidae: ["morwong", "Morwongs"],
    Chiasmodontidae: ["swallower", "Swallowers"],
    Chilodidae: ["headstander (characin)", "Headstanders"],
    Chimaeridae: ["shortnose chimaera (ratfish)", "Shortnose chimaeras"],
    Chirocentridae: ["wolf herring", "Wolf herrings"],
    Chlopsidae: ["false moray eel", "False moray eels"],
    Cichlidae: ["cichlid", "Cichlids"],
    Cirrhitidae: ["hawkfish", "Hawkfishes"],
    Clariidae: ["airbreathing catfish (walking catfish)", "Airbreathing catfishes"],
    Claroteidae: ["African bagrid catfish", "African bagrid catfishes"],
    Clinidae: ["kelp blenny", "Kelp blennies"],
    Clupeidae: ["herring, sardine, or sprat", "Herrings & sardines"],
    Cobitidae: ["true loach (spined or weather loach)", "True loaches"],
    Congridae: ["conger eel", "Conger eels"],
    Coryphaenidae: ["dolphinfish (mahi-mahi)", "Dolphinfishes (mahi-mahi)"],
    Cottidae: ["sculpin", "Sculpins"],
    Craterocephalidae: ["hardyhead silverside", "Hardyhead silversides"],
    Crenuchidae: ["South American darter (characin)", "South American darters"],
    Ctenoluciidae: ["pike-characin (hujeta)", "Pike-characins"],
    Curimatidae: ["toothless characin", "Toothless characins"],
    Cyclopteridae: ["lumpsucker", "Lumpsuckers"],
    Cynodontidae: ["dogtooth characin (payara)", "Dogtooth characins"],
    Cynoglossidae: ["tonguefish (flatfish)", "Tonguefishes"],
    Cyprinidae: ["carp, minnow, or barb", "Carps, minnows & barbs"],
    Cyprinodontidae: ["pupfish", "Pupfishes"],
    Dactylopteridae: ["flying gurnard", "Flying gurnards"],
    Danionidae: ["danio or rasbora", "Danios & rasboras"],
    Dactyloscopidae: ["sand stargazer", "Sand stargazers"],
    Dasyatidae: ["whiptail stingray", "Whiptail stingrays"],
    Datnioididae: ["tigerfish (datnoid)", "Tigerfishes (datnoids)"],
    Dinematichthyidae: ["viviparous brotula", "Viviparous brotulas"],
    Diodontidae: ["porcupinefish (burrfish)", "Porcupinefishes"],
    Distichodontidae: ["African distichodontid (characin)", "African distichodontids"],
    Doradidae: ["thorny catfish (talking catfish)", "Thorny catfishes"],
    Dorosomatidae: ["gizzard shad or sardine", "Gizzard shads & sardines"],
    Echeneidae: ["remora (sharksucker)", "Remoras"],
    Ehiravidae: ["Asian river sprat", "Asian river sprats"],
    Elassomatidae: ["pygmy sunfish", "Pygmy sunfishes"],
    Electrophoridae: ["electric eel", "Electric eels"],
    Eleotridae: ["sleeper goby", "Sleeper gobies"],
    Elopidae: ["ladyfish (tenpounder)", "Ladyfishes"],
    Embiotocidae: ["surfperch", "Surfperches"],
    Engraulidae: ["anchovy", "Anchovies"],
    Ephippidae: ["spadefish or marine batfish", "Spadefishes & marine batfishes"],
    Epigonidae: ["deepwater cardinalfish", "Deepwater cardinalfishes"],
    Epinephelidae: ["grouper", "Groupers"],
    Erethistidae: ["South Asian river catfish", "South Asian river catfishes"],
    Erythrinidae: ["trahira or wolf fish (characin)", "Trahiras & wolf fishes"],
    Esocidae: ["pike or pickerel", "Pikes & pickerels"],
    Etmopteridae: ["lantern shark", "Lantern sharks"],
    Exocoetidae: ["flying fish", "Flying fishes"],
    Fluviphylacidae: ["Amazonian lampeye killifish", "Amazonian lampeyes"],
    Fundulidae: ["topminnow or North American killifish", "Topminnows & North American killifishes"],
    Gadidae: ["cod or haddock", "Cods & haddocks"],
    Galaxiidae: ["galaxiid (mudfish or whitebait)", "Galaxiids"],
    Gasteropelecidae: ["freshwater hatchetfish", "Freshwater hatchetfishes"],
    Gasterosteidae: ["stickleback", "Sticklebacks"],
    Gempylidae: ["snake mackerel", "Snake mackerels"],
    Gerreidae: ["mojarra", "Mojarras"],
    Gigantactinidae: ["whipnose anglerfish", "Whipnose anglerfishes"],
    Ginglymostomatidae: ["nurse shark", "Nurse sharks"],
    Glaucostegidae: ["giant guitarfish", "Giant guitarfishes"],
    Gobiesocidae: ["clingfish", "Clingfishes"],
    Gobiidae: ["goby", "Gobies"],
    Gobionidae: ["gudgeon (carp relative)", "Gudgeons"],
    Gonorynchidae: ["beaked sandfish", "Beaked sandfishes"],
    Gonostomatidae: ["bristlemouth", "Bristlemouths"],
    Goodeidae: ["splitfin (livebearing goodeid)", "Splitfins"],
    Grammatidae: ["basslet (fairy basslet)", "Basslets (fairy basslets)"],
    Grammistidae: ["soapfish", "Soapfishes"],
    Gymnarchidae: ["aba (African electric knifefish)", "Abas"],
    Gymnotidae: ["banded knifefish or electric eel", "Banded knifefishes"],
    Gymnuridae: ["butterfly ray", "Butterfly rays"],
    Gyrinocheilidae: ["sucking loach (algae eater)", "Algae eaters"],
    Haemulidae: ["grunt or sweetlips", "Grunts & sweetlips"],
    Harpadontidae: ["Bombay duck or lizardfish", "Bombay ducks"],
    Harpagiferidae: ["spiny plunderfish", "Spiny plunderfishes"],
    Helostomatidae: ["kissing gourami", "Kissing gouramis"],
    Hemerocoetidae: ["sand diver", "Sand divers"],
    Hemiodontidae: ["hemiodontid characin", "Hemiodontid characins"],
    Hemiramphidae: ["halfbeak", "Halfbeaks"],
    Hemiscylliidae: ["bamboo or epaulette shark", "Bamboo & epaulette sharks"],
    Hepsetidae: ["African pike characin", "African pike characins"],
    Heptapteridae: ["Neotropical three-barbeled catfish", "Three-barbeled catfishes"],
    Heterodontidae: ["bullhead shark (horn shark)", "Bullhead sharks"],
    Heteropneustidae: ["air-sac catfish (stinging catfish)", "Air-sac catfishes"],
    Hexagrammidae: ["greenling or lingcod", "Greenlings & lingcods"],
    Himantolophidae: ["footballfish (deep-sea anglerfish)", "Footballfishes"],
    Hiodontidae: ["mooneye or goldeye", "Mooneyes & goldeyes"],
    Holocentridae: ["squirrelfish or soldierfish", "Squirrelfishes & soldierfishes"],
    Horabagridae: ["sun catfish", "Sun catfishes"],
    Hypopomidae: ["bluntnose knifefish", "Bluntnose knifefishes"],
    Ictaluridae: ["North American catfish (channel, bullhead, or madtom)", "North American catfishes"],
    Iguanodectidae: ["lizard tetra (characin)", "Lizard tetras"],
    Ipnopidae: ["deep-sea tripodfish", "Tripodfishes"],
    Istiophoridae: ["marlin or sailfish", "Marlins & sailfishes"],
    Kneriidae: ["African shellear or kneria", "African knerias"],
    Kyphosidae: ["sea chub (rudderfish)", "Sea chubs"],
    Labridae: ["wrasse or parrotfish", "Wrasses & parrotfishes"],
    Labrisomidae: ["labrisomid blenny", "Labrisomid blennies"],
    Lamnidae: ["mackerel shark (great white, mako, porbeagle)", "Mackerel sharks"],
    Latidae: ["Nile perch or barramundi", "Nile perches & barramundi"],
    Lebiasinidae: ["pencilfish or splashing tetra", "Pencilfishes & splashing tetras"],
    Leiognathidae: ["ponyfish (slipmouth)", "Ponyfishes"],
    Lepidarchidae: ["jellybean tetra (African characin)", "African tetras"],
    Lepidosirenidae: ["South American lungfish", "South American lungfishes"],
    Lepisosteidae: ["gar", "Gars"],
    Lethrinidae: ["emperor (bream)", "Emperors"],
    Leuciscidae: ["minnow, dace, or chub", "Minnows, daces & chubs"],
    Linophrynidae: ["leftvent anglerfish (sea devil)", "Leftvent anglerfishes"],
    Liparidae: ["snailfish", "Snailfishes"],
    Lophiidae: ["goosefish or monkfish", "Goosefishes & monkfishes"],
    Loricariidae: ["suckermouth catfish (pleco)", "Suckermouth catfishes (plecos)"],
    Lotidae: ["burbot or ling", "Burbots & lings"],
    Lutjanidae: ["snapper", "Snappers"],
    Macrouridae: ["grenadier (rattail)", "Grenadiers (rattails)"],
    Malacanthidae: ["tilefish", "Tilefishes"],
    Malapteruridae: ["electric catfish", "Electric catfishes"],
    Mastacembelidae: ["spiny eel", "Spiny eels"],
    Megalopidae: ["tarpon", "Tarpons"],
    Melamphaidae: ["bigscale (ridgehead)", "Bigscales"],
    Melanotaeniidae: ["rainbowfish", "Rainbowfishes"],
    Merlucciidae: ["merlucciid hake", "Merlucciid hakes"],
    Microdesmidae: ["wormfish or dartfish", "Wormfishes & dartfishes"],
    Microstomatidae: ["pencil smelt", "Pencil smelts"],
    Mochokidae: ["squeaker or upside-down catfish", "Squeaker catfishes"],
    Molidae: ["ocean sunfish (mola)", "Ocean sunfishes"],
    Monacanthidae: ["filefish", "Filefishes"],
    Monodactylidae: ["moony (fingerfish)", "Moonies (fingerfishes)"],
    Moridae: ["morid cod", "Morid cods"],
    Mormyridae: ["elephantfish", "Elephantfishes"],
    Moronidae: ["temperate bass (striped or white bass)", "Temperate basses"],
    Mugilidae: ["mullet", "Mullets"],
    Mullidae: ["goatfish", "Goatfishes"],
    Muraenidae: ["moray eel", "Moray eels"],
    Myctophidae: ["lanternfish", "Lanternfishes"],
    Myliobatidae: ["eagle ray", "Eagle rays"],
    Myxinidae: ["hagfish", "Hagfishes"],
    Nandidae: ["Asian leaf fish", "Asian leaf fishes"],
    Narcinidae: ["numbfish (electric ray)", "Numbfishes"],
    Narkidae: ["sleeper ray (electric ray)", "Sleeper rays"],
    Nemacheilidae: ["stone loach", "Stone loaches"],
    Nemipteridae: ["threadfin bream or spinecheek", "Threadfin breams"],
    Neoceratodontidae: ["Australian lungfish", "Australian lungfishes"],
    Nettastomatidae: ["duckbill eel", "Duckbill eels"],
    Nothobranchiidae: ["African killifish", "African killifishes"],
    Nototheniidae: ["cod icefish (notothen)", "Cod icefishes"],
    Notopteridae: ["Old World knifefish (featherback)", "Old World knifefishes"],
    Odontobutidae: ["freshwater sleeper", "Freshwater sleepers"],
    Ogcocephalidae: ["batfish", "Batfishes"],
    Oneirodidae: ["dreamer (deep-sea anglerfish)", "Dreamers"],
    Ophichthidae: ["snake eel", "Snake eels"],
    Ophidiidae: ["cusk-eel", "Cusk-eels"],
    Opisthoproctidae: ["barreleye (spookfish)", "Barreleyes"],
    Opistognathidae: ["jawfish", "Jawfishes"],
    Orectolobidae: ["wobbegong shark", "Wobbegong sharks"],
    Osmeridae: ["true smelt", "True smelts"],
    Osphronemidae: ["gourami or betta", "Gouramis & bettas"],
    Osteoglossidae: ["arowana", "Arowanas"],
    Ostraciidae: ["boxfish or cowfish", "Boxfishes & cowfishes"],
    Pangasiidae: ["shark catfish (pangasius)", "Shark catfishes"],
    Pantanodontidae: ["coastal lampeye killifish", "Coastal lampeyes"],
    Pantodontidae: ["African butterflyfish", "African butterflyfishes"],
    Paralepididae: ["barracudina", "Barracudinas"],
    Paralichthyidae: ["sand flounder (flatfish)", "Sand flounders"],
    Parodontidae: ["scrapetooth (characin)", "Scrapeteeth"],
    Pegasidae: ["seamoth", "Seamoths"],
    Pempheridae: ["sweeper", "Sweepers"],
    Pentanchidae: ["deepwater catshark", "Deepwater catsharks"],
    Percichthyidae: ["temperate perch", "Temperate perches"],
    Percidae: ["perch, walleye, or darter", "Perches, walleyes & darters"],
    Percopsidae: ["trout-perch", "Trout-perches"],
    Peristediidae: ["armored searobin", "Armored searobins"],
    Petromyzontidae: ["northern lamprey", "Northern lampreys"],
    Phallostethidae: ["priapium fish", "Priapium fishes"],
    Pholidichthyidae: ["engineer goby (convict blenny)", "Engineer gobies"],
    Phractolaemidae: ["hingemouth", "Hingemouths"],
    Pimelodidae: ["long-whiskered catfish", "Long-whiskered catfishes"],
    Pinguipedidae: ["sandperch", "Sandperches"],
    Platycephalidae: ["flathead", "Flatheads"],
    Platyrhinidae: ["thornback ray", "Thornback rays"],
    Platytroctidae: ["tubeshoulder", "Tubeshoulders"],
    Plesiopidae: ["roundhead or comet", "Roundheads & comets"],
    Pleuronectidae: ["righteye flounder or halibut", "Righteye flounders & halibuts"],
    Plotosidae: ["eeltail catfish", "Eeltail catfishes"],
    Poeciliidae: ["livebearer (guppy, molly, or swordtail)", "Livebearers (guppies, mollies, swordtails)"],
    Polycentridae: ["South American leaf fish", "South American leaf fishes"],
    Polynemidae: ["threadfin", "Threadfins"],
    Polyodontidae: ["paddlefish", "Paddlefishes"],
    Polypteridae: ["bichir or reedfish", "Bichirs & reedfishes"],
    Pomacanthidae: ["marine angelfish", "Marine angelfishes"],
    Pomacentridae: ["damselfish or clownfish", "Damselfishes & clownfishes"],
    Potamotrygonidae: ["freshwater river stingray", "Freshwater stingrays"],
    Priacanthidae: ["bigeye", "Bigeyes"],
    Pristidae: ["sawfish", "Sawfishes"],
    Pristigasteridae: ["longfin herring", "Longfin herrings"],
    Pristolepididae: ["Malayan leaffish", "Malayan leaffishes"],
    Prochilodontidae: ["flannel-mouth characin (curimata)", "Flannel-mouth characins"],
    Profundulidae: ["Central American killifish", "Central American killifishes"],
    Protopteridae: ["African lungfish", "African lungfishes"],
    Pseudochromidae: ["dottyback", "Dottybacks"],
    Pseudomugilidae: ["blue-eye rainbowfish", "Blue-eye rainbowfishes"],
    Pseudopimelodidae: ["bumblebee catfish", "Bumblebee catfishes"],
    Psilorhynchidae: ["mountain carp (torrent minnow)", "Mountain carps"],
    Psychrolutidae: ["fathead sculpin (blobfish)", "Fathead sculpins"],
    Rachycentridae: ["cobia", "Cobias"],
    Rajidae: ["hardnose skate", "Hardnose skates"],
    Retropinnidae: ["southern smelt", "Southern smelts"],
    Rhamphichthyidae: ["sand knifefish", "Sand knifefishes"],
    Rhincodontidae: ["whale shark", "Whale sharks"],
    Rhinidae: ["wedgefish (shark ray)", "Wedgefishes"],
    Rhinobatidae: ["guitarfish", "Guitarfishes"],
    Rhinopteridae: ["cownose ray", "Cownose rays"],
    Rivulidae: ["South American killifish", "South American killifishes"],
    Salangidae: ["icefish (noodlefish)", "Asian icefishes"],
    Salmonidae: ["trout, salmon, char, or whitefish", "Trouts, salmons & whitefishes"],
    Samaridae: ["crested flounder (flatfish)", "Crested flounders"],
    Scatophagidae: ["scat", "Scats"],
    Schilbeidae: ["African schilbid catfish", "African schilbid catfishes"],
    Sciaenidae: ["drum, croaker, or seatrout", "Drums, croakers & seatrouts"],
    Scomberesocidae: ["saury", "Sauries"],
    Scombridae: ["tuna, mackerel, or bonito", "Tunas, mackerels & bonitos"],
    Scorpaenidae: ["scorpionfish or lionfish", "Scorpionfishes & lionfishes"],
    Scyliorhinidae: ["catshark", "Catsharks"],
    Sebastidae: ["rockfish or ocean perch", "Rockfishes"],
    Serranidae: ["sea bass or basslet", "Sea basses & basslets"],
    Serrasalmidae: ["piranha, pacu, or silver dollar", "Piranhas & pacus"],
    Siganidae: ["rabbitfish", "Rabbitfishes"],
    Sillaginidae: ["smelt-whiting (sillago)", "Smelt-whitings"],
    Siluridae: ["sheatfish or glass catfish", "Sheatfishes & glass catfishes"],
    Sisoridae: ["hillstream catfish", "Hillstream catfishes"],
    Soleidae: ["true sole (flatfish)", "True soles"],
    Sparidae: ["porgy or sea bream", "Porgies & sea breams"],
    Sphyraenidae: ["barracuda", "Barracudas"],
    Sphyrnidae: ["hammerhead shark", "Hammerhead sharks"],
    Squalidae: ["dogfish shark", "Dogfish sharks"],
    Squatinidae: ["angelshark", "Angelsharks"],
    Stegostomatidae: ["zebra shark", "Zebra sharks"],
    Sternoptychidae: ["marine hatchetfish", "Marine hatchetfishes"],
    Sternopygidae: ["glass knifefish", "Glass knifefishes"],
    Stevardiidae: ["tetra or glandulocaudine characin", "Tetras & characins"],
    Stichaeidae: ["prickleback", "Pricklebacks"],
    Stomiidae: ["barbeled dragonfish", "Barbeled dragonfishes"],
    Synagropidae: ["splitfin", "Oceanic splitfins"],
    Synanceiidae: ["stonefish", "Stonefishes"],
    Synaphobranchidae: ["cutthroat eel", "Cutthroat eels"],
    Synbranchidae: ["swamp eel", "Swamp eels"],
    Syngnathidae: ["pipefish or seahorse", "Pipefishes & seahorses"],
    Synodontidae: ["lizardfish", "Lizardfishes"],
    Telmatherinidae: ["Sulawesi sailfin silverside", "Sulawesi sailfin silversides"],
    Terapontidae: ["grunter (tigerperch)", "Grunters"],
    Tetraodontidae: ["pufferfish", "Pufferfishes"],
    Tetrarogidae: ["waspfish", "Waspfishes"],
    Tincidae: ["tench (carp relative)", "Tenches"],
    Torpedinidae: ["torpedo electric ray", "Torpedo electric rays"],
    Toxotidae: ["archerfish", "Archerfishes"],
    Trachichthyidae: ["slimehead or roughy", "Slimeheads & roughies"],
    Triacanthodidae: ["spikefish", "Spikefishes"],
    Triakidae: ["houndshark", "Houndsharks"],
    Trichiuridae: ["cutlassfish (hairtail)", "Cutlassfishes"],
    Trichomycteridae: ["pencil or parasitic catfish (candiru)", "Pencil catfishes"],
    Triglidae: ["searobin (gurnard)", "Searobins & gurnards"],
    Triportheidae: ["hatchet characin", "Hatchet characins"],
    Tripterygiidae: ["triplefin blenny", "Triplefin blennies"],
    Trygonorrhinidae: ["banjo ray (fiddler ray)", "Banjo rays"],
    Umbridae: ["mudminnow", "Mudminnows"],
    Uranoscopidae: ["stargazer", "Stargazers"],
    Urolophidae: ["stingaree (round stingray)", "Stingarees"],
    Urotrygonidae: ["American round stingray", "Round stingrays"],
    Vaillantellidae: ["longfin loach", "Longfin loaches"],
    Valenciidae: ["Mediterranean Valencia killifish", "Valencia killifishes"],
    Xenocyprididae: ["East Asian minnow or carp", "East Asian minnows & carps"],
    Xiphiidae: ["swordfish", "Swordfishes"],
    Zanclidae: ["Moorish idol", "Moorish idols"],
    Zenarchopteridae: ["viviparous halfbeak", "Viviparous halfbeaks"],
    Zoarcidae: ["eelpout", "Eelpouts"],
  };

  const DE_ORDER_GROUP_LABELS = {
    Acipenseriformes: ["Störartiger", "Störartige"],
    Anabantiformes: ["Labyrinthfisch / Schlangenkopf", "Labyrinthfische"],
    Anguilliformes: ["Aalartiger", "Aale"],
    Atheriniformes: ["Ährenfisch / Regenbogenfisch", "Ährenfische & Regenbogenfische"],
    Carcharhiniformes: ["Grundhai", "Grundhaie"],
    Centrarchiformes: ["Sonnenbarsch / Schwarzbarsch", "Sonnenbarsche & Verwandte"],
    Characiformes: ["Salmler", "Salmler"],
    Cichliformes: ["Buntbarsch", "Buntbarsche"],
    Cypriniformes: ["Karpfenfisch / Schmerle", "Karpfenfische & Schmerlen"],
    Cyprinodontiformes: ["Zahnkärpfling / Killifisch", "Zahnkärpflinge & Killifische"],
    Esociformes: ["Hecht / Hundsfisch", "Hechte & Hundsfische"],
    Gobiiformes: ["Grundel", "Grundeln"],
    Lepisosteiformes: ["Knochenhecht", "Knochenhechte"],
    Myliobatiformes: ["Stechrochen", "Stechrochen"],
    Osteoglossiformes: ["Knochenzüngler / Elefantenfisch", "Knochenzüngler"],
    Perciformes: ["Barsch", "Barschartige"],
    Pleuronectiformes: ["Plattfisch", "Plattfische"],
    Polypteriformes: ["Flösselhecht", "Flösselhechte"],
    Salmoniformes: ["Lachsfisch", "Lachsfische"],
    Scombriformes: ["Thunfisch / Makrele", "Thunfische & Makrelen"],
    Siluriformes: ["Wels", "Welse"],
    Syngnathiformes: ["Seenadel / Seepferdchen", "Seenadeln & Seepferdchen"],
    Tetraodontiformes: ["Kugelfisch", "Kugelfische"],
  };

  const DE_FAMILY_GROUP_LABELS = {
    Acanthuridae: ["Doktorfisch", "Doktorfische"],
    Acestrorhamphidae: ["Salmler", "Salmler"],
    Acheilognathidae: ["Bitterling", "Bitterlinge"],
    Acipenseridae: ["Stör", "Störe"],
    Alestidae: ["Afrikanischer Salmler", "Afrikanische Salmler"],
    Anabantidae: ["Buschfisch / Kletterfisch", "Buschfische"],
    Anguillidae: ["Flussaal", "Flussaale"],
    Aphaniidae: ["Mittelmeerkärpfling", "Mittelmeerkärpflinge"],
    Aplocheilidae: ["Asiatischer Hechtling", "Asiatische Hechtlinge"],
    Apogonidae: ["Kardinalbarsch", "Kardinalbarsche"],
    Bagridae: ["Stachelwels", "Stachelwelse"],
    Balitoridae: ["Flossensauger", "Flossensauger"],
    Bedotiidae: ["Madagaskar-Ährenfisch", "Madagaskar-Ährenfische"],
    Blenniidae: ["Schleimfisch", "Schleimfische"],
    Botiidae: ["Prachtschmerle / Schmerle", "Schmerlen"],
    Callichthyidae: ["Panzerwels", "Panzerwelse"],
    Callionymidae: ["Leierfisch", "Leierfische"],
    Catostomidae: ["Saugkarpfen", "Saugkarpfen"],
    Centrarchidae: ["Sonnenbarsch / Schwarzbarsch", "Sonnenbarsche"],
    Chaetodontidae: ["Falterfisch", "Falterfische"],
    Channidae: ["Schlangenkopffisch", "Schlangenkopffische"],
    Characidae: ["Salmler", "Salmler"],
    Cichlidae: ["Buntbarsch", "Buntbarsche"],
    Clariidae: ["Raubwels", "Raubwelse"],
    Cobitidae: ["Schmerle", "Schmerlen"],
    Cottidae: ["Groppe", "Groppen"],
    Cyprinidae: ["Karpfenfisch", "Karpfenfische"],
    Cyprinodontidae: ["Wüstenkärpfling", "Wüstenkärpflinge"],
    Danionidae: ["Bärbling / Danio", "Bärblinge & Danios"],
    Doradidae: ["Dornwels", "Dornwelse"],
    Elassomatidae: ["Zwergschwarzbarsch", "Zwergschwarzbarsche"],
    Esocidae: ["Hecht", "Hechte"],
    Fundulidae: ["Nordamerikanischer Killifisch", "Nordamerikanische Killifische"],
    Gasteropelecidae: ["Beilbauchsalmler", "Beilbauchsalmler"],
    Gasterosteidae: ["Stichling", "Stichlinge"],
    Gobiidae: ["Grundel", "Grundeln"],
    Goodeidae: ["Hochlandkärpfling", "Hochlandkärpflinge"],
    Grammatidae: ["Feenbarsch", "Feenbarsche"],
    Gyrinocheilidae: ["Saugschmerle", "Saugschmerlen"],
    Helostomatidae: ["Küssender Gurami", "Küssende Guramis"],
    Ictaluridae: ["Nordamerikanischer Wels", "Nordamerikanische Welse"],
    Labridae: ["Lippfisch", "Lippfische"],
    Lebiasinidae: ["Schlanksalmler / Ziersalmler", "Schlanksalmler"],
    Lepisosteidae: ["Knochenhecht", "Knochenhechte"],
    Leuciscidae: ["Weißfisch / Elritze", "Weißfische & Elritzen"],
    Loricariidae: ["Harnischwels", "Harnischwelse"],
    Melanotaeniidae: ["Regenbogenfisch", "Regenbogenfische"],
    Microdesmidae: ["Pfeilgrundel / Schwertgrundel", "Pfeilgrundeln"],
    Mochokidae: ["Fiederbartwels", "Fiederbartwelse"],
    Monodactylidae: ["Flossenblatt", "Flossenblätter"],
    Mormyridae: ["Nilhecht / Elefantenfisch", "Nilhechte"],
    Nemacheilidae: ["Bachschmerle", "Bachschmerlen"],
    Nothobranchiidae: ["Afrikanischer Killifisch", "Afrikanische Killifische"],
    Osphronemidae: ["Labyrinthfisch", "Labyrinthfische"],
    Osteoglossidae: ["Arowana / Knochenzüngler", "Knochenzüngler"],
    Percidae: ["Barsch / Zander", "Barsche"],
    Pimelodidae: ["Antennenwels (Südamerika)", "Antennenwelse"],
    Poeciliidae: ["Lebendgebärender Zahnkarpfen", "Lebendgebärende Zahnkarpfen"],
    Polypteridae: ["Flösselhecht", "Flösselhechte"],
    Pomacanthidae: ["Kaiserfisch", "Kaiserfische"],
    Pomacentridae: ["Riffbarsch / Anemonenfisch", "Riffbarsche & Anemonenfische"],
    Potamotrygonidae: ["Süßwasserstechrochen", "Süßwasserstechrochen"],
    Protopteridae: ["Afrikanischer Lungenfisch", "Afrikanische Lungenfische"],
    Pseudomugilidae: ["Blauauge", "Blauaugen"],
    Rivulidae: ["Südamerikanischer Killifisch", "Südamerikanische Killifische"],
    Salmonidae: ["Lachsfisch (Forelle / Lachs)", "Lachsfische"],
    Scatophagidae: ["Argusfisch", "Argusfische"],
    Scombridae: ["Thunfisch / Makrele", "Thunfische & Makrelen"],
    Scorpaenidae: ["Drachenkopf / Rotfeuerfisch", "Drachenköpfe"],
    Serrasalmidae: ["Piranha / Scheibensalmler", "Piranhas & Scheibensalmler"],
    Siluridae: ["Echter Wels", "Echte Welse"],
    Stevardiidae: ["Salmler", "Salmler"],
    Tetraodontidae: ["Kugelfisch", "Kugelfische"],
    Tincidae: ["Schleie", "Schleien"],
    Toxotidae: ["Schützenfisch", "Schützenfische"],
    Xenocyprididae: ["Ostasiatischer Karpfenfisch", "Ostasiatische Karpfenfische"],
    Zanclidae: ["Halfterfisch", "Halfterfische"],
  };

  function describeTaxonGroup(taxon, opts) {
    if (!taxon) return "";
    const uiLang = waterUiLang();
    if (uiLang !== "en" && uiLang !== "de") return "";
    const orderMap = uiLang === "de" ? DE_ORDER_GROUP_LABELS : ORDER_GROUP_LABELS;
    const familyMap = uiLang === "de" ? DE_FAMILY_GROUP_LABELS : FAMILY_GROUP_LABELS;
    const rank = String(taxon.rank || "").toLowerCase();
    const name = String(taxon.accepted_name || taxon.name || "").trim();
    const lineage = Array.isArray(taxon.lineage) ? taxon.lineage : [];
    const findRank = r => lineage.find(n => String(n?.rank || "").toLowerCase() === r)?.name || "";
    let pair = null;
    if (rank === "order") {
      pair = orderMap[name] || null;
    } else if (rank === "family") {
      pair = familyMap[name] || orderMap[findRank("order")] || null;
    } else if (rank === "genus" || rank === "species") {
      const fam = findRank("family");
      const ord = findRank("order");
      pair = (fam && familyMap[fam]) || (ord && orderMap[ord]) || null;
    }
    if (!pair) return "";
    if (rank === "family" || rank === "order") return pair[1];
    if (uiLang === "de") return pair[0];
    const style = opts?.style || "sentence";
    if (style === "short") return pair[0][0].toUpperCase() + pair[0].slice(1);
    const tpl = globalThis.fthI18n?.t?.("Type of {group}") || "Type of {group}";
    return tpl.replace("{group}", pair[0]);
  }

  globalThis.fthGroupLabels = {
    orders: ORDER_GROUP_LABELS,
    families: FAMILY_GROUP_LABELS,
    deOrders: DE_ORDER_GROUP_LABELS,
    deFamilies: DE_FAMILY_GROUP_LABELS,
  };
  globalThis.fthDescribeTaxonGroup = describeTaxonGroup;
  globalThis.fthFormatWaterRangeTitle = formatWaterRangeTitle;
  globalThis.fthFormatWaterRange=formatWaterRange;
  globalThis.fthBuildLiteratureLinks=buildLiteratureLinks;
  globalThis.fthReferencePresentation=referencePresentation;
  globalThis.fthBuildTaxonExternalLinks=buildTaxonExternalLinks;
  globalThis.fthColXrChecklist=COL_XR_CHECKLIST;
})();
