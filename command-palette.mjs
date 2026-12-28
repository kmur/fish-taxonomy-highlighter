function tr(key) {
  return globalThis.fthI18n?.t?.(key) ?? key;
}

export function filterPaletteActions(actions, query) {
  const list = Array.isArray(actions) ? actions : [];
  const raw = String(query || "").trim().toLocaleLowerCase();
  if (!raw) return list;
  const tokens = raw.split(/\s+/).filter(Boolean);
  if (!tokens.length) return list;
  return list.filter((item) => {
    if (!item || typeof item !== "object") return false;
    const haystack = [
      item.title,
      item.description,
      item.group,
      item.category,
      item.keywords,
    ]
      .filter(Boolean)
      .join(" ")
      .toLocaleLowerCase();
    return tokens.every((tok) => haystack.includes(tok));
  });
}

export function createCommandPalette({
  doc = globalThis.document,
  getActions = () => [],
} = {}) {
  let backdrop = null;
  let dialog = null;
  let input = null;
  let listEl = null;
  let activeIndex = 0;
  let filtered = [];
  let returnFocus = null;

  function renderList() {
    if (!listEl || !doc) return;
    listEl.replaceChildren();
    if (!filtered.length) {
      const empty = doc.createElement("p");
      empty.className = "cmd-palette-empty";
      empty.textContent = tr("No matching actions.");
      listEl.append(empty);
      input?.removeAttribute?.("aria-activedescendant");
      return;
    }
    if (activeIndex < 0 || activeIndex >= filtered.length) activeIndex = 0;
    let lastGroup = "";
    filtered.forEach((item, idx) => {
      const groupName = String(item.group || item.category || "").trim();
      if (groupName && groupName !== lastGroup) {
        lastGroup = groupName;
        const header = doc.createElement("div");
        header.className = "cmd-palette-group-label";
        header.setAttribute("role", "presentation");
        header.textContent = tr(groupName);
        listEl.append(header);
      }
      const btn = doc.createElement("button");
      btn.type = "button";
      btn.className = "cmd-palette-item" + (idx === activeIndex ? " is-active" : "");
      btn.id = `cmd-palette-opt-${idx}`;
      btn.setAttribute("role", "option");
      btn.setAttribute("aria-selected", String(idx === activeIndex));

      const main = doc.createElement("div");
      main.className = "cmd-palette-item-main";
      if (item.category) {
        const cat = doc.createElement("span");
        cat.className = "cmd-palette-cat";
        cat.textContent = tr(item.category);
        main.append(cat);
      }
      const title = doc.createElement("span");
      title.className = "cmd-palette-title";
      title.textContent = item.titleNoI18n ? item.title : tr(item.title);
      if (item.titleNoI18n) title.dataset.noI18n = "";
      main.append(title);

      if (item.shortcut) {
        const kbd = doc.createElement("kbd");
        kbd.className = "cmd-palette-kbd";
        kbd.dataset.noI18n = "";
        kbd.textContent = item.shortcut;
        main.append(kbd);
      }
      btn.append(main);

      if (item.description) {
        const desc = doc.createElement("span");
        desc.className = "cmd-palette-desc";
        desc.textContent = tr(item.description);
        btn.append(desc);
      }

      btn.addEventListener("mouseenter", () => {
        if (activeIndex !== idx) {
          activeIndex = idx;
          updateActiveSelection(false);
        }
      });
      btn.addEventListener("click", () => {
        runAction(item);
      });
      listEl.append(btn);
    });
    if (filtered[activeIndex]) {
      input?.setAttribute?.("aria-activedescendant", `cmd-palette-opt-${activeIndex}`);
    }
  }

  function updateActiveSelection(scroll = true) {
    if (!listEl) return;
    const buttons = [...listEl.querySelectorAll(".cmd-palette-item")];
    buttons.forEach((btn, idx) => {
      const selected = idx === activeIndex;
      btn.classList.toggle("is-active", selected);
      btn.setAttribute("aria-selected", String(selected));
      if (selected && scroll) btn.scrollIntoView?.({ block: "nearest" });
    });
    if (filtered[activeIndex]) {
      input?.setAttribute?.("aria-activedescendant", `cmd-palette-opt-${activeIndex}`);
    }
  }

  function refreshFilter() {
    const raw = typeof getActions === "function" ? getActions() : [];
    const available = (Array.isArray(raw) ? raw : []).filter((a) => a && a.hidden !== true);
    filtered = filterPaletteActions(available, input?.value || "");
    activeIndex = 0;
    renderList();
  }

  function runAction(item) {
    if (!item || typeof item.run !== "function") return;
    close({ restoreFocus: false });
    try {
      void item.run();
    } catch {}
  }

  function onKeyDown(event) {
    if (!isOpen()) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close({ restoreFocus: true });
      return;
    }
    if (event.key === "ArrowDown") {
      if (!filtered.length) return;
      event.preventDefault();
      activeIndex = (activeIndex + 1) % filtered.length;
      updateActiveSelection(true);
      return;
    }
    if (event.key === "ArrowUp") {
      if (!filtered.length) return;
      event.preventDefault();
      activeIndex = (activeIndex - 1 + filtered.length) % filtered.length;
      updateActiveSelection(true);
      return;
    }
    if (event.key === "Enter") {
      if (!filtered.length) return;
      const target = event.target;
      if (target && target.classList?.contains?.("cmd-palette-close")) return;
      event.preventDefault();
      runAction(filtered[activeIndex] || filtered[0]);
    }
  }

  function open() {
    if (!doc?.body) return;
    if (isOpen()) {
      input?.focus?.();
      input?.select?.();
      return;
    }
    returnFocus = doc.activeElement || null;

    backdrop = doc.createElement("div");
    backdrop.className = "cmd-palette-backdrop";
    backdrop.addEventListener("click", (event) => {
      if (event.target === backdrop) close({ restoreFocus: true });
    });

    dialog = doc.createElement("div");
    dialog.className = "cmd-palette";
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-label", tr("Quick actions"));

    const head = doc.createElement("div");
    head.className = "cmd-palette-head";

    input = doc.createElement("input");
    input.type = "search";
    input.className = "cmd-palette-input";
    input.placeholder = tr("Find a feature or action…");
    input.setAttribute("aria-label", tr("Find a feature or action"));
    input.setAttribute("autocomplete", "off");
    input.setAttribute("spellcheck", "false");
    input.addEventListener("input", refreshFilter);

    const closeBtn = doc.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "cmd-palette-close";
    closeBtn.setAttribute("aria-label", tr("Close"));
    closeBtn.textContent = "×";
    closeBtn.addEventListener("click", () => close({ restoreFocus: true }));

    head.append(input, closeBtn);

    listEl = doc.createElement("div");
    listEl.className = "cmd-palette-list";
    listEl.setAttribute("role", "listbox");

    const foot = doc.createElement("p");
    foot.className = "cmd-palette-foot";
    foot.textContent = tr("↑↓ navigate · Enter run · Esc close");

    dialog.append(head, listEl, foot);
    backdrop.append(dialog);
    doc.body.append(backdrop);

    doc.addEventListener("keydown", onKeyDown, true);
    refreshFilter();
    input.focus?.();
  }

  function close({ restoreFocus = false } = {}) {
    if (!backdrop) return;
    doc.removeEventListener("keydown", onKeyDown, true);
    backdrop.remove();
    backdrop = null;
    dialog = null;
    input = null;
    listEl = null;
    filtered = [];
    activeIndex = 0;
    if (restoreFocus && returnFocus && typeof returnFocus.focus === "function" && returnFocus.isConnected) {
      returnFocus.focus();
    }
    returnFocus = null;
  }

  function isOpen() {
    return Boolean(backdrop && backdrop.isConnected);
  }

  function toggle() {
    if (isOpen()) close({ restoreFocus: true });
    else open();
  }

  return { open, close, isOpen, toggle };
}
