import { isBasinMapFeatureAvailable } from "./basinmap-bridge.mjs";
export const TOUR_SEEN_KEY = "fthTourSeen";

export function getTourSteps() {
  const bmAvailable = isBasinMapFeatureAvailable();
  return [
    {
      id: "scan",
      target: "#panel-actions",
      title: "Scan webpages and PDFs",
      body: "Click Scan this page to highlight fish names, or Open local PDF… to read a PDF offline. Use Auto-scan or Always scan this site for hands-free scanning.",
    },
    {
      id: "matches",
      target: "#panel-matches",
      title: "Matches, badges and citations",
      body: "Inspect current official names, older synonyms, habitat and conservation (IUCN) pills, and hover cards. Use Copy checklist or Copy citation (including APA/MLA) inside any card.",
    },
    {
      id: "lookup",
      target: "#panel-lookup",
      title: "Quick Lookup and saved species",
      body: "Search scientific or common fish names offline, filter by habitat or conservation status, and save species with ★ and personal notes.",
    },
    bmAvailable
      ? {
          id: "basinmap",
          target: ".panel-header-nav",
          title: "BasinMap, previews and Quick Actions",
          body: "Click the on BasinMap summary pill or use Preview map inside cards for inline maps. Press Ctrl+K (or ⌕) anytime for Quick Actions, or ? to replay this tour.",
        }
      : {
          id: "shortcuts",
          target: ".panel-header-nav",
          title: "Quick Actions, citations and exports",
          body: "Press Ctrl+K (or ⌕) anytime to jump to any tool, filter, or citation format, or click ? to replay this tour.",
        },
    {
      id: "controls",
      target: "#panel-controls",
      title: "Controls, theme and exports",
      body: "Adjust display options, light/dark theme, language, and optional packs in Controls, or open Export… in Matches for CSV, linked HTML, and PDFs.",
    },
  ];
}

export const TOUR_STEPS = getTourSteps();

function tr(key, vars) {
  let out = globalThis.fthI18n?.t?.(key) ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      out = out.replace(`{${k}}`, String(v));
    }
  }
  return out;
}

export function createPanelTour({
  doc = globalThis.document,
  storage = globalThis.chrome?.storage,
  onFinish,
} = {}) {
  let card = null;
  let active = false;
  let index = 0;
  let highlightedEl = null;
  let prevTargetPos = "";

  function clearHighlight() {
    if (highlightedEl) {
      highlightedEl.classList.remove("tour-highlight");
      if (prevTargetPos !== "") highlightedEl.style.position = prevTargetPos;
      else highlightedEl.style.removeProperty("position");
      highlightedEl = null;
      prevTargetPos = "";
    }
  }

  function persistSeen() {
    void storage?.local?.set?.({ [TOUR_SEEN_KEY]: true })?.catch?.(() => {});
  }

  function close({ markSeen = true } = {}) {
    if (!active) return;
    active = false;
    clearHighlight();
    doc.removeEventListener("keydown", onKeyDown, true);
    card?.remove();
    card = null;
    if (markSeen) persistSeen();
    onFinish?.();
  }

  function onKeyDown(event) {
    if (!active) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close({ markSeen: true });
    }
  }

  function renderStep() {
    if (!card || !active) return;
    const steps = getTourSteps();
    const step = steps[index];
    clearHighlight();

    const target = step?.target ? doc.querySelector(step.target) : null;
    if (target) {
      highlightedEl = target;
      prevTargetPos = target.style.position || "";
      target.classList.add("tour-highlight");
      target.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    }

    card.replaceChildren();

    const head = doc.createElement("div");
    head.className = "panel-tour-head";

    const counter = doc.createElement("span");
    counter.className = "panel-tour-step";
    counter.dataset.noI18n = "";
    counter.textContent = tr("Step {current} of {total}", {
      current: index + 1,
      total: steps.length,
    });

    const closeBtn = doc.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "panel-tour-close";
    closeBtn.setAttribute("aria-label", tr("Close"));
    closeBtn.textContent = "×";
    closeBtn.addEventListener("click", () => close({ markSeen: true }));

    head.append(counter, closeBtn);

    const title = doc.createElement("h3");
    title.className = "panel-tour-title";
    title.textContent = tr(step.title);

    const body = doc.createElement("p");
    body.className = "panel-tour-body";
    body.textContent = tr(step.body);

    const actions = doc.createElement("div");
    actions.className = "panel-tour-actions";

    const backBtn = doc.createElement("button");
    backBtn.type = "button";
    backBtn.className = "secondary";
    backBtn.textContent = tr("Back");
    backBtn.disabled = index === 0;
    backBtn.addEventListener("click", () => {
      if (index > 0) {
        index -= 1;
        renderStep();
      }
    });

    const nextBtn = doc.createElement("button");
    nextBtn.type = "button";
    nextBtn.className = "primary";
    const isLast = index >= steps.length - 1;
    nextBtn.textContent = tr(isLast ? "Done" : "Next");
    nextBtn.addEventListener("click", () => {
      if (isLast) {
        close({ markSeen: true });
      } else {
        index += 1;
        renderStep();
      }
    });

    actions.append(backBtn, nextBtn);
    card.append(head, title, body, actions);
  }

  function start(startIndex = 0) {
    if (!doc?.body) return;
    index = Math.max(0, Math.min(TOUR_STEPS.length - 1, Number(startIndex) || 0));
    if (!card) {
      card = doc.createElement("section");
      card.className = "panel-tour";
      card.setAttribute("role", "dialog");
      card.setAttribute("aria-label", tr("Quick tour"));
      doc.body.append(card);
    }
    if (!active) {
      active = true;
      doc.addEventListener("keydown", onKeyDown, true);
    }
    renderStep();
    card.querySelector(".panel-tour-actions .primary")?.focus?.();
  }

  return {
    start,
    close,
    isActive: () => active,
    currentStep: () => index,
  };
}
