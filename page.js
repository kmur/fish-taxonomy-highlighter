(() => {
  if (globalThis.fishTaxonomyScannerV5) return;
  globalThis.fishTaxonomyScannerV5 = true;

  const preview = globalThis.createFishTaxonomyPreview();
  const badgeSelector = "[data-fth-managed-badge]";
  const instanceId = "fth-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
  const hadRuntimeId = Boolean((() => { try { return chrome?.runtime?.id; } catch { return ""; } })());
  function contextAlive() {
    try { return !hadRuntimeId || Boolean(chrome?.runtime?.id); } catch { return false; }
  }
  function isActiveOwner() {
    if (!contextAlive()) return false;
    const owner = document.documentElement?.getAttribute("data-fth-scanner");
    return !owner || owner === instanceId;
  }
  function claimOwnership() {
    document.documentElement?.setAttribute("data-fth-scanner", instanceId);
    document.dispatchEvent(new Event("fth-scanner-takeover"));
  }
  globalThis.fthI18n?.onChange(()=>{for(const badge of document.querySelectorAll(badgeSelector))globalThis.fthI18n.apply(badge);});
  const excluded = "[data-fth-managed-badge],[data-fth-badge],[data-fth-preview],script,style,noscript,template,textarea,input,select,button,iframe,svg,canvas,nav,header,footer,[aria-hidden='true'],[hidden],[contenteditable]:not([contenteditable='false'])";
  const blockElements = "p,li,td,th,blockquote,dt,dd,figcaption,h1,h2,h3,h4,h5,h6,pre,div,section,article,main,body";
  const categories = ["species", "alternative", "higher", "review", "focus", "jump"];
  const origin = location.protocol + "//" + location.hostname + "/*";
  let snapshot = {state: "idle", hits: [], records: {}, title: document.title};
  let published = snapshot;
  let publishedSignature = "";
  let ranges = new Map(), codeRanges = new Map();
  let badges = new Map();
  let blocksByKey = new Map();
  let relevantAncestors = new WeakSet();
  const containerIds = new WeakMap();
  let nextContainerId = 0, nextHitId = 0;
  let initialized = false;
  let initialCleanup = true;
  let repairAttempts = 0;
  const splits = [];
  let filter = null, filterChanged = false;
  let auto = {autoAll: false, autoSites: [], pausedSites: []};
  let autoInitialized = false;
  let display = {linkStyle: "badge", density: "every", higher: "all"};
  const changedSettings = new Set();
  let matching = {quotes:true,context:true,commonNames:false};
  const readMatching = value => ({quotes:value?.quotes !== false, context:value?.context !== false, commonNames:value?.commonNames === true});

  function isBasinMapDocument() {
    return Boolean(document.querySelector('meta[name="basinmap-taxonomy"]'));
  }
  function autoAllowed() {
    return !isBasinMapDocument() && !auto.pausedSites.includes(origin) && (auto.autoAll || auto.autoSites.includes(origin));
  }
  function readDisplay(value) {
    return {linkStyle: ["subtle","underline"].includes(value?.linkStyle) ? value.linkStyle : "badge",
      density: value?.density === "first" ? "first" : "every",
      higher: ["all", "first", "none"].includes(value?.higher) ? value.higher : "all",
      autoUnderline: value?.autoUnderline !== false};
  }
  // Crowded lists (a Wikispecies species overview, a code list): with badge
  // style, such blocks are underlined instead, unless "Show badges" was chosen.
  let badgesForced = false, crowdedKeys = new Set();
  function crowdedBlocks() {
    const keys = new Set();
    if (display.linkStyle !== "badge" || !display.autoUnderline || badgesForced) return keys;
    for (const block of blocksByKey.values()) {
      const shown = block.entries.filter(entry => entry.badge && visible(entry.hit));
      if (shown.length >= 8 && block.text.length / shown.length < 60) for (const entry of shown) keys.add(entry.hit.key);
    }
    return keys;
  }
  let cache = new Map();
  let observer, timer;
  let mode = "", serial = 0, focus = null, pending = false, running = false;

  const pause = () => new Promise(resolve => setTimeout(resolve, 0));

  // Underline style (like the AKA Species Linker): names are underlined in
  // the badge colours, no badges are inserted, and hovering or clicking a
  // name opens the card.
  const underlineKinds = ["species", "common", "aka", "higher", "review"];
  function clearHighlights() {
    for (const category of categories) CSS.highlights.delete("fth-" + category);
    for (const kind of underlineKinds) CSS.highlights.delete("fth-u-" + kind);
  }
  function underlineKind(hit) {
    const record = snapshot.records[hit.ids[0]];
    if (resolvePrimaryForBadge(hit, record).effectiveUncertain) return "review";
    if (record?.rank !== "species") return "higher";
    if (globalThis.fthReferencePresentation?.(record, "preferred", [hit]).primary?.isAKA) return "aka";
    return hit.form === "common-name" ? "common" : "species";
  }
  // Pointer over an underlined name: find it with the caret under the pointer.
  let underlineFrame = 0, underlineActive = null;
  function hitAtPoint(x, y) {
    const caret = document.caretPositionFromPoint?.(x, y);
    const node = caret ? caret.offsetNode : document.caretRangeFromPoint?.(x, y)?.startContainer;
    const offset = caret ? caret.offset : document.caretRangeFromPoint?.(x, y)?.startOffset;
    if (!node || node.nodeType !== 3) return null;
    for (const hit of snapshot.hits) {
      const range = ranges.get(hit.key);
      if (!range || !visible(hit) || !range.startContainer.isConnected) continue;
      if (display.linkStyle !== "underline" && !crowdedKeys.has(hit.key)) continue;
      try { if (!range.isPointInRange(node, offset)) continue; } catch { continue; }
      if ([...range.getClientRects()].some(r => x >= r.left - 1 && x <= r.right + 1 && y >= r.top - 2 && y <= r.bottom + 2)) return {hit, range};
    }
    return null;
  }
  function underlinePointer(event) {
    if (!isActiveOwner()) return;
    if ((display.linkStyle !== "underline" && !crowdedKeys.size) || underlineFrame) return;
    const {clientX: x, clientY: y} = event;
    underlineFrame = requestAnimationFrame(() => {
      underlineFrame = 0;
      const found = hitAtPoint(x, y);
      if (found && found.hit.key !== underlineActive) {
        underlineActive = found.hit.key;
        preview.showFor({getBoundingClientRect: () => { const rects = found.range.getClientRects(); return rects[rects.length - 1] || found.range.getBoundingClientRect(); }}, found.hit, snapshot.records);
      } else if (!found && underlineActive) { underlineActive = null; preview.hideSoon(); }
    });
  }
  document.addEventListener("pointermove", underlinePointer, {passive: true});
  document.addEventListener("click", event => {
    if (!isActiveOwner()) return;
    if ((display.linkStyle !== "underline" && !crowdedKeys.size) || event.target.closest?.("a[href]")) return;
    const found = hitAtPoint(event.clientX, event.clientY);
    if (found) { underlineActive = found.hit.key; preview.showFor({getBoundingClientRect: () => found.range.getBoundingClientRect()}, found.hit, snapshot.records, true); }
  }, true);

  function validFilter(value) {
    if (value && ["only","emphasize"].includes(value.mode)) {
      const allowed = value.rank === "iucn" ? ["threatened","LC","NT","VU","EN","CR","DD","EX","EW","NE","missing"]
        : value.rank === "environment" ? ["freshwater","brackish","marine","terrestrial","missing"] : [];
      if (allowed.includes(value.code)) return value;
    }
    if (!value || !Number.isInteger(value.id) || value.id < 0 ||
      !["order", "family", "genus"].includes(value.rank) ||
      typeof value.name !== "string" || !["only", "emphasize"].includes(value.mode)) return null;
    return value;
  }

  function belongs(hit, selection) {
    if (selection.rank === "iucn" || selection.rank === "environment") {
      if (hit.uncertain || hit.ids.length !== 1) return false;
      const row = snapshot.records[hit.ids[0]];
      if (!row || row.rank !== "species") return false;
      if (selection.rank === "iucn") {
        if (selection.code === "threatened") return ["VU","EN","CR"].includes(row.iucn_category);
        return selection.code === "missing" ? !row.iucn_category : row.iucn_category === selection.code;
      }
      const bits = {freshwater:1,brackish:2,marine:4,terrestrial:8};
      return selection.code === "missing" ? !row.environment : Boolean(row.environment & (bits[selection.code] || 0));
    }
    return hit.ids.some(id => snapshot.records[id]?.lineage?.some(ancestor =>
      ancestor.id === selection.id && (!selection.rank || ancestor.rank === selection.rank) &&
      (!selection.name || ancestor.name === selection.name)));
  }

  // "AKA only": species with an AKA record, or confirmed by an AKA code.
  let scope = "all";
  function akaHit(hit) {
    if (hit.code && !hit.code_conflict) return true;
    return hit.ids.some(id => snapshot.records[id]?.pack_references?.some(ref => /^aka-kmi/.test(String(ref.pack_id))));
  }
  function visible(hit) {
    return (filter?.mode !== "only" || belongs(hit, filter)) && (scope !== "aka" || akaHit(hit));
  }

  function emphasized(hit) {
    return (focus !== null && belongs(hit, {id: focus})) ||
      (filter?.mode === "emphasize" && belongs(hit, filter));
  }

  function notify(force = false) {
    const signature = JSON.stringify([snapshot.state, snapshot.title, snapshot.error, snapshot.note, snapshot.progress,
      snapshot.hits.map(hit => [hit.key, hit.written, hit.ids, hit.form, hit.uncertain]),
      Object.values(snapshot.records).filter(r=>r?.pack_references?.length).map(r=>[r.id,r.preferred_provider,r.pack_references.map(ref=>[ref.pack_id,ref.version,ref.record_id])])]);
    if (!force && signature === publishedSignature) return;
    publishedSignature = signature;
    published = snapshot;
    const confirmed = new Set(snapshot.hits.filter(hit => visible(hit) && !hit.uncertain &&
      snapshot.records[hit.ids[0]]?.rank === "species").map(hit => hit.ids[0]));
    try { chrome.runtime.sendMessage({type: "page-updated", count: confirmed.size, active: snapshot.state !== "idle"}).catch(() => {}); } catch {}
  }

  const observeOptions = {subtree: true, childList: true, characterData: true, attributes:true, attributeFilter:["class","style","role","aria-label","itemprop","itemtype","data-testid"]};
  function ownedNode(node) {
    const element = node?.nodeType === 1 ? node : node?.parentElement;
    return Boolean(element?.closest(badgeSelector + ",[data-fth-badge],[data-fth-preview]"));
  }
  const changedContent = mutations => mutations.some(change => {
    if (ownedNode(change.target)) return false;
    if (change.type === "characterData") return Boolean(change.target.parentElement);
    if (change.type === "attributes") {
      // Ignore animation/style churn in unrelated parts of the page. Only
      // reconsider annotations whose existing text or badge is in this
      // subtree, including intentionally suppressed ones.
      const target=change.target;
      if(!relevantAncestors.has(target))return false;
      const memo=new WeakMap(), orientation=new WeakMap();
      for(const block of blocksByKey.values())for(const entry of block.entries){
        const end=entry.range?.endContainer?.parentElement;
        if(!end||(!target.contains(end)&&!(entry.badge&&target.contains(entry.badge))))continue;
        if(metadata(end,memo))return true;
        const placement=badgePlacement(entry.range,orientation);
        if(Boolean(placement?.suppressed)!==Boolean(entry.suppressed))return true;
        if(entry.badge&&unsafeAncestor(entry.badge.parentElement,orientation))return true;
      }
      // Metadata that ceases to be metadata should be eligible at the next
      // normal content update, not cause a full scan for every style change.
      return false;
    }
    // Our own insertions/removals run while the observer is disconnected.
    // If a site removes a managed badge, treat that as a repair request.
    if ([...change.removedNodes].some(node => node.nodeType === 1 &&
      node.hasAttribute("data-fth-managed-badge") && !node.isConnected)) return true;
    return [...change.addedNodes, ...change.removedNodes].some(node =>
      !ownedNode(node) && (node.nodeType === 1 || node.nodeType === 3 && node.textContent.trim()));
  });

  function editPage(work) {
    if (!observer) return work();
    const changes = observer.takeRecords();
    if (changes.length && changedContent(changes)) pending = true;
    observer.disconnect();
    try { return work(); }
    finally { if (mode && document.body) observer.observe(document.body, observeOptions); }
  }

  function clearBadges() {
    preview.hide();
    editPage(() => {
      for (const badge of badges.values()) badge.remove();
      badges.clear();
      // Restore only text splits that still contain exactly the original
      // fragments. Leave fragments edited by the host page untouched.
      for (let i = splits.length - 1; i >= 0; i--) {
        const {left, right, leftText, rightText} = splits[i];
        if (left.nextSibling === right && left.data === leftText && right.data === rightText) {
          left.appendData(right.data);
          right.remove();
        }
      }
      splits.length = 0;
    });
  }

  function resolvePrimaryForBadge(hit, record) {
    if (!record) return {effectiveUncertain: Boolean(hit.uncertain), primary: null, primaryUrl: ""};
    if (!hit.uncertain) {
      const primary = globalThis.fthReferencePresentation?.(record, "preferred", [hit]).primary || null;
      return {effectiveUncertain: false, primary, primaryUrl: primary?.url || record.col || ""};
    }
    // On the BasinMap profile, provisionally accepted single-taxon genera with
    // BasinMap coverage link directly to BasinMap (hover card still shows Provisional).
    if (hit.ids.length === 1 && record.provisional && !hit.review_reason && hit.form !== "former-genus") {
      const primary = globalThis.fthReferencePresentation?.(record, "preferred", [hit]).primary || null;
      if (primary?.sourceKey === "basinmap" && primary.url) {
        return {effectiveUncertain: false, primary, primaryUrl: primary.url};
      }
    }
    return {effectiveUncertain: true, primary: null, primaryUrl: ""};
  }

  function makeBadge(hit) {
    const record = snapshot.records[hit.ids[0]];
    const {effectiveUncertain, primaryUrl} = resolvePrimaryForBadge(hit, record);
    const badge = document.createElement(effectiveUncertain ? "span" : primaryUrl ? "a" : "button");
    badge.setAttribute("data-fth-managed-badge", "1");
    badge.setAttribute("data-fth-owner", instanceId);
    badge.className = "fth-badge " + (effectiveUncertain ? "fth-review" :
      record.rank !== "species" ? "fth-higher" :
      hit.form === "accepted" ? "fth-species" :
      hit.form === "common-name" ? "fth-common" : "fth-alternative");
    badge.textContent = hit.form === "former-genus" ? "Split" : effectiveUncertain ? "?" : "CoL ↗";
    if (effectiveUncertain) {
      badge.title = hit.form === "former-genus"
        ? "Former genus " + hit.written + " · possible current genera: " + hit.ids.map(id => snapshot.records[id].name).join(", ")
        : "Needs review: " + hit.written;
      badge.setAttribute("aria-label", badge.title);
    } else {
      globalThis.wireFishTaxonomyPrimary(badge, record,undefined,[hit]);
    }
    badge.hidden = !visible(hit);
    badge.classList.toggle("fth-emphasized", emphasized(hit));
    preview.attach(badge, hit, () => snapshot.records);
    globalThis.fthI18n?.apply(badge);
    return badge;
  }

  // Only exclude explicit navigation metadata, not all anchors or titles.
  const breadcrumbSelector = 'nav,[role="navigation"],[itemtype*="BreadcrumbList"],[itemprop="breadcrumb"],[aria-label*="breadcrumb" i],[data-testid*="breadcrumb" i],[class~="breadcrumb"],[class~="breadcrumbs"],[id="breadcrumb"],[id="breadcrumbs"],[class~="display-url"],[class~="result-url"],[class~="url-breadcrumb"]';
  function metadata(element, memo) {
    if (!element) return false;
    if (memo.has(element)) return memo.get(element);
    const cite = element.closest("cite");
    const citationUrl = cite && /(?:https?:\/\/|\bwww\.|\b[\w-]+\.(?:com|org|net|edu|gov|io|uk|ca|au|de|fr)\b|[›»])/i.test(cite.textContent);
    const result = Boolean(element.closest(breadcrumbSelector) || citationUrl);
    memo.set(element,result);
    return result;
  }

  // CSS resets cannot undo an ancestor's geometric transformation. An
  // axis-aligned positive scale/translation is harmless; reflection,
  // rotation, skew, perspective or unknown matrices are not.
  function unsafeOrientation(style) {
    const transform=style.transform;
    if (transform && transform !== "none") {
      const m=transform.match(/^matrix\(([^)]+)\)$/);
      const m3=transform.match(/^matrix3d\(([^)]+)\)$/);
      const nearZero=n=>Math.abs(n)<1e-6;
      if(m){
        const v=m[1].split(",").map(Number);
        if(v.length!==6||v.some(n=>!Number.isFinite(n))||v[0]<=0||v[3]<=0||!nearZero(v[1])||!nearZero(v[2]))return true;
      }else if(m3){
        const v=m3[1].split(",").map(Number);
        if(v.length!==16||v.some(n=>!Number.isFinite(n))||v[0]<=0||v[5]<=0||v[10]<=0||Math.abs(v[15]-1)>1e-6||[1,2,3,4,6,7,8,9,11].some(i=>!nearZero(v[i])))return true;
      }else if(!/^(?:translate(?:[XYZ]|3d)?\([^)]*\)\s*)+$/i.test(transform)){
        // Computed browser values are normally matrices; for engines that
        // return a transform list, be conservative.
        return true;
      }
    }
    if(style.rotate&&style.rotate!=="none"&&!/^(?:(?:[xyz]|[0-9. -]+)\s+)?(?:0(?:deg|rad|turn|grad)|0)$/i.test(style.rotate))return true;
    if(style.scale&&style.scale!=="none"&&style.scale.split(/\s+/).some(v=>!(parseFloat(v)>0)))return true;
    if(style.perspective&&style.perspective!=="none")return true;
    return false;
  }

  function unsafeAncestor(element, memo) {
    if (!element) return null;
    if (memo.has(element)) return memo.get(element);
    const outer = unsafeAncestor(element.parentElement,memo);
    const result = outer || (unsafeOrientation(getComputedStyle(element)) ? element : null);
    memo.set(element,result);
    return result;
  }

  // Text cut off by its box (line-clamp, or overflow hidden with an
  // ellipsis or no wrapping), as in marketplace card titles: a badge at the
  // end would be cut off with it.
  function clippedBox(element){
    for(let el=element,depth=0;el&&el!==document.body&&depth<4;el=el.parentElement,depth++){
      const s=getComputedStyle(el);
      if(s.webkitLineClamp&&s.webkitLineClamp!=="none")return el;
      if(/hidden|clip/.test(s.overflowX+s.overflowY)&&(s.textOverflow==="ellipsis"||s.whiteSpace==="nowrap"||/-webkit-box/.test(s.display)))return el;
      if(el.matches(blockElements))break;
    }
    return null;
  }
  function badgePlacement(range, orientation=new WeakMap()) {
    const node=range?.endContainer;
    if(!node?.isConnected||node.nodeType!==3||!node.parentElement)return null;
    // Existing links always keep their original content; add a sibling.
    // Only real links: an <a> without href (a named anchor, or broken markup
    // that wraps a whole list) is ordinary text, so badges stay in place.
    const link=node.parentElement.closest("a[href]");
    const unsafe=unsafeAncestor(link?link.parentElement:node.parentElement,orientation);
    // In clipped text the badge goes in front of the title link (or the
    // name), where it stays visible.
    if(!unsafe&&clippedBox(link||node.parentElement)){
      if(link)return {before:link};
      if(range.startOffset===0&&range.startContainer.nodeType===3)return {before:range.startContainer};
    }
    if(!unsafe)return {after:link||null};
    // Move outside a small transformed inline wrapper, not outside a
    // paragraph, a whole result card, or the document itself.
    const style=getComputedStyle(unsafe);
    const block=node.parentElement.closest(blockElements);
    if(unsafe===block||!unsafe.parentElement||!block?.contains(unsafe)||
      !["inline","inline-block","inline-flex","inline-grid","inline flow-root"].includes(style.display))return {suppressed:true};
    const anchor=unsafe.closest("a[href]")||unsafe;
    if(unsafeAncestor(anchor.parentElement,orientation))return {suppressed:true};
    return {after:anchor};
  }

  let jumpTimer;
  function pulseOccurrence(key, range) {
    clearTimeout(jumpTimer);
    CSS.highlights.delete("fth-jump");
    for (const active of document.querySelectorAll(badgeSelector + ".fth-pulse")) {
      active.classList.remove("fth-pulse");
    }
    const badge = key ? badges.get(key) : null;
    if (badge && !badge.hidden) {
      badge.classList.remove("fth-pulse");
      void badge.offsetWidth;
      badge.classList.add("fth-pulse");
    }
    if (typeof Highlight === "function" && range?.startContainer?.isConnected && range?.endContainer?.isConnected) {
      CSS.highlights.set("fth-jump", new Highlight(range));
    }
    jumpTimer = setTimeout(() => {
      badge?.classList.remove("fth-pulse");
      CSS.highlights.delete("fth-jump");
    }, 1250);
  }

  function insertBadge(hit, range, placement=badgePlacement(range)) {
    const node = range?.endContainer;
    if (!node?.isConnected || node.nodeType !== 3 || !node.parentElement) return null;
    if(!placement||placement.suppressed)return null;
    const badge = makeBadge(hit);
    if (placement.before) {
      placement.before.before(badge);
      badge.classList.add("fth-leading");
    } else if (placement.after) {
      placement.after.after(badge);
    } else if (range.endOffset === node.length) {
      node.after(badge);
    } else {
      const right = node.splitText(range.endOffset);
      splits.push({left: node, right, leftText: node.data, rightText: right.data});
      right.before(badge);
    }
    return badge;
  }

  function paint() {
    if (!isActiveOwner()) { retire(); return; }
    clearHighlights();
    crowdedKeys = crowdedBlocks();
    const group = new Highlight();
    const seen = new Set();
    for (const hit of snapshot.hits) {
      let badge = badges.get(hit.key);
      const shown = visible(hit);
      const special = shown && emphasized(hit);
      if (badge) {
        const record=snapshot.records[hit.ids[0]];
        const {effectiveUncertain, primary, primaryUrl}=resolvePrimaryForBadge(hit,record);
        const desiredTag=effectiveUncertain?"SPAN":primaryUrl?"A":"BUTTON";
        if(badge.tagName!==desiredTag&&badge.isConnected){
          const replacement=makeBadge(hit);
          editPage(()=>badge.replaceWith(replacement));
          badges.set(hit.key,replacement);
          for(const block of blocksByKey.values()){
            const entry=block.entries.find(e=>e.hit.key===hit.key);
            if(entry){entry.badge=replacement;break;}
          }
          badge=replacement;
        }
        const higher = hit.ids.every(id => snapshot.records[id]?.rank !== "species");
        const first = higher ? display.higher === "first" : display.density === "first";
        const key = hit.ids.join(",") + (effectiveUncertain ? "|review" : "");
        const badgeShown = shown && !(higher && display.higher === "none") && !(first && seen.has(key));
        if (badgeShown) seen.add(key);
        badge.hidden = !badgeShown || (!hit.ambiguous_code && (display.linkStyle === "underline" || crowdedKeys.has(hit.key)));
        badge.classList.toggle("fth-emphasized", special);
        badge.classList.toggle("fth-subtle", display.linkStyle === "subtle" && !hit.ambiguous_code);
        if(!effectiveUncertain)globalThis.updateFishTaxonomyPrimary?.(badge,record,[hit]);
        // Confirmed species code: "BER · AKA ↗"; mismatched code: "BER? · CoL ↗".
        const code = effectiveUncertain || hit.code_only || display.linkStyle === "subtle" ? "" :
          hit.code ? hit.code + " · " : hit.code_conflict ? hit.code_conflict + "? · " : "";
        // Needs review: an orange badge the size of CoL/AKA ("Review ?", "ELO · Review ?").
        const review = hit.ambiguous_code ? "Needs review" : display.linkStyle === "subtle" ? "?" : (hit.code && !hit.code_only ? hit.code + " · " : "") + "Review ?";
        const label = hit.form === "former-genus" ? "Split" : effectiveUncertain ? review :
          primaryUrl
            ? display.linkStyle === "subtle" ? "↗" : code+(primary?.shortLabel||"CoL")+" ↗"
            : display.linkStyle === "subtle" ? "?" : code+"CoL ?";
        badge.classList.toggle("fth-code-conflict", Boolean(hit.code_conflict) && !effectiveUncertain);
        if (hit.code_conflict && !effectiveUncertain) badge.setAttribute("aria-description", "Code " + hit.code_conflict + " belongs to a different species; check the listing.");
        if (!badge.dataset.fthColStatus && (globalThis.fthI18n?.originalText(badge)??badge.textContent) !== label) badge.textContent = label;
        globalThis.fthI18n?.apply(badge);
      }
      const range = ranges.get(hit.key);
      if (special && range?.startContainer.isConnected && range.endContainer.isConnected) {
        group.add(range);
      }
    }
    if (group.size) CSS.highlights.set("fth-focus", group);
    if (display.linkStyle === "underline" || crowdedKeys.size) {
      const groups = Object.fromEntries(underlineKinds.map(kind => [kind, new Highlight()]));
      for (const hit of snapshot.hits) {
        if (hit.ambiguous_code || (display.linkStyle !== "underline" && !crowdedKeys.has(hit.key))) continue;
        const range = ranges.get(hit.key);
        if (!visible(hit) || !range?.startContainer.isConnected || !range.endContainer.isConnected) continue;
        groups[underlineKind(hit)].add(range);
        // A species code beside the name ("BER / Aphyosemion …") is underlined too.
        const code = codeRanges.get(hit.key);
        if (code?.startContainer.isConnected) groups[underlineKind(hit)].add(code);
      }
      for (const kind of underlineKinds) if (groups[kind].size) CSS.highlights.set("fth-u-" + kind, groups[kind]);
    }
  }

  function isVisible(element, visibility) {
    if (!element) return false;
    if (visibility.has(element)) return visibility.get(element);
    const style = getComputedStyle(element);
    const result = !element.closest(excluded) && style.display !== "none" &&
      style.visibility !== "hidden" && style.visibility !== "collapse" &&
      element.getClientRects().length > 0;
    visibility.set(element, result);
    return result;
  }

  async function collect(token) {
    const root = document.body;
    if (!root) return [];
    // Text nodes, plus <br> elements: a line break inside formatting
    // ("BER / <em>Aphyosemion</em> / (Scr.) / <em>bertholdi</em><br>") still
    // separates rows, so code-list rows are read one line at a time.
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT,
      {acceptNode: node => node.nodeType === 3 || node.nodeName === "BR" ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP});
    let lineBreak = false;
    const visibility = new WeakMap(), metadataMemo=new WeakMap();
    const blocks = [];
    const occurrences = new Map();
    let block = null;
    let count = 0;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (token !== serial) return [];
      if (++count % 500 === 0) await pause();
      if (node.nodeType === 1) { lineBreak = true; continue; }
      const value = node.nodeValue;
      const element = node.parentElement;
      if (!value) continue;
      // Do not accidentally concatenate text across excluded metadata.
      // Managed badges are transparent to the original text offsets.
      if(metadata(element,metadataMemo)){block=null;continue;}
      if (!isVisible(element, visibility)) continue;
      const container = element.closest(blockElements) || root;
      if (!block || block.container !== container) {
        if (!containerIds.has(container)) containerIds.set(container, nextContainerId++);
        const ordinal = occurrences.get(container) || 0;
        occurrences.set(container, ordinal + 1);
        block = {key: containerIds.get(container) + ":" + ordinal, container, text: "", spans: []};
        blocks.push(block);
      } else if (block.spans.length && lineBreak && !block.text.endsWith("\n")) {
        // Explicit line breaks can separate scientific names within a paragraph.
        block.text += "\n";
      }
      lineBreak = false;
      block.spans.push({node, value, start: block.text.length, end: block.text.length + value.length});
      block.text += value;
    }
    const nonempty=blocks.filter(block=>block.text.trim());
    let headingText="", previous=null, listParent=null, listHeading="", listText="";
    const tableColContext=new WeakMap(), blockHeadingByParent=new WeakMap();
    const numEntryStart=/^\s*(?:\d{1,3}\s*[.),:]|[-•·▪◦*])\s+[\p{Ll}]/u;
    const purePageCell=/^\s*(?:\d+(?:[–-]\d+)?|p\.?\s*\d+|page|\.+|[ivxlcdm]+)\s*$/i;
    for(const item of nonempty) {
      const tag=item.container.tagName||"";
      const parent=item.container.parentElement;
      if(/^H[1-6]$/.test(tag)) headingText=item.text.trim().slice(0,300);
      if(tag==="TD"||tag==="TH"){
        listParent=null;listHeading="";listText="";
        const table=item.container.closest("table");
        const colIdx=Number.isInteger(item.container.cellIndex)?item.container.cellIndex:0;
        let colMap=table?tableColContext.get(table):null;
        if(table&&!colMap){colMap=new Map();tableColContext.set(table,colMap);}
        const colHeading=colMap?.get(colIdx)||"";
        item.hint=matching.context?{headingText,previousText:colHeading,listStart:true}:{};
        const trimmedCell=item.text.trim();
        if(colMap&&trimmedCell&&!numEntryStart.test(trimmedCell)&&!(trimmedCell.length<=16&&purePageCell.test(trimmedCell))){
          colMap.set(colIdx,trimmedCell.slice(0,300));
        }
      } else {
        const list=tag==="LI"||tag==="DD";
        let prevHint="";
        let isListStart=false;
        if(list){
          isListStart=true;
          if(parent!==listParent){
            listParent=parent;
            const parentLi=parent?.closest("li");
            if(parentLi){
              const head=Array.from(parentLi.childNodes).filter(n=>!["UL","OL","DL"].includes(n.nodeName)).map(n=>n.textContent).join("").trim();
              listHeading=head.slice(0,300);
            } else {
              listHeading=previous&&previous.text.length<=300?previous.text.trim():"";
            }
            listText="";
          } else if(previous){
            listText=(listText+"\n"+previous.text).slice(-1200);
          }
          prevHint=[listHeading,listText].filter(Boolean).join("\n");
        } else {
          listParent=null;listHeading="";listText="";
          const trimmed=item.text.trim();
          const parentHeading=parent?blockHeadingByParent.get(parent)||"":"";
          if((tag==="P"||tag==="DIV")&&numEntryStart.test(trimmed)&&parentHeading){
            isListStart=true;
            prevHint=parentHeading;
          } else if(parent){
            if(/^H[1-6]$/.test(tag)||tag==="DT"||(trimmed.length<=120&&!numEntryStart.test(trimmed))){
              blockHeadingByParent.set(parent,trimmed);
            } else if(trimmed.length>160){
              blockHeadingByParent.delete(parent);
            }
          }
        }
        item.hint=matching.context?{headingText,previousText:prevHint,listStart:isListStart}:{};
      }
      item.cacheKey=JSON.stringify([item.text,item.hint,matching]);
      previous=item;
    }
    return nonempty;
  }

  function rangeFor(spans, start, end) {
    const first = spans.find(span => span.start <= start && start < span.end);
    const last = spans.find(span => span.start < end && end <= span.end);
    if (!first || !last || !first.node.isConnected || !last.node.isConnected) return null;
    try {
      const result = document.createRange();
      result.setStart(first.node, start - first.start);
      result.setEnd(last.node, end - last.start);
      return result;
    } catch { return null; }
  }

  function validRange(range, container) {
    return Boolean(range?.startContainer?.nodeType === 3 && range.endContainer?.nodeType === 3 &&
      range.startContainer.isConnected && range.endContainer.isConnected &&
      container.contains(range.startContainer) && container.contains(range.endContainer));
  }

  function reusableBlock(block, previous, matches, orientation) {
    const signature = hits=>JSON.stringify(hits.map(h=>[h.start,h.end,h.ids,h.form,h.uncertain,h.context_genus,h.quoted,h.review_reason]));
    if (!previous || previous.text !== block.text || signature(previous.entries.map(entry=>entry.hit)) !== signature(matches)) return false;
    return previous.entries.every(entry => {
      if(!validRange(entry.range,block.container))return false;
      const placement=badgePlacement(entry.range,orientation);
      if(entry.suppressed)return placement?.suppressed===true;
      return entry.badge?.isConnected && placement && !placement.suppressed &&
        !unsafeAncestor(entry.badge.parentElement,orientation);
    });
  }

  function recordsFor(matches, sourceRecords) {
    const records = {};
    for (const match of matches) {
      for (const id of match.ids) {
        const record = sourceRecords[id];
        if (!record) continue;
        records[id] = record;
        // Only ancestors the scan returned; a missing one must not leave an
        // undefined entry (AKA-only records carry lineage beyond the scan).
        for (const ancestor of record.lineage || []) if (sourceRecords[ancestor.id]) records[ancestor.id] = sourceRecords[ancestor.id];
      }
    }
    return records;
  }

  async function perform(token) {
    await settingsReady;
    if (token !== serial) return;
    if (!isActiveOwner()) { retire(); return; }
    if (initialCleanup) {
      // Drop old markup only once. The new marker is separate from older
      // extension versions, whose reload cleanup may still be running.
      editPage(() => document.querySelectorAll("[data-fth-badge]," + badgeSelector)
        .forEach(badge => badge.remove()));
      initialCleanup = false;
    }

    if (!initialized) {
      snapshot = {state: "scanning", hits: [], records: {}, title: document.title};
      notify();
    }

    // Read and match while all existing badges remain attached. No DOM
    // changes occur until the complete set of replacement blocks is ready.
    const blocks = await collect(token);
    if (token !== serial) return;
    const results = new Map();
    // Page-level genus context for abbreviations ("N. rachovii" under a
    // Nothobranchius heading), carried across batches.
    const pageContext = {pageTitle: (document.querySelector("h1")?.textContent || document.title || "").trim().slice(0, 200), pageGenera: []};
    if (matching.context && blocks.length > 80 && blocks.some(b => /[\p{Ll}]{3,}\s+(?:[\p{Lu}\p{L}'&.-]+\s+){0,3}[\p{Lu}][\p{L}\p{M}]{0,10}\./u.test(b.text))) {
      const words = new Set();
      outer: for (const block of blocks) {
        for (const m of block.text.matchAll(/\b[\p{Lu}][\p{Ll}\p{M}-]{2,}\b/gu)) {
          words.add(m[0]);
          if (words.size >= 4000) break outer;
        }
      }
      if (words.size) {
        try {
          const collectedGenera = await chrome.runtime.sendMessage({type: "collect-genera", words: [...words]});
          if (token !== serial) return;
          if (Array.isArray(collectedGenera?.genera) && collectedGenera.genera.length) {
            pageContext.allPageGenera = collectedGenera.genera;
          }
        } catch {}
      }
    }
    for (let offset = 0; offset < blocks.length; offset += 80) {
      const batch = [...new Map(blocks.slice(offset,offset+80).map(block=>[block.cacheKey,block])).values()]
        .filter(block=>!cache.has(block.cacheKey)&&!results.has(block.cacheKey));
      if (!batch.length) continue;
      const response = await chrome.runtime.sendMessage({type:"match-text",blocks:batch.map(block=>block.text),hints:batch.map(block=>block.hint),options:matching,context:pageContext});
      if (!response?.results || response.error) throw new Error(response?.error || "Name matching unavailable");
      if (token !== serial) return;
      if (Array.isArray(response.pageGenera)) pageContext.pageGenera = response.pageGenera.slice(-12);
      batch.forEach((block,index)=>{
        const matches=response.results[index];
        results.set(block.cacheKey,{matches,records:recordsFor(matches,response.records)});
      });
    }

    if (token !== serial) return;
    if (!isActiveOwner()) { retire(); return; }
    // DOM text can change while the matcher is running. Retry without
    // disturbing the current annotations rather than applying stale offsets.
    if (blocks.some(block => block.spans.some(span => !span.node.isConnected ||
      span.node.nodeValue !== span.value))) {
      pending = true;
      return;
    }

    const nextBlocks = new Map();
    const nextCache = new Map();
    const rebuild = [];
    const retained = new Set();
    const collected = {}, orientation=new WeakMap();
    for (const block of blocks) {
      const result = cache.get(block.cacheKey) || results.get(block.cacheKey);
      if (!result) continue;
      nextCache.set(block.cacheKey, result);
      Object.assign(collected, result.records);
      const previous = blocksByKey.get(block.key);
      if (reusableBlock(block, previous, result.matches,orientation)) {
        retained.add(previous);
        nextBlocks.set(block.key, previous);
        continue;
      }
      const entries = [];
      for (const match of result.matches) {
        const range = rangeFor(block.spans, match.start, match.end);
        if (!range) continue;
        const codeRange = match.code_start != null && !match.code_only ? rangeFor(block.spans, match.code_start, match.code_start + 3) : null;
        entries.push({hit: {...match, key: "web-" + nextHitId++}, range, codeRange, badge: null, suppressed:false});
      }
      const replacement = {text: block.text, entries};
      nextBlocks.set(block.key, replacement);
      rebuild.push(replacement);
    }

    // One synchronous DOM commit: retain annotations for unchanged blocks
    // and replace only those belonging to changed or externally removed
    // text. In particular, a failed scan never wipes the entire page.
    const hits = [...nextBlocks.values()].flatMap(block => block.entries.map(entry => entry.hit));
    snapshot = {state: "ready", hits, records: collected, title: document.title};
    editPage(() => {
      document.querySelectorAll(badgeSelector).forEach(el => {
        if (el.getAttribute("data-fth-owner") !== instanceId) el.remove();
      });
      for (const previous of blocksByKey.values()) {
        if (retained.has(previous)) continue;
        for (const entry of previous.entries) entry.badge?.remove();
      }
      for (let b = rebuild.length - 1; b >= 0; b--) {
        const entries = rebuild[b].entries;
        for (let i = entries.length - 1; i >= 0; i--) {
          const entry = entries[i];
          try {
            const placement=badgePlacement(entry.range,orientation);
            entry.suppressed=placement?.suppressed===true;
            if(!entry.suppressed)entry.badge = insertBadge(entry.hit, entry.range,placement);
          }
          catch { /* The next page update can repair this individual match. */ }
        }
      }
    });

    blocksByKey = nextBlocks;
    relevantAncestors = new WeakSet();
    ranges = new Map(); codeRanges = new Map();
    badges = new Map();
    for (const block of blocksByKey.values()) {
      for (const entry of block.entries) {
        ranges.set(entry.hit.key, entry.range);
        if (entry.codeRange) codeRanges.set(entry.hit.key, entry.codeRange);
        if (entry.badge) badges.set(entry.hit.key, entry.badge);
        for(let ancestor=entry.range.endContainer?.parentElement;ancestor&&!relevantAncestors.has(ancestor);ancestor=ancestor.parentElement)relevantAncestors.add(ancestor);
        for(let ancestor=entry.badge?.parentElement;ancestor&&!relevantAncestors.has(ancestor);ancestor=ancestor.parentElement)relevantAncestors.add(ancestor);
      }
    }
    // Detached fragments no longer need to be retained for cleanup.
    for (let i = splits.length - 1; i >= 0; i--) {
      if (!splits[i].left.isConnected || !splits[i].right.isConnected) splits.splice(i, 1);
    }
    cache = nextCache;
    initialized = true;
    const suppressed=[...blocksByKey.values()].reduce((n,b)=>n+b.entries.filter(e=>e.suppressed).length,0);
    const missing = snapshot.hits.length - badges.size - suppressed;
    if (missing && repairAttempts < 2) {
      repairAttempts++;
      pending = true;
    } else if (!missing) repairAttempts = 0;
    paint();
    notify();
  }

  function retire() {
    mode = "";
    serial++;
    clearTimeout(timer);
    observer?.disconnect();
    observer = undefined;
    pending = false;
    repairAttempts = 0;
    focus = null;
    preview.hide();
    cache.clear();
    blocksByKey.clear();
    relevantAncestors = new WeakSet();
    initialized = false;
    badges.clear();
    ranges.clear();
    codeRanges.clear();
    splits.length = 0;
  }

  document.addEventListener("fth-scanner-takeover", () => {
    if (!isActiveOwner()) retire();
  });

  function watch() {
    if (observer) return;
    observer = new MutationObserver(mutations => {
      if (!isActiveOwner()) { retire(); return; }
      if (!changedContent(mutations)) return;
      repairAttempts = 0;
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (mode && isActiveOwner()) scheduleScan();
      }, 450);
    });
    observer.observe(document.body, observeOptions);
  }

  function scheduleScan() {
    if (!isActiveOwner()) { retire(); return; }
    if (!mode) return;
    if (running) {
      pending = true;
      return;
    }
    running = true;
    const token = ++serial;
    perform(token).catch(error => {
      if (token !== serial) return;
      snapshot = initialized
        ? {...snapshot, state: "ready", note: "Page update failed; previous matches are still shown. " + error.message}
        : {...snapshot, state: "error", error: error.message};
      notify();
    }).finally(() => {
      running = false;
      if (pending && mode && isActiveOwner()) {
        pending = false;
        clearTimeout(timer);
        timer = setTimeout(() => scheduleScan(), 350);
      }
    });
  }

  function start(newMode) {
    if (!contextAlive()) { retire(); return; }
    claimOwnership();
    mode = newMode;
    repairAttempts = 0;
    if (document.body) watch();
    scheduleScan();
  }

  function stop() {
    mode = "";
    serial++;
    clearTimeout(timer);
    observer?.disconnect();
    observer = undefined;
    pending = false;
    repairAttempts = 0;
    focus = null;
    clearHighlights();
    clearBadges();
    cache.clear();
    blocksByKey.clear();
    relevantAncestors = new WeakSet();
    initialized = false;
    ranges.clear(); codeRanges.clear();
    if (document.documentElement?.getAttribute("data-fth-scanner") === instanceId) {
      document.documentElement.removeAttribute("data-fth-scanner");
    }
    snapshot = {state: "idle", hits: [], records: {}, title: document.title};
    notify();
  }

  document.addEventListener("fth-basinmap-updated", () => {
    if (!isActiveOwner()) { retire(); return; }
    if (snapshot.hits.length) paint();
  });

  chrome.runtime.onMessage.addListener((message, _, respond) => {
    if (message.type === "get-viewport") {
      const keys=[];
      for(const hit of published.hits){
        const range=ranges.get(hit.key);
        if(!range?.startContainer?.isConnected||!range?.endContainer?.isConnected)continue;
        try{
          const rects=range.getClientRects();
          if(Array.from(rects).some(r=>r.bottom>0&&r.right>0&&r.top<innerHeight&&r.left<innerWidth&&r.width>0&&r.height>0))keys.push(hit.key);
        }catch{}
      }
      respond({keys,url:location.href});
    } else if (message.type === "get-page") {
      const attached = [...badges.values()].filter(badge => badge.isConnected);
      respond({...published, focus, version: 5, badgeCount: attached.filter(badge => !badge.hidden).length,
        underlinedCount: crowdedKeys.size,
        suppressedBadgeCount: [...blocksByKey.values()].reduce((n,b)=>n+b.entries.filter(e=>e.suppressed).length,0),
        missingBadgeCount: Math.max(0, published.hits.length - attached.length - [...blocksByKey.values()].reduce((n,b)=>n+b.entries.filter(e=>e.suppressed).length,0))});
    } else if (message.type === "scan-page") {
      if (message.mode === "auto" && isBasinMapDocument()) {
        respond({ok: true, skipped: true});
        return;
      }
      start(message.mode === "auto" ? "auto" : "manual");
      respond({ok: true});
    } else if (message.type === "stop-auto") {
      if (mode === "auto") stop();
      respond({ok: true});
    } else if (message.type === "clear-page") {
      stop();
      respond({ok: true});
    } else if (message.type === "show-badges") {
      // "Show badges" for crowded lists on this page (until reload).
      badgesForced = message.force !== false; paint(); notify(true);
      respond({ok: true});
    } else if (message.type === "focus" || message.type === "jump" || message.type === "lookup-jump") {
      if (message.type === "lookup-jump") {
        const hit=snapshot.hits.find(candidate=>candidate.key===message.key);
        const range=ranges.get(message.key);
        if(!hit||hit.uncertain||!visible(hit)||!belongs(hit,{id:message.id})||!range?.startContainer?.isConnected||!range?.endContainer?.isConnected){
          respond({error:"This occurrence is no longer visible; refresh the page scan."});return;
        }
      }
      if (message.type === "focus" || message.type === "lookup-jump") {
        focus = message.id ?? null;
        paint();
      }
      const key = message.key || (focus !== null
        ? snapshot.hits.find(hit => visible(hit) && belongs(hit, {id: focus}))?.key
        : null);
      const range = ranges.get(key);
      const rect = range?.getBoundingClientRect();
      if (rect) {
        window.scrollBy({top: rect.top - innerHeight / 2, behavior: "smooth"});
      }
      pulseOccurrence(key, range);
      respond({ok: true});
    }
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (!isActiveOwner()) { retire(); return; }
    for (const key of Object.keys(changes)) changedSettings.add(key);
    for (const key of ["autoAll", "autoSites", "pausedSites"]) {
      if (changes[key]) auto[key] = changes[key].newValue ?? (key === "autoAll" ? false : []);
    }
    if (changes.highlightScope) {
      scope = changes.highlightScope.newValue === "aka" ? "aka" : "all";
      focus = null; paint(); notify(true);
    }
    if (changes.taxonFilter) {
      filterChanged = true;
      filter = validFilter(changes.taxonFilter.newValue);
      focus = null;
      paint();
      notify(true);
    }
    if(changes.referencePackRevision||changes.referencePrimaryProvider){
      for(const r of Object.values(snapshot.records)){if(!r)continue;delete r.pack_references;delete r.preferred_provider;}
      preview.hide();paint();notify(true);cache.clear();serial++;
      if(mode)scheduleScan();
    }
    if (changes.matchingSettings) {
      matching=readMatching(changes.matchingSettings.newValue);
      cache.clear();
      serial++;
      if(mode)scheduleScan();
    }
    if (changes.displaySettings) {
      display = readDisplay(changes.displaySettings.newValue);
      paint();
    }
    if (autoInitialized && mode === "auto" &&
      (changes.autoAll || changes.autoSites || changes.pausedSites) && !autoAllowed()) stop();
  });
  const settingsReady = chrome.storage.local.get(["autoSites", "autoAll", "pausedSites", "taxonFilter", "displaySettings", "matchingSettings", "highlightScope"]).then(settings => {
    if (!changedSettings.has("highlightScope")) scope = settings.highlightScope === "aka" ? "aka" : "all";
    for (const key of ["autoAll", "autoSites", "pausedSites"]) {
      if (!changedSettings.has(key) && settings[key] !== undefined) auto[key] = settings[key];
    }
    if (!changedSettings.has("matchingSettings")) matching=readMatching(settings.matchingSettings);
    if (!changedSettings.has("displaySettings")) display = readDisplay(settings.displaySettings);
    if (!filterChanged) filter = validFilter(settings.taxonFilter);
    autoInitialized = true;
    if (autoAllowed() && !mode) start("auto");
  }).catch(() => {});
})();
