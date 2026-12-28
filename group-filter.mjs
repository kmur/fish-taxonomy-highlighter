import {normalizeFilter} from "./taxonomy.mjs";

const STORAGE = "taxonFilter";
const RANK_LABEL = {order: "Order", family: "Family", genus: "Genus", iucn: "IUCN conservation status", environment: "Environment"};

export function createGroupFilter(onChange) {
  const panel = document.createElement("details");
  panel.className = "filter-card";
  const heading = document.createElement("summary");
  heading.textContent = "Taxon filter · All fish";
  panel.append(heading);

  const form = document.createElement("form");
  form.className = "filter-form";
  function field(label, control) {
    const wrapper = document.createElement("label");
    wrapper.append(document.createTextNode(label), control);
    form.append(wrapper);
  }
  function option(value, label) {
    const element = document.createElement("option");
    element.value = value;
    element.textContent = label;
    return element;
  }

  const rank = document.createElement("select");
  for (const [value, label] of Object.entries(RANK_LABEL)) rank.append(option(value, label));
  field("Filter by", rank);
  // One searchable box: type to narrow, pick from the list below it. The
  // hidden <select> keeps the chosen value.
  const search = document.createElement("input");
  search.type = "search";
  search.placeholder = "Find a taxon";
  search.autocomplete = "off";
  search.setAttribute("role", "combobox");
  search.setAttribute("aria-autocomplete", "list");
  search.setAttribute("aria-expanded", "false");
  const listId = "fth-group-options-" + Math.random().toString(36).slice(2, 8);
  search.setAttribute("aria-controls", listId);
  const list = document.createElement("div");
  list.className = "group-options"; list.id = listId; list.setAttribute("role", "listbox"); list.hidden = true;
  const combo = document.createElement("div");
  combo.className = "group-combo"; combo.append(search, list);
  field("Taxonomic group", combo);
  const taxon = document.createElement("select");
  taxon.hidden = true; form.append(taxon);
  const mode = document.createElement("select");
  mode.append(option("only", "Show only this group"), option("emphasize", "Emphasize this group"));
  mode.value = "emphasize"; mode.hidden = true;
  const modes = document.createElement("div");
  modes.className = "segments group-mode"; modes.setAttribute("role", "group");
  for (const [value, label] of [["emphasize", "Emphasize"], ["only", "Show only"]]) {
    const b = document.createElement("button"); b.type = "button"; b.dataset.mode = value; b.textContent = label;
    b.addEventListener("click", () => { mode.value = value; paintMode(); });
    modes.append(b);
  }
  const paintMode = () => { for (const b of modes.children) b.setAttribute("aria-pressed", String(b.dataset.mode === mode.value)); };
  paintMode();
  field("Display", modes); form.append(mode);

  const actions = document.createElement("div");
  actions.className = "actions";
  const apply = document.createElement("button");
  apply.className = "primary";
  apply.type = "submit";
  apply.textContent = "Apply filter";
  apply.disabled = true;
  const clear = document.createElement("button");
  clear.type = "button";
  clear.textContent = "Clear";
  clear.disabled = true;
  actions.append(apply, clear);
  form.append(actions);

  const note = document.createElement("p");
  note.className = "notice";
  note.textContent = "Applies to webpages and PDFs until cleared.";
  form.append(note);
  panel.append(form);

  const cache = new Map();
  let groups = [];
  let current = null;
  let request = 0;
  let loadedRank;
  let loaded = false;

  const labelFor = id => { const g = groups.find(item => String(item.id) === String(id)); return g ? g.name : ""; };
  function choose(group) {
    renderOptions(group.id);
    taxon.value = String(group.id); search.value = group.name; apply.disabled = false;
    list.hidden = true; search.setAttribute("aria-expanded", "false");
  }
  search.addEventListener("focus", () => { if (loadedRank === rank.value) renderOptions(Number(taxon.value || -1)); });
  search.addEventListener("blur", () => { list.hidden = true; search.setAttribute("aria-expanded", "false"); });
  search.addEventListener("keydown", event => {
    const items = [...list.children]; if (!items.length) return;
    const at = items.findIndex(item => item.classList.contains("active"));
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault(); list.hidden = false;
      const next = event.key === "ArrowDown" ? Math.min(items.length - 1, at + 1) : Math.max(0, at - 1);
      items.forEach((item, i) => item.classList.toggle("active", i === next));
    } else if (event.key === "Enter" && at >= 0) {
      event.preventDefault(); const group = groups.find(g => String(g.id) === items[at].dataset.id); if (group) choose(group);
    } else if (event.key === "Escape") { list.hidden = true; }
  });
  function renderOptions(selectedId) {
    const query = search.value.trim().toLocaleLowerCase();
    const matching = groups.filter(group =>
      group.name.toLocaleLowerCase().includes(query) || group.parent.toLocaleLowerCase().includes(query));
    const selected = matching.find(group => group.id === selectedId);
    taxon.replaceChildren(option("", matching.length ? "Choose a taxon…" : "No matching taxa"));
    // Limit the displayed list for large genera selections. A name search
    // finds every entry in the local catalog.
    const shown = matching.slice(0, 250);
    if (selected && !shown.includes(selected)) shown.unshift(selected);
    for (const group of shown) {
      const label = group.name + (group.parent ? " · " + group.parent : "") +
        (group.extinct ? " †" : "") + (group.provisional ? " (provisional)" : "");
      taxon.append(option(String(group.id), label));
    }
    if (selected) taxon.value = String(selected.id);
    else taxon.value = "";
    apply.disabled = !taxon.value;
    // Suggestions under the search box (first 12 matches).
    list.replaceChildren();
    const picked = taxon.value;
    for (const group of (query ? matching : shown).slice(0, 12)) {
      const item = document.createElement("div");
      item.className = "group-option"; item.setAttribute("role", "option"); item.dataset.id = String(group.id);
      item.setAttribute("aria-selected", String(String(group.id) === picked));
      item.textContent = group.name + (group.parent ? " · " + group.parent : "") + (group.extinct ? " †" : "");
      item.dataset.noI18n = "";
      item.addEventListener("mousedown", event => { event.preventDefault(); choose(group); });
      list.append(item);
    }
    const open = document.activeElement === search && list.childElementCount > 0 && !(picked && search.value === labelFor(picked));
    list.hidden = !open; search.setAttribute("aria-expanded", String(open));
    const fmtNum = n => globalThis.fthI18n?.number ? globalThis.fthI18n.number(n) : Number(n).toLocaleString();
    note.textContent = matching.length > 250
      ? fmtNum(matching.length) + " matches. Search to narrow the list."
      : "Applies to webpages and PDFs until cleared.";
    note.classList.remove("error");
  }

  async function load(selectedId) {
    const wanted = rank.value;
    const revision = ++request;
    apply.disabled = true;
    taxon.disabled = true;
    taxon.replaceChildren(option("", "Loading taxa…"));
    try {
      if (!cache.has(wanted)) {
        cache.set(wanted, chrome.runtime.sendMessage({type: "filter-groups", rank: wanted})
          .then(response => {
            if (response?.error || !Array.isArray(response?.groups)) throw new Error(response?.error || "Unable to load taxa");
            return response.groups;
          }).catch(error => {cache.delete(wanted); throw error;}));
      }
      const next = await cache.get(wanted);
      if (revision !== request) return;
      groups = next;
      loadedRank = wanted;
      taxon.disabled = false;
      renderOptions(selectedId);
    } catch (error) {
      if (revision !== request) return;
      taxon.replaceChildren(option("", "Taxa unavailable"));
      note.textContent = error.message;
      note.classList.add("error");
    }
  }

  function sync(value) {
    current = normalizeFilter(value);
    heading.textContent = current ? "Taxon filter · " + current.name : "Taxon filter · All fish";
    clear.disabled = !current;
    if (current) {
      rank.value = current.rank;
      mode.value = current.mode;
      search.value = "";
    }
    paintMode();
    if (panel.open) load(current?.id);
    onChange(current);
  }

  panel.addEventListener("toggle", () => {
    if (panel.open && loadedRank !== rank.value) load(current?.rank === rank.value ? current.id : undefined);
  });
  rank.addEventListener("change", () => {
    search.value = "";
    load();
  });
  search.addEventListener("input", () => {
    // Typing starts a new choice.
    if (taxon.value && search.value !== labelFor(taxon.value)) taxon.value = "";
    if (loadedRank === rank.value && !taxon.disabled) renderOptions(Number(taxon.value || -1));
  });
  taxon.addEventListener("change", () => { apply.disabled = !taxon.value; });

  form.addEventListener("submit", async event => {
    event.preventDefault();
    const group = groups.find(item => String(item.id) === taxon.value);
    if (!group || group.rank !== rank.value) return;
    try {
      await chrome.storage.local.set({[STORAGE]: {id: group.id, rank: group.rank, name: group.name, code: group.code, mode: mode.value}});
    } catch (error) {
      note.textContent = error.message;
      note.classList.add("error");
    }
  });
  clear.addEventListener("click", async () => {
    try { await chrome.storage.local.remove(STORAGE); }
    catch (error) { note.textContent = error.message; note.classList.add("error"); }
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes[STORAGE]) {
      loaded = true;
      sync(changes[STORAGE].newValue);
    }
  });
  chrome.storage.local.get(STORAGE).then(value => {
    if (!loaded) sync(value[STORAGE]);
  }).catch(error => {
    note.textContent = error.message;
    note.classList.add("error");
  });
  return panel;
}
