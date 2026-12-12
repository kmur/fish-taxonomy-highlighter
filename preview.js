(() => {
  if (globalThis.fthPreviewVersion === 11) return;
  globalThis.fthPreviewVersion = 11;
  void globalThis.fthI18n?.start();
  const styles = `
    :host { all: initial; position: fixed !important; z-index: 2147483647 !important;
      font-family: system-ui, sans-serif !important; pointer-events: auto; }
    :host([hidden]) { display: none !important; }
    .card { box-sizing: border-box; width: max-content; max-width: min(340px, calc(100vw - 20px));
      max-height: min(440px, calc(100vh - 20px)); overflow: auto; padding: 11px 13px; color: #f4f8ff;
      background: #162741; border: 1px solid #3a5578; border-radius: 9px; 
      font: 12px/1.4 system-ui, sans-serif; box-shadow: 0 7px 24px #14243f60; }
    .rank { color: #a6cbff; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; }
    .name { font-size: 14px; font-weight: 650; margin: 3px 0 4px; overflow-wrap: anywhere; }
    .synonym-map { margin: 2px 0 4px; font-size: 12px; color: #dbeafe; overflow-wrap: anywhere; }
    .synonym-map .synonym-old { color: #fde68a; }
    .synonym-map .synonym-arrow { color: #93c5fd; font-weight: 700; }
    .synonym-map .synonym-current { color: #f4f8ff; font-weight: 650; }
    .written, .lineage { color: #c5d4e9; margin-top: 3px; overflow-wrap: anywhere; }
    .links { display: grid; gap: 5px; margin-top: 8px; padding-top: 7px; border-top: 1px solid #405777; }
    a { color: #a9d1ff; font-weight: 600; text-decoration: none; overflow-wrap: anywhere; }
    a:hover, a:focus-visible { text-decoration: underline; }
    [aria-busy="true"] { opacity: .6; }
    .reference-pills { display: flex; flex-wrap: wrap; gap: 5px; align-items: center; }
    .reference { display: inline-block; padding: 4px 8px; background: #283e5c; border: 1px solid #496586;
      border-radius: 6px; color: #c4dfff; font: 600 12px/1.4 system-ui,sans-serif; cursor: pointer; }
    .trait-row { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 6px; }
    .trait { border: 1px solid #516a89; border-radius: 5px; font-size: 11px; padding: 2px 5px; background: #243b55; }
    .trait.threatened { background: #6d2934; border-color: #b96b77; }
    .primary { background: #2463b4; border-color: #497fcd; color: white; }
    .primary[data-source-key^="pack:"] { border-color:#f5b841; }
    .reference.aka-reference {background:#244b38;border-color:#4b8461;color:#d7fce3;}
    .reference.aka-reference.primary {background:#187647;border-color:#53b67b;color:#fff;}
    .reference.copy-link {background:transparent;border-style:dashed;color:#dbe8f7;}
    .card.split-card {max-height:min(360px,calc(100vh - 20px));}
    .split-links {gap:3px;margin-top:5px;padding-top:5px;}
    .split-candidate {display:grid;gap:2px;padding:3px 0;border-bottom:1px solid #40577740;}
    .split-candidate .candidate-name {font-weight:650;margin:0;font-size:12px;}
    .split-candidate .reference-pills {gap:3px;}
    .split-candidate .reference {font-size:11px;padding:1px 5px;}
    .split-candidate .limited-record {font-size:10.5px;color:inherit;font-weight:400;}
    .split-links>.copy-link {justify-self:start;font-size:11px;padding:2px 6px;}
    /* Invisible strip over the gap between badge and card: moving towards
       a link in the card does not close it. */
    .bridge { position: absolute; left: 0; right: 0; height: 14px; }
    /* Strong contrast both ways: a dark card on light screens, a light card
       when the computer is in dark mode. */
    @media (prefers-color-scheme: dark) {
      .card { color: #14243a; background: #ffffff; border-color: #9fb4cc; box-shadow: 0 7px 24px #00000080; }
      .rank { color: #245895; }
      .synonym-map { color: #334155; }
      .synonym-map .synonym-old { color: #92400e; }
      .synonym-map .synonym-arrow { color: #2463b4; }
      .synonym-map .synonym-current { color: #14243a; }
      .written, .lineage { color: #45586e; }
      .links { border-top-color: #d7e1ec; }
      a { color: #1b58a5; }
      .reference { background: #eef4fb; border-color: #b9cce2; color: #1f4f8a; }
      .trait { background: #f1f5fa; border-color: #c3d1e1; }
      .trait.threatened { background: #fbe6e9; border-color: #d99aa4; color: #7a1f2c; }
      .primary { background: #2463b4; border-color: #2463b4; color: #fff; }
      .reference.aka-reference { background: #e4f4ea; border-color: #9fd0b2; color: #145c36; }
      .reference.aka-reference.primary { background: #187647; border-color: #187647; color: #fff; }
      .reference.copy-link { color: #2f4a68; border-color: #a8bbd1; }
    }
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
    if(node.tagName!=="A"||!record?.col)return;
    node.href=primary?.url||record.col;
    node.target="_blank";node.rel="noopener noreferrer";
    node.classList.toggle("fth-pack-primary",Boolean(primary?.isPack));
    node.classList.toggle("fth-aka-primary",Boolean(primary?.isAKA));
    node.setAttribute("aria-label","View "+record.name+" on "+(primary?.isPack?primary.label:"Catalogue of Life"));
  };
  globalThis.wireFishTaxonomyPrimary = function(node, record, onResolved, mentions) {
    node.setAttribute("aria-label", (record.col ? "View " : "Resolve the CoL ID for ") +
      record.name + (record.col ? " on Catalogue of Life" : ""));
    if (node.tagName === "A" && record.col) {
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
    if (!record.col) {
      group.append(globalThis.wireFishTaxonomyPrimary(element("button", "reference primary", "Resolve CoL ID"), record, () => group.replaceWith(referenceLinks(record,mentions,split))));
    }
    const allUrls = [];
    for (const {label, url, sourceKey,primary,ref,isAKA} of (globalThis.fthReferencePresentation?.(record,"preferred",mentions).links || [])) {
      if(split&&!["col","gbif","inat"].includes(sourceKey))continue;
      const anchor = element("a", "reference" + (primary ? " primary" : "")+(isAKA?" aka-reference":""), label + (ref?.shared_col?" · "+ref.name:"") + " ↗");
      anchor.setAttribute("data-source-key",sourceKey);
      anchor.href = url; allUrls.push(url);
      anchor.target = "_blank";
      anchor.rel = "noopener noreferrer";
      anchor.setAttribute("aria-label", "View " + record.name + " on " +
        (sourceKey === "col" ? "Catalogue of Life" : label));
      if(ref)anchor.dataset.noI18n="";
      group.append(anchor);
      if(ref&&ref.name!==ref.col_name&&!ref.shared_col){
        const note=element("span","written",ref.name+" ("+label+")");note.dataset.noI18n="";group.append(note);
      }
    }
    if(split)return group;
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
        fragment.append(element("div", "rank", first.provider_only ? "AKA record" : "Accepted " + first.rank),
          element(first.rank === "species" || first.rank === "genus" ? "i" : "div", "name", first.name + (first.extinct ? " †" : "")));
        const writtenClean = hit.written.replace(/\s+/g, " ").trim();
        if (!first.provider_only && writtenClean && writtenClean !== first.name) {
          const map = element("div", "synonym-map");
          map.dataset.noI18n = "";
          const tag = first.rank === "species" || first.rank === "genus" ? "i" : "span";
          map.append(element(tag, "synonym-old", writtenClean), element("span", "synonym-arrow", " → "), element(tag, "synonym-current", first.name));
          fragment.append(map);
        }
        if (first.provider_only) fragment.append(element("div", "written", "AKA record, not in this Catalogue of Life edition"));
        if (hit.form !== "accepted" || hit.written.replace(/\s+/g, " ") !== first.name) {
          fragment.append(element("div", "written", (hit.alias_status === "historical_superseded" ? "Historical synonym: " : "Matched as ") + hit.written.replace(/\s+/g, " ")));
        }
        if (hit.context_genus) fragment.append(element("div", "written",
          (hit.form === "abbreviation" ? "Abbreviation" : "Genus context") + ": " + hit.context_genus +
          (hit.inferred_name ? " → " + hit.inferred_name : "")));
        if(hit.match_method)fragment.append(element("div","written",({"ocr-punctuation":"Normalized OCR punctuation","manual-ocr":"User-confirmed document correction","parenthesized-subgenus":"Parenthesized subgenus","species-code":"Three-letter species code","abbreviated-subgenus":"Abbreviated subgenus","genus-list":"Species epithet in genus list","repeated-epithet":"Repeated established species epithet","ocr-candidate":"OCR correction candidate","historical-candidate":"Historical combination candidate"})[hit.match_method]||hit.match_method));
        if(hit.author_tentative)fragment.append(element("div","written","Author’s placement is tentative"));
        if(hit.alias_status==="reader_verified_combination")fragment.append(element("div","written","Reader-verified historical combination"));
        if(hit.spelling_variant)fragment.append(element("div","written","Spelling variant of "+hit.spelling_variant));
        if(hit.historical_combination)fragment.append(element("div","written","Also known as "+hit.historical_combination));
        if(hit.rejoined_line_break)fragment.append(element("div","written","Line break rejoined: "+hit.source_written));
        if (hit.quoted) fragment.append(element("div", "written", "Quoted name"));
        const lineage = first.lineage.filter(taxon => taxon.id !== first.id).map(taxon => taxon.name);
        if (lineage.length) fragment.append(element("div", "lineage", lineage.join(" › ")));
      }
      if (!hit.uncertain && first.rank === "species") {
        const traits = element("div", "trait-row");
        if (first.environment_text) traits.append(element("span", "trait", first.environment_text));
        if (first.iucn_category) {
          const labels = {LC:"Least Concern",NT:"Near Threatened",VU:"Vulnerable",EN:"Endangered",CR:"Critically Endangered",DD:"Data Deficient",EX:"Extinct",EW:"Extinct in the Wild",NE:"Not Evaluated"};
          const category = element("span", "trait" + (["VU","EN","CR"].includes(first.iucn_category) ? " threatened" : ""),
            "IUCN " + first.iucn_category + " · " + (labels[first.iucn_category] || first.iucn_category));
          category.title = "Red List " + (first.iucn_version || "") + (first.iucn_match === "synonym" ? " · matched via synonym" : "");
          traits.append(category);
        }
        if (traits.childElementCount) fragment.append(traits);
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
