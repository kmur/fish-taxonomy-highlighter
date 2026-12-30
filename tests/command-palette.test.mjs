import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { filterPaletteActions, createCommandPalette } from "../command-palette.mjs";

test("filterPaletteActions matches multi-token queries across title, category, description, and keywords", () => {
  const actions = [
    { id: "a", category: "BasinMap", title: "Filter to Mapped on BasinMap", description: "Range maps", keywords: "biogeography" },
    { id: "b", category: "Export", title: "Open Export & BasinMap localities CSV", description: "Download template", keywords: "localities" },
    { id: "c", category: "Help", title: "Start Quick tour", description: "Step through tools", keywords: "onboarding" },
  ];

  assert.equal(filterPaletteActions(actions, "").length, 3);
  assert.deepEqual(filterPaletteActions(actions, "csv localities").map((a) => a.id), ["b"]);
  assert.deepEqual(filterPaletteActions(actions, "tour").map((a) => a.id), ["c"]);
  assert.deepEqual(filterPaletteActions(actions, "biogeo range").map((a) => a.id), ["a"]);
  assert.deepEqual(filterPaletteActions(actions, "nonexistent"), []);
});

test("createCommandPalette opens, filters, navigates via Arrow keys, runs via Enter, and closes via Escape", () => {
  const dom = new JSDOM("<!doctype html><html><body><button id='opener'>Open</button></body></html>");
  const { document } = dom.window;
  const ran = [];

  const palette = createCommandPalette({
    doc: document,
    getActions: () => [
      { id: "first", group: "Scan & inspect", category: "Matches", title: "Scan this page", run: () => ran.push("first") },
      { id: "hidden-act", group: "BasinMap", category: "BasinMap", title: "Hidden action", hidden: true, run: () => ran.push("hidden") },
      { id: "second", group: "Filter & compare", category: "BasinMap", title: "Filter to Mapped on BasinMap", run: () => ran.push("second") },
      { id: "third", group: "Appearance & help", category: "View", title: "Switch to dark theme", run: () => ran.push("third") },
    ],
  });

  const opener = document.getElementById("opener");
  opener.focus();
  assert.equal(palette.isOpen(), false);

  palette.open();
  assert.equal(palette.isOpen(), true);
  assert.equal(document.querySelectorAll(".cmd-palette-item").length, 3);
  assert.deepEqual(
    [...document.querySelectorAll(".cmd-palette-group-label")].map((el) => el.textContent),
    ["Scan & inspect", "Filter & compare", "Appearance & help"]
  );

  const input = document.querySelector(".cmd-palette-input");
  assert.ok(input);

  // Move selection with ArrowDown and run with Enter
  document.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
  const items = [...document.querySelectorAll(".cmd-palette-item")];
  assert.equal(items[1].classList.contains("is-active"), true);

  document.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  assert.deepEqual(ran, ["second"]);
  assert.equal(palette.isOpen(), false);

  // Filter then close with Escape
  opener.focus();
  palette.open();
  const input2 = document.querySelector(".cmd-palette-input");
  input2.value = "dark";
  input2.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  assert.equal(document.querySelectorAll(".cmd-palette-item").length, 1);

  document.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  assert.equal(palette.isOpen(), false);
  assert.equal(document.activeElement, opener);
});
