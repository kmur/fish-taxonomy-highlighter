(() => {
  if (globalThis.fthPreviewVersion === 19) return;
  globalThis.fthPreviewVersion = 19;
  const sourceTooltips = {
    col: "Catalogue of Life — official accepted name & synonyms",
    gbif: "GBIF — global wild occurrence records",
    fishbase: "FishBase — biology, size, and habitat profile",
    inat: "iNaturalist — community observations & photos",
    iucn: "IUCN Red List — global conservation assessment",
    basinmap: "BasinMap — river-basin distribution map",
    bhl: "Biodiversity Heritage Library — historical scientific papers",
    "bhl-synonym": "Biodiversity Heritage Library — historical scientific papers",
    wikipedia: "Wikipedia — encyclopedia overview",
  };
  const tipFor = (key) => sourceTooltips[key] ? (globalThis.fthI18n?.t?.(sourceTooltips[key]) || sourceTooltips[key]) : "";
  void globalThis.fthI18n?.start();
  const styles = `
    :host { all: initial; position: fixed !important; z-index: 2147483647 !important;
      font-family: system-ui, sans-serif !important; pointer-events: auto;
      --bg: #ffffff; --text: #14243a; --border: #9fb4cc; --shadow: #00000040;
      --rank: #245895; --syn: #334155; --syn-old: #92400e; --syn-arrow: #2463b4; --syn-cur: #14243a;
      --muted: #45586e; --line: #d7e1ec; --link: #1b58a5;
      --ref-bg: #eef4fb; --ref-border: #b9cce2; --ref-text: #1f4f8a;
      --trait-bg: #f1f5fa; --trait-border: #c3d1e1; --trait-text: #14243a;
      --threat-bg: #fbe6e9; --threat-border: #d99aa4; --threat-text: #7a1f2c;
      --aka-bg: #e4f4ea; --aka-border: #9fd0b2; --aka-text: #145c36;
      --copy-text: #2f4a68; --copy-border: #a8bbd1; --split-line: #d7e1ec;
      --bm-bg: #f8fafc; --bm-border: #cbd5e1; --bm-text: #475569;
      --bm-on-bg: #fefce8; --bm-on-border: #eab308; --bm-on-text: #b45309;
      --bmap-narrow-bg: #eff6ff; --bmap-narrow-border: #bfdbfe; --bmap-narrow-text: #1d4ed8;
      --bmap-inv-bg: #fff7ed; --bmap-inv-border: #fdba74; --bmap-inv-text: #9a3412;
      --bmap-sens-bg: #fef2f2; --bmap-sens-border: #fecaca; --bmap-sens-text: #991b1b;
      --prov-bg: #fff3d6; --prov-border: #e0be70; --prov-text: #734c0d; }
    :host([data-theme="dark"]) {
      --bg: #162741; --text: #f4f8ff; --border: #3a5578; --shadow: #00000080;
      --rank: #a6cbff; --syn: #dbeafe; --syn-old: #fde68a; --syn-arrow: #93c5fd; --syn-cur: #f4f8ff;
      --muted: #c5d4e9; --line: #405777; --link: #a9d1ff;
      --ref-bg: #283e5c; --ref-border: #496586; --ref-text: #c4dfff;
      --trait-bg: #243b55; --trait-border: #516a89; --trait-text: #f4f8ff;
      --threat-bg: #6d2934; --threat-border: #b96b77; --threat-text: #f4f8ff;
      --aka-bg: #244b38; --aka-border: #4b8461; --aka-text: #d7fce3;
      --copy-text: #dbe8f7; --copy-border: #496586; --split-line: #40577740;
      --bm-bg: #243b55; --bm-border: #496586; --bm-text: #cbd5e1;
      --bm-on-bg: #33270d; --bm-on-border: #ca8a04; --bm-on-text: #fde047;
      --bmap-narrow-bg: #1e3a5f; --bmap-narrow-border: #3b82f6; --bmap-narrow-text: #bfdbfe;
      --bmap-inv-bg: #43220d; --bmap-inv-border: #c2410c; --bmap-inv-text: #fed7aa;
      --bmap-sens-bg: #4c1722; --bmap-sens-border: #9f1239; --bmap-sens-text: #fecdd3;
      --prov-bg: #3b2d12; --prov-border: #a37a2c; --prov-text: #fde68a; }
    @media (prefers-color-scheme: dark) {
      :host(:not([data-theme="light"])) {
        --bg: #162741; --text: #f4f8ff; --border: #3a5578; --shadow: #00000080;
        --rank: #a6cbff; --syn: #dbeafe; --syn-old: #fde68a; --syn-arrow: #93c5fd; --syn-cur: #f4f8ff;
        --muted: #c5d4e9; --line: #405777; --link: #a9d1ff;
        --ref-bg: #283e5c; --ref-border: #496586; --ref-text: #c4dfff;
        --trait-bg: #243b55; --trait-border: #516a89; --trait-text: #f4f8ff;
        --threat-bg: #6d2934; --threat-border: #b96b77; --threat-text: #f4f8ff;
        --aka-bg: #244b38; --aka-border: #4b8461; --aka-text: #d7fce3;
        --copy-text: #dbe8f7; --copy-border: #496586; --split-line: #40577740;
        --bm-bg: #243b55; --bm-border: #496586; --bm-text: #cbd5e1;
        --bm-on-bg: #33270d; --bm-on-border: #ca8a04; --bm-on-text: #fde047;
        --bmap-narrow-bg: #1e3a5f; --bmap-narrow-border: #3b82f6; --bmap-narrow-text: #bfdbfe;
        --bmap-inv-bg: #43220d; --bmap-inv-border: #c2410c; --bmap-inv-text: #fed7aa;
        --bmap-sens-bg: #4c1722; --bmap-sens-border: #9f1239; --bmap-sens-text: #fecdd3;
        --prov-bg: #3b2d12; --prov-border: #a37a2c; --prov-text: #fde68a; }
    }
    :host([hidden]) { display: none !important; }
    .card { box-sizing: border-box; width: max-content; max-width: min(340px, calc(100vw - 20px));
      max-height: min(440px, calc(100vh - 20px)); overflow: auto; padding: 11px 13px; color: var(--text);
      background: var(--bg); border: 1px solid var(--border); border-radius: 9px;
      font: 12px/1.4 system-ui, sans-serif; box-shadow: 0 7px 24px var(--shadow); }
    .card-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .rank { color: var(--rank); font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; }
    .bookmark-btn { appearance: none; background: var(--bm-bg); color: var(--bm-text); border: 1px solid var(--bm-border);
      border-radius: 5px; font: inherit; font-size: 12px; line-height: 1.1; padding: 2px 6px; cursor: pointer; flex: 0 0 auto; }
    .bookmark-btn[aria-pressed="true"] { background: var(--bm-on-bg); border-color: var(--bm-on-border); color: var(--bm-on-text); }
    .name { font-size: 14px; font-weight: 650; margin: 3px 0 4px; overflow-wrap: anywhere; }
    .group-desc { font-size: 11.5px; color: var(--syn); margin: 0 0 4px; font-weight: 500; overflow-wrap: anywhere; }
    .synonym-map { margin: 2px 0 4px; font-size: 12px; color: var(--syn); overflow-wrap: anywhere; }
    .synonym-map .synonym-old { color: var(--syn-old); }
    .synonym-map .synonym-arrow { color: var(--syn-arrow); font-weight: 700; }
    .synonym-map .synonym-current { color: var(--syn-cur); font-weight: 650; }
    .written, .lineage { color: var(--muted); margin-top: 3px; overflow-wrap: anywhere; }
    .links { display: grid; gap: 5px; margin-top: 8px; padding-top: 7px; border-top: 1px solid var(--line); }
    a { color: var(--link); font-weight: 600; text-decoration: none; overflow-wrap: anywhere; }
    a:hover, a:focus-visible { text-decoration: underline; }
    [aria-busy="true"] { opacity: .6; }
    .reference-pills { display: flex; flex-wrap: wrap; gap: 5px; align-items: center; }
    .reference { display: inline-block; padding: 4px 8px; background: var(--ref-bg); border: 1px solid var(--ref-border);
      border-radius: 6px; color: var(--ref-text); font: 600 12px/1.4 system-ui,sans-serif; cursor: pointer; }
    .trait-row { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 6px; }
    .trait { border: 1px solid var(--trait-border); border-radius: 5px; font-size: 11px; padding: 2px 5px;
      background: var(--trait-bg); color: var(--trait-text); white-space: normal; line-height: 1.3; }
    .trait.threatened { background: var(--threat-bg); border-color: var(--threat-border); color: var(--threat-text); }
    .trait.provisional { background: var(--prov-bg); border-color: var(--prov-border); color: var(--prov-text); font-weight: 600; }
    .provisional-note { color: var(--prov-text); background: var(--prov-bg); border: 1px solid var(--prov-border); border-radius: 6px; padding: 4px 7px; margin-top: 5px; font-size: 11px; line-height: 1.35; }
    .basinmap-row { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; margin-top: 6px; font-size: 11px; color: var(--muted); }
    .basinmap-summary { font-variant-numeric: tabular-nums; }
    .bm-pill { display: inline-block; padding: 1px 6px; border-radius: 5px; border: 1px solid var(--trait-border); font-size: 10.5px; font-weight: 600; text-decoration: none; }
    .bm-pill-narrow { background: var(--bmap-narrow-bg); border-color: var(--bmap-narrow-border); color: var(--bmap-narrow-text); }
    .bm-pill-invasive { background: var(--bmap-inv-bg); border-color: var(--bmap-inv-border); color: var(--bmap-inv-text); }
    .bm-pill-sensitive { background: var(--bmap-sens-bg); border-color: var(--bmap-sens-border); color: var(--bmap-sens-text); }
    .bm-pill-also { background: var(--trait-bg); border-color: var(--trait-border); color: var(--link); }
    .primary { background: #2463b4; border-color: #2463b4; color: white; }
    .primary[data-source-key^="pack:"] { border-color:#f5b841; }
    .reference.aka-reference {background:var(--aka-bg);border-color:var(--aka-border);color:var(--aka-text);}
    .reference.aka-reference.primary {background:#187647;border-color:#187647;color:#fff;}
    .reference.copy-link {background:transparent;border-style:dashed;color:var(--copy-text);border-color:var(--copy-border);}
    .reference.literature-reference {background:var(--trait-bg);border-color:var(--trait-border);color:var(--muted);font-weight:550;font-size:11px;padding:3px 7px;}
    .card.split-card {max-height:min(360px,calc(100vh - 20px));}
    .split-links {gap:3px;margin-top:5px;padding-top:5px;}
    .split-candidate {display:grid;gap:2px;padding:3px 0;border-bottom:1px solid var(--split-line);}
    .split-candidate .candidate-name {font-weight:650;margin:0;font-size:12px;}
    .split-candidate .reference-pills {gap:3px;}
    .split-candidate .reference {font-size:11px;padding:1px 5px;}
    .split-candidate .limited-record {font-size:10.5px;color:inherit;font-weight:400;}
    .split-links>.copy-link {justify-self:start;font-size:11px;padding:2px 6px;}
    /* Invisible strip over the gap between badge and card: moving towards
       a link in the card does not close it. */
    .bridge { position: absolute; left: 0; right: 0; height: 14px; }
  `;

  function element(tag, className, value) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (value !== undefined) node.textContent = value;
    if(["name","lineage"].includes(className))node.dataset.noI18n="";
    return node;
  }

  globalThis.updateFishTaxonomyPrimary = function(node,record,mentions){
    const primary=globalThis.fthReferencePresentation?.(record,"preferred",mentions).primary;
    const url=primary?.url||record?.col;
    if(node.tagName!=="A"||!url)return;
    node.href=url;
    node.target="_blank";node.rel="noopener noreferrer";
    node.classList.toggle("fth-pack-primary",Boolean(primary?.isPack));
    node.classList.toggle("fth-aka-primary",Boolean(primary?.isAKA));
    node.classList.toggle("fth-basinmap-primary",primary?.sourceKey==="basinmap");
    node.setAttribute("aria-label","View "+record.name+" on "+((primary?.isPack||primary?.sourceKey==="basinmap")?primary.label:"Catalogue of Life"));
  };
  globalThis.wireFishTaxonomyPrimary = function(node, record, onResolved, mentions) {
    const primary=globalThis.fthReferencePresentation?.(record,"preferred",mentions).primary;
    const url=primary?.url||record?.col;
    const destLabel=(primary?.isPack||primary?.sourceKey==="basinmap")?primary.label:"Catalogue of Life";
    node.setAttribute("aria-label", (url ? "View " : "Resolve the CoL ID for ") +
      record.name + (url ? " on " + destLabel : ""));
    if (node.tagName === "A" && url) {
      globalThis.updateFishTaxonomyPrimary(node,record,mentions);
    } else {
      node.type = "button";
      node.addEventListener("click", async event => {
        event.preventDefault();
        if (node.getAttribute("aria-busy") === "true") return;
        node.setAttribute("aria-busy", "true");
        const compact=node.classList?.contains("fth-badge")||node.classList?.contains("pdf-badge");
        const setStatus=(status,label,detail)=>{
          node.dataset.fthColStatus=status;
          node.textContent=label;node.title=detail;
          node.setAttribute("aria-label",detail);
          globalThis.fthI18n?.apply(node);
        };
        const failures={
          offline:["Offline","Offline — lookup unavailable. Retry when connected."],
          timeout:["Retry","Lookup timed out. Retry when connected."],
          "network-error":["Retry","Network unavailable. Retry the lookup."],
          "service-error":["Retry","Lookup service unavailable. Try again later."],
          "no-match":["No match","No verified exact match. The locally matched name is unchanged."]
        };
        setStatus("pending",compact?"…":"Resolving…","Resolving CoL ID…");
        try {
          const answer = await chrome.runtime.sendMessage({type: "open-col", id: record.id});
          if (!answer?.ok) {
            const [short,detail]=failures[answer?.status]||failures["service-error"];
            setStatus(answer?.status||"service-error",short,detail);
            return;
          }
          Object.assign(record, answer.record);
          delete node.dataset.fthColStatus;
          node.title = "Verified Catalogue of Life record";
          node.textContent = compact ? "CoL ↗" : "Open CoL ↗";
          node.setAttribute("aria-label", "View " + record.name + " on Catalogue of Life");
          globalThis.fthI18n?.apply(node);
          onResolved?.();
          document.dispatchEvent(new CustomEvent("fth-resolved-col"));
        } catch {
          const [short,detail]=failures["service-error"];
          setStatus("service-error",short,detail);
        } finally { node.removeAttribute("aria-busy"); }
      });
    }
    return node;
  };

  function referenceLinks(record,mentions,split=false) {
    const group = element("div", "reference-pills");
    const pres = globalThis.fthReferencePresentation?.(record,"preferred",mentions) || {primary: null, links: []};
    if (!record.col) {
      group.append(globalThis.wireFishTaxonomyPrimary(element("button", "reference" + (pres.primary ? "" : " primary"), "Resolve CoL ID"), record, () => group.replaceWith(referenceLinks(record,mentions,split))));
    }
    const allUrls = [];
    for (const {label, url, sourceKey,primary,ref,isAKA} of pres.links) {
      if(split&&!["col","gbif","inat"].includes(sourceKey))continue;
      const anchor = element("a", "reference" + (primary ? " primary" : "")+(isAKA?" aka-reference":""), label + (ref?.shared_col?" · "+ref.name:"") + " ↗");
      anchor.setAttribute("data-source-key",sourceKey);
      anchor.href = url; allUrls.push(url);
      anchor.target = "_blank";
      anchor.rel = "noopener noreferrer";
      anchor.setAttribute("aria-label", "View " + record.name + " on " +
        (sourceKey === "col" ? "Catalogue of Life" : label));
      if(ref)anchor.dataset.noI18n="";
      else{const tip=tipFor(sourceKey);if(tip)anchor.title=tip;}
      group.append(anchor);
      if(ref&&ref.name!==ref.col_name&&!ref.shared_col){
        const note=element("span","written",ref.name+" ("+label+")");note.dataset.noI18n="";group.append(note);
      }
    }
    if(split)return group;
    if(typeof globalThis.fthBuildLiteratureLinks==="function"){
      for(const {label,url,sourceKey,synonym} of globalThis.fthBuildLiteratureLinks(record,mentions)){
        const anchor=element("a","reference literature-reference",label+" ↗");
        anchor.setAttribute("data-source-key",sourceKey);
        anchor.dataset.noI18n="";
        anchor.href=url;
        anchor.target="_blank";
        anchor.rel="noopener noreferrer";
        anchor.setAttribute("aria-label","Search "+(synonym||record.accepted_name||record.name)+" on "+(sourceKey==="wikipedia"?"Wikipedia":"Biodiversity Heritage Library"));
        const tip=tipFor(sourceKey);if(tip)anchor.title=tip;
        group.append(anchor);
      }
    }
    // Copy the main link (as in the AKA Species Linker card).
    const main=(globalThis.fthReferencePresentation?.(record,"preferred",mentions).primary)||null;
    if(main?.url){
      const copy=element("button","reference copy-link","Copy link");copy.type="button";
      copy.addEventListener("click",async()=>{
        try{await navigator.clipboard.writeText(main.url);copy.textContent=globalThis.fthI18n?.t?.("Copied")||"Copied";}
        catch{copy.textContent=globalThis.fthI18n?.t?.("Copy failed")||"Copy failed";}
        setTimeout(()=>{copy.textContent=globalThis.fthI18n?.t?.("Copy link")||"Copy link";},1500);
      });
      group.append(copy);
      // Every reference link, one per line.
      const urls=allUrls;
      if(urls.length>1){
        const all=element("button","reference copy-link","Copy all links");all.type="button";
        all.addEventListener("click",async()=>{
          try{await navigator.clipboard.writeText(urls.join("\n"));all.textContent=globalThis.fthI18n?.t?.("Copied")||"Copied";}
          catch{all.textContent=globalThis.fthI18n?.t?.("Copy failed")||"Copy failed";}
          setTimeout(()=>{all.textContent=globalThis.fthI18n?.t?.("Copy all links")||"Copy all links";},1500);
        });
        group.append(all);
      }
      const bmApi=globalThis.fthBasinMap;
      const citationText=bmApi?.formatTaxonCitation
        ? bmApi.formatTaxonCitation(record)
        : (()=>{
            const nm=String(record?.accepted_name||record?.name||"").trim();
            if(!nm)return "";
            const colUrl=String(record?.col||(record?.col_id?"https://www.catalogueoflife.org/data/taxon/"+encodeURIComponent(record.col_id):"")).trim();
            const base=nm+" — Catalogue of Life 2026-10-16 XR (https://doi.org/10.48580/dgzlf)";
            return colUrl?base+" ("+colUrl+")":base;
          })();
      if(citationText){
        const cite=element("button","reference copy-link","Copy citation");cite.type="button";
        cite.addEventListener("click",async()=>{
          try{await navigator.clipboard.writeText(citationText);cite.textContent=globalThis.fthI18n?.t?.("Copied")||"Copied";}
          catch{cite.textContent=globalThis.fthI18n?.t?.("Copy failed")||"Copy failed";}
          setTimeout(()=>{cite.textContent=globalThis.fthI18n?.t?.("Copy citation")||"Copy citation";},1500);
        });
        group.append(cite);
      }
    }
    return group;
  }

  globalThis.createFishTaxonomyPreview = function() {
    const host = document.createElement("div");
    host.dataset.fthPreview = "1";
    host.hidden = true;
    const shadow = host.attachShadow({mode: "closed"});
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(styles);
    shadow.adoptedStyleSheets = [sheet];
    const card = element("div", "card");
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-label", "Taxonomic match");
    const bridge = element("div", "bridge");
    shadow.append(bridge, card);
    globalThis.fthI18n?.observe(shadow);
    let bookmarksMap = {};
    const bmApi = globalThis.fthBasinMap;
    card.addEventListener("click", (event) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = event.target?.closest?.("a[href]");
      if (!anchor || anchor.hasAttribute("download")) return;
      if (bmApi?.isBasinMapSiteUrl?.(anchor.href) && globalThis.chrome?.runtime?.sendMessage) {
        event.preventDefault();
        try {
          const res = globalThis.chrome.runtime.sendMessage({ type: "fth-open-basinmap-tab", url: anchor.href });
          if (res?.catch) res.catch(() => { globalThis.open?.(anchor.href, "_blank", "noopener,noreferrer"); });
        } catch {
          globalThis.open?.(anchor.href, "_blank", "noopener,noreferrer");
        }
      }
    });
    let basinMapState = { enabled: false, doc: null, syncedAt: null, source: "disabled" };
    bmApi?.installBasinMapExternalProvider?.(() => basinMapState);
    const refreshBasinMapState = () => {
      try {
        if (!bmApi?.isBasinMapFeatureAvailable?.()) {
          basinMapState = { enabled: false, doc: null, syncedAt: null, source: "disabled" };
          return;
        }
        if (!globalThis.chrome?.runtime?.sendMessage) return;
        const res = globalThis.chrome.runtime.sendMessage({ type: "fth-basinmap-state" });
        if (res?.then) {
          void res.then((ans) => {
            if (ans && typeof ans === "object" && !ans.error) {
              if (ans.target) bmApi?.setActiveBasinMapTarget?.(ans.target);
              basinMapState = {
                enabled: ans.enabled === true && ans.available !== false,
                target: ans.target,
                siteOrigin: ans.siteOrigin,
                doc: ans.doc || null,
                syncedAt: ans.syncedAt || null,
                source: ans.source || "disabled",
              };
              document.dispatchEvent(new CustomEvent("fth-basinmap-updated"));
            }
          }).catch(() => {});
        }
      } catch {}
    };
    refreshBasinMapState();
    const bookmarkKey = rec => {
      if (!rec) return "";
      const col = typeof rec.col_id === "string" ? rec.col_id.trim() : "";
      if (col) return "col:" + col;
      const nm = String(rec.accepted_name || rec.name || "").trim();
      return nm ? "name:" + nm.toLowerCase() : "";
    };
    const applyTheme = v => {
      if (v === "light" || v === "dark") host.dataset.theme = v;
      else delete host.dataset.theme;
    };
    const applyTempUnit = v => { globalThis.fthTempUnit = v === "f" ? "f" : "c"; };
    try {
      const storage = globalThis.chrome?.storage;
      if (storage?.local) {
        void storage.local.get(["uiTheme", "tempUnit", "fthBookmarks"]).then(res => {
          applyTheme(res?.uiTheme);
          applyTempUnit(res?.tempUnit);
          if (res?.fthBookmarks && typeof res.fthBookmarks === "object" && !Array.isArray(res.fthBookmarks)) {
            bookmarksMap = {...res.fthBookmarks};
          }
        }).catch(() => {});
        storage.onChanged?.addListener((changes, area) => {
          if (area !== "local") return;
          if (changes.uiTheme) applyTheme(changes.uiTheme.newValue);
          if (changes.tempUnit) applyTempUnit(changes.tempUnit.newValue);
          if (changes.fthBookmarks) {
            const nv = changes.fthBookmarks.newValue;
            bookmarksMap = nv && typeof nv === "object" && !Array.isArray(nv) ? {...nv} : {};
          }
          if (changes.fthBasinMapEnabled || changes.fthBasinMapTarget || changes.fthBasinMapCache) refreshBasinMapState();
        });
      }
    } catch {}
    // Mount before scanning, outside the observed document body.
    document.documentElement.append(host);
    let active = null;
    let timer;

    function hide() {
      clearTimeout(timer); clearTimeout(openTimer);
      host.hidden = true;
      active = null;
    }
    function delay() {
      clearTimeout(timer);
      timer = setTimeout(hide, 300);
    }
    // Opening waits a moment, so sweeping across a dense list does not flash
    // a card for every name.
    let openTimer = 0;
    function showSoon(badge, hit, records) {
      clearTimeout(openTimer);
      if (active === badge && !host.hidden) { clearTimeout(timer); return; }
      openTimer = setTimeout(() => show(badge, hit, typeof records === "function" ? records() : records), 260);
    }

    function show(badge, hit, records) {
      clearTimeout(timer);
      active = badge;
      const candidates = hit.ids.map(id => records[id]).filter(Boolean);
      const split=hit.form==="former-genus";
      const limited=candidate=>split&&/^roloffia$/i.test(hit.written.trim())&&candidate.name==="Epiplatys";
      if(split)candidates.sort((a,b)=>Number(limited(a))-Number(limited(b)));
      card.classList.toggle("split-card",split);
      if (!candidates.length) return hide();
      const first = candidates[0];
      const fragment = document.createDocumentFragment();
      if (hit.uncertain) {
        fragment.append(element("div", "rank", hit.form === "former-genus" ? "Former genus" : "Needs review"),
          element("div", "name", hit.written.replace(/\s+/g, " ")),
          element("div", "written", hit.form === "former-genus" ? "Possible current genera" : hit.review_reason || "Possible taxonomic match" + (candidates.length > 1 ? "es" : "")));
        if (hit.code) fragment.append(element("div", "written", "Code " + hit.code + " matches more than one species. Choose one below."));
      } else {
        const head = element("div", "card-head");
        head.append(element("div", "rank", first.provider_only ? "AKA record" : hit.form === "common-name" ? "Common name" : (first.provisional ? "Provisional " : "Accepted ") + first.rank));
        if (first.rank === "species" && globalThis.chrome?.storage?.local) {
          const bmKey = bookmarkKey(first);
          if (bmKey) {
            const isSaved = Boolean(bookmarksMap[bmKey]);
            const star = element("button", "bookmark-btn", isSaved ? "★" : "☆");
            star.type = "button";
            star.setAttribute("aria-pressed", String(isSaved));
            star.title = globalThis.fthI18n?.t?.("Save species") || "Save species";
            star.setAttribute("aria-label", star.title);
            star.addEventListener("click", async () => {
              const all = {...bookmarksMap};
              let saved = false;
              if (all[bmKey]) {
                delete all[bmKey];
              } else {
                const family = Array.isArray(first.lineage) ? first.lineage.find(n => n.rank === "family")?.name || "" : first.family || "";
                const colUrl = first.col || (first.col_id ? "https://www.catalogueoflife.org/data/taxon/" + encodeURIComponent(first.col_id) : "");
                all[bmKey] = {
                  key: bmKey,
                  name: String(first.accepted_name || first.name || "").trim(),
                  rank: first.rank || "species",
                  col_id: first.col_id || "",
                  col: colUrl,
                  family,
                  iucn: first.iucn_category || "",
                  environment: first.environment_text || "",
                  note: "",
                  savedAt: Date.now()
                };
                const keys = Object.keys(all);
                if (keys.length > 500) {
                  keys.sort((a, b) => (all[b]?.savedAt || 0) - (all[a]?.savedAt || 0));
                  for (const stale of keys.slice(500)) delete all[stale];
                }
                saved = true;
              }
              bookmarksMap = all;
              star.textContent = saved ? "★" : "☆";
              star.setAttribute("aria-pressed", String(saved));
              await chrome.storage.local.set({fthBookmarks: all}).catch(() => {});
            });
            head.append(star);
          }
        }
        fragment.append(head,
          element(first.rank === "species" || first.rank === "genus" ? "i" : "div", "name", first.name + (first.extinct ? " †" : "")));
        if (!hit.uncertain && typeof globalThis.fthDescribeTaxonGroup === "function") {
          const groupDesc = globalThis.fthDescribeTaxonGroup(first, { style: "sentence" });
          if (groupDesc) {
            const gd = element("div", "group-desc", groupDesc);
            gd.dataset.noI18n = "";
            fragment.append(gd);
          }
        }
        const writtenClean = hit.written.replace(/\s+/g, " ").trim();
        if (!first.provider_only && writtenClean && writtenClean !== first.name) {
          const map = element("div", "synonym-map");
          map.dataset.noI18n = "";
          const curTag = first.rank === "species" || first.rank === "genus" ? "i" : "span";
          const oldTag = hit.form === "common-name" ? "span" : curTag;
          map.append(element(oldTag, "synonym-old", writtenClean), element("span", "synonym-arrow", " → "), element(curTag, "synonym-current", first.name));
          fragment.append(map);
        }
        if (first.provider_only) fragment.append(element("div", "written", "AKA record, not in this Catalogue of Life edition"));
        if (hit.form !== "accepted" || hit.written.replace(/\s+/g, " ") !== first.name) {
          const cleanWritten = hit.written.replace(/\s+/g, " ");
          if (hit.form === "common-name") {
            const cnLine = element("div", "written", (globalThis.fthI18n?.t?.("Common name: {name}", { name: cleanWritten })) ?? ("Common name: " + cleanWritten));
            cnLine.dataset.noI18n = "";
            fragment.append(cnLine);
          } else {
            fragment.append(element("div", "written", (hit.alias_status === "historical_superseded" ? "Historical synonym: " : "Matched as ") + cleanWritten));
          }
        }
        if (hit.context_genus) fragment.append(element("div", "written",
          (hit.form === "abbreviation" ? "Abbreviation" : "Genus context") + ": " + hit.context_genus +
          (hit.inferred_name ? " → " + hit.inferred_name : "")));
        if(hit.match_method)fragment.append(element("div","written",({"ocr-punctuation":"Normalized OCR punctuation","manual-ocr":"User-confirmed document correction","parenthesized-subgenus":"Parenthesized subgenus","species-code":"Three-letter species code","abbreviated-subgenus":"Abbreviated subgenus","genus-list":"Species epithet in genus list","repeated-epithet":"Repeated established species epithet","ocr-candidate":"OCR correction candidate","historical-candidate":"Historical combination candidate","common-name":"Matched by common name"})[hit.match_method]||hit.match_method));
        if(hit.author_tentative)fragment.append(element("div","written","Author’s placement is tentative"));
        if(hit.alias_status==="reader_verified_combination")fragment.append(element("div","written","Reader-verified historical combination"));
        if(hit.spelling_variant)fragment.append(element("div","written","Spelling variant of "+hit.spelling_variant));
        if(hit.historical_combination)fragment.append(element("div","written","Also known as "+hit.historical_combination));
        if(hit.also_synonym_of?.length)fragment.append(element("div","written","Also listed as a synonym of "+hit.also_synonym_of.join(" · ")));
        if(hit.across_break)fragment.append(element("div","written","Name split across a page or column break"));
        if(hit.rejoined_line_break)fragment.append(element("div","written","Line break rejoined: "+hit.source_written));
        if (hit.quoted) fragment.append(element("div", "written", "Quoted name"));
        const lineage = first.lineage.filter(taxon => taxon.id !== first.id).map(taxon => taxon.name);
        if (lineage.length) fragment.append(element("div", "lineage", lineage.join(" › ")));
      }
      if (!hit.uncertain && first.rank === "species") {
        const traits = element("div", "trait-row");
        if (first.provisional) {
          const prov = element("span", "trait provisional", "Provisional");
          prov.title = globalThis.fthI18n?.t?.("Provisionally accepted in Catalogue of Life — taxonomic status or placement is still unsettled.") || "Provisionally accepted in Catalogue of Life — taxonomic status or placement is still unsettled.";
          prov.setAttribute("aria-label", prov.title);
          traits.append(prov);
        }
        if (first.environment_text) traits.append(element("span", "trait", first.environment_text));
        if (first.water_range && typeof globalThis.fthFormatWaterRange === "function") {
          const wrText = globalThis.fthFormatWaterRange(first.water_range);
          if (wrText) {
            const wr = element("span", "trait", wrText);
            wr.dataset.noI18n = "";
            wr.title = (typeof globalThis.fthFormatWaterRangeTitle === "function" && globalThis.fthFormatWaterRangeTitle(first.water_range)) || globalThis.fthI18n?.t?.("Reported aquarium range (Wikipedia, CC BY-SA 4.0)") || "Reported aquarium range (Wikipedia, CC BY-SA 4.0)";
            traits.append(wr);
          }
        }
        const bmInfo = (!hit.uncertain && basinMapState.enabled && basinMapState.doc && bmApi && first.rank === "species" && bmApi.lookupBasinMapSpecies)
          ? bmApi.lookupBasinMapSpecies(basinMapState.doc, first)
          : null;
        const iucnCode = first.iucn_category || bmInfo?.iucn || "";
        if (iucnCode) {
          const labels = {LC:"Least Concern",NT:"Near Threatened",VU:"Vulnerable",EN:"Endangered",CR:"Critically Endangered",DD:"Data Deficient",EX:"Extinct",EW:"Extinct in the Wild",NE:"Not Evaluated"};
          const category = element("span", "trait" + (["VU","EN","CR"].includes(iucnCode) ? " threatened" : ""),
            "IUCN " + iucnCode + " · " + (labels[iucnCode] || iucnCode));
          category.title = first.iucn_category
            ? ("Red List " + (first.iucn_version || "") + (first.iucn_match === "synonym" ? " · matched via synonym" : ""))
            : (globalThis.fthI18n?.t?.("IUCN Red List (via BasinMap)") || "IUCN Red List (via BasinMap)");
          traits.append(category);
        }
        if (traits.childElementCount) fragment.append(traits);
        if (first.provisional) fragment.append(element("div", "provisional-note", "Provisionally accepted in Catalogue of Life — taxonomic status or placement is still unsettled."));
      }
      if (!hit.uncertain && basinMapState.enabled && basinMapState.doc && bmApi) {
        const bmInfo = first.rank === "species" && bmApi.lookupBasinMapSpecies ? bmApi.lookupBasinMapSpecies(basinMapState.doc, first) : null;
        const bmTaxon = !bmInfo && bmApi.lookupBasinMapTaxon ? bmApi.lookupBasinMapTaxon(basinMapState.doc, first) : null;
        if (bmInfo || bmTaxon) {
          const bmRow = element("div", "basinmap-row");
          const sumText = bmInfo
            ? bmApi.formatBasinMapSummary(bmInfo, k => globalThis.fthI18n?.t?.(k) || k)
            : bmApi.formatBasinMapTaxonSummary(bmTaxon, k => globalThis.fthI18n?.t?.(k) || k);
          const bmSum = element("span", "basinmap-summary", sumText);
          bmSum.dataset.noI18n = "";
          bmRow.append(bmSum);
          if (bmInfo) {
            if (bmInfo.singleBasin) bmRow.append(element("span", "bm-pill bm-pill-narrow", "1 basin (GBIF)"));
            if (bmInfo.invasiveWatch && bmInfo.invasiveUrl) {
              const inv = element("a", "bm-pill bm-pill-invasive", "Invasive watch ↗");
              inv.href = bmInfo.invasiveUrl;
              inv.target = "_blank";
              inv.rel = "noopener noreferrer";
              inv.title = globalThis.fthI18n?.t?.("Tracked on BasinMap invasive watch (introduced outside its native range)") || "Tracked on BasinMap invasive watch (introduced outside its native range)";
              bmRow.append(inv);
            }
            if (bmInfo.sensitive) bmRow.append(element("span", "bm-pill bm-pill-sensitive", "Sensitive"));
            for (const m of bmInfo.maps) {
              if (!m.id || m.id === bmInfo.primaryMapId || m.id === "invasive-watch" || !m.url) continue;
              const also = element("a", "bm-pill bm-pill-also", (globalThis.fthI18n?.t?.("Also in {map} ↗") || "Also in {map} ↗").replace("{map}", m.title || m.id));
              also.dataset.noI18n = "";
              also.href = m.url;
              also.target = "_blank";
              also.rel = "noopener noreferrer";
              bmRow.append(also);
            }
          }
          fragment.append(bmRow);
        }
      }
      const links = element("div", split?"links split-links":"links");
      for (const candidate of candidates) {
        if(split){
          const row=element("div","split-candidate");
          const name=element("div","written candidate-name",candidate.name);name.dataset.noI18n="";row.append(name);
          if(limited(candidate))row.append(element("span","limited-record","Limited record"));
          row.append(referenceLinks({...candidate,preferred_provider:"col"},[hit],true));links.append(row);
        }else{
          if(hit.uncertain){const name=element("div","written",candidate.name);name.dataset.noI18n="";links.append(name);}
          links.append(referenceLinks(hit.uncertain?{...candidate,preferred_provider:"col"}:candidate,[hit]));
        }
      }
      if(split){
        const all=element("button","reference copy-link","Copy all links");all.type="button";
        all.addEventListener("click",async()=>{
          const urls=[...new Set([...links.querySelectorAll("a[href]")].map(a=>a.href))];
          try{if(!urls.length)throw Error("No links");await navigator.clipboard.writeText(urls.join("\n"));all.textContent=globalThis.fthI18n?.t?.("Copied")||"Copied";}
          catch{all.textContent=globalThis.fthI18n?.t?.("Copy failed")||"Copy failed";}
          setTimeout(()=>{all.textContent=globalThis.fthI18n?.t?.("Copy all links")||"Copy all links";},1500);
        });
        links.append(all);
      }
      fragment.append(links);
      card.replaceChildren(fragment);
      host.hidden = false;
      const bounds = badge.getBoundingClientRect();
      const size = card.getBoundingClientRect();
      const x = Math.min(Math.max(10, bounds.left), Math.max(10, innerWidth - size.width - 10));
      const below = bounds.bottom + 6;
      const y = below + size.height <= innerHeight - 8 ? below :
        Math.max(8, bounds.top - size.height - 6);
      host.style.setProperty("left", x + "px", "important");
      host.style.setProperty("top", y + "px", "important");
      // Cover the gap on the badge's side of the card.
      bridge.style.top = y === below ? "-14px" : "auto";
      bridge.style.bottom = y === below ? "auto" : "-14px";
    }

    host.addEventListener("pointerenter", () => clearTimeout(timer));
    host.addEventListener("pointerleave", delay);
    host.addEventListener("focusin", () => clearTimeout(timer));
    host.addEventListener("focusout", delay);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    document.addEventListener("keydown", event => {if (event.key === "Escape") hide();});

    // Underlined names (no badge element): show for an anchor-like object;
    // pinned cards stay until a click elsewhere or Escape.
    let pinned = false;
    document.addEventListener("pointerdown", event => {
      if (pinned && !event.composedPath().includes(host)) {pinned = false; hide();}
    }, true);
    return {
      showFor(anchor, hit, records, pin = false) {
        pinned = pin;
        if (pin) {clearTimeout(openTimer); show(anchor, hit, typeof records === "function" ? records() : records);}
        else showSoon(anchor, hit, records);
      },
      hideSoon() {clearTimeout(openTimer); if (!pinned) delay();},
      attach(badge, hit, records) {
        const reveal = () => show(badge, hit, typeof records==="function"?records():records);
        const leave = () => {clearTimeout(openTimer); if (active === badge) delay();};
        badge.addEventListener("pointerenter", () => showSoon(badge, hit, records));
        badge.addEventListener("pointerleave", leave);
        badge.addEventListener("focus", reveal);
        badge.addEventListener("blur", leave);
        badge.removeAttribute("title");
        if (hit.uncertain) {
          badge.tabIndex = 0;
          badge.addEventListener("click", reveal);
        }
      },
      hide
    };
  };
})();
