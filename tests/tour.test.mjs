import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { TOUR_SEEN_KEY, TOUR_STEPS, createPanelTour } from "../tour.mjs";

const panelHtml = readFileSync(new URL("../panel.html", import.meta.url), "utf8");

test("Side Panel Quick Tour navigates all 5 steps, highlights targets, closes on Escape, and persists fthTourSeen", async () => {
  const dom = new JSDOM(panelHtml, { url: "chrome-extension://test/panel.html" });
  const stored = {};
  let finished = 0;
  const fakeStorage = {
    local: {
      set: async (obj) => Object.assign(stored, obj),
    },
  };

  const tour = createPanelTour({
    doc: dom.window.document,
    storage: fakeStorage,
    onFinish: () => {
      finished += 1;
    },
  });

  assert.equal(tour.isActive(), false);
  tour.start();
  assert.equal(tour.isActive(), true);
  assert.equal(tour.currentStep(), 0);

  const dialog = dom.window.document.querySelector(".panel-tour");
  assert.ok(dialog);
  assert.equal(dialog.getAttribute("role"), "dialog");
  assert.ok(dom.window.document.querySelector("#panel-actions")?.classList.contains("tour-highlight"));
  assert.match(dialog.textContent, /Step 1 of 5/);

  const nextBtn = dialog.querySelector(".panel-tour-actions .primary");
  const backBtn = dialog.querySelector(".panel-tour-actions .secondary");
  assert.equal(backBtn.disabled, true);
  assert.equal(nextBtn.textContent, "Next");

  nextBtn.click();
  assert.equal(tour.currentStep(), 1);
  assert.ok(dom.window.document.querySelector("#panel-matches")?.classList.contains("tour-highlight"));
  assert.equal(dom.window.document.querySelector("#panel-actions")?.classList.contains("tour-highlight"), false);

  dialog.querySelector(".panel-tour-actions .secondary").click();
  assert.equal(tour.currentStep(), 0);

  for (let i = 0; i < TOUR_STEPS.length - 1; i++) {
    dialog.querySelector(".panel-tour-actions .primary").click();
  }
  assert.equal(tour.currentStep(), TOUR_STEPS.length - 1);
  const doneBtn = dialog.querySelector(".panel-tour-actions .primary");
  assert.equal(doneBtn.textContent, "Done");
  doneBtn.click();

  assert.equal(tour.isActive(), false);
  assert.equal(dom.window.document.querySelector(".panel-tour"), null);
  assert.equal(dom.window.document.querySelector(".tour-highlight"), null);
  assert.equal(stored[TOUR_SEEN_KEY], true);
  assert.equal(finished, 1);

  // Also test Escape closing from step 2
  tour.start(2);
  assert.equal(tour.isActive(), true);
  dom.window.document.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  assert.equal(tour.isActive(), false);
  assert.equal(dom.window.document.querySelector(".panel-tour"), null);
});
