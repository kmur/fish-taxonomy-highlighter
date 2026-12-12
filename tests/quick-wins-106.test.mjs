import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {
  siteOriginForUrl,
  siteHostForUrl,
  isSiteAutoEnabled,
  toggleSiteAutoFromClick,
} from "../panel-site-allow.mjs";

function makeApi({granted = true, autoSites = [], pausedSites = [], approve = true} = {}) {
  const events = [];
  const data = {autoSites: [...autoSites], pausedSites: [...pausedSites]};
  return {
    events,
    data,
    api: {
      permissions: {
        contains: async p => {
          events.push(["contains", p.origins]);
          return granted;
        },
        request: p => {
          events.push(["request", p.origins]);
          granted = approve;
          return Promise.resolve(approve);
        },
      },
      storage: {
        local: {
          get: async () => data,
        },
      },
      runtime: {
        sendMessage: async msg => {
          events.push(["sendMessage", msg]);
          if (msg.type === "set-auto") {
            if (msg.enabled) {
              data.autoSites = [...new Set([...data.autoSites, msg.origin])];
              data.pausedSites = data.pausedSites.filter(s => s !== msg.origin);
            } else {
              data.autoSites = data.autoSites.filter(s => s !== msg.origin);
            }
          }
          return {ok: true};
        },
      },
    },
  };
}

test("siteOriginForUrl and siteHostForUrl handle http(s) and reject restricted/invalid URLs", () => {
  assert.equal(siteOriginForUrl("https://en.wikipedia.org/wiki/Aphyosemion"), "https://en.wikipedia.org/*");
  assert.equal(siteHostForUrl("https://en.wikipedia.org/wiki/Aphyosemion"), "en.wikipedia.org");
  assert.equal(siteOriginForUrl("http://example.org:8080/fish"), "http://example.org/*");
  assert.equal(siteHostForUrl("http://example.org:8080/fish"), "example.org");
  assert.equal(siteOriginForUrl("chrome://extensions"), "");
  assert.equal(siteHostForUrl("chrome://extensions"), "");
  assert.equal(siteOriginForUrl("file:///tmp/fish.pdf"), "");
  assert.equal(siteOriginForUrl(""), "");
});

test("toggleSiteAutoFromClick requests single-origin permission synchronously and updates worker autoSites", async () => {
  const f = makeApi({granted: false, approve: true});
  const url = "https://en.wikipedia.org/wiki/Stingray";
  assert.equal(await isSiteAutoEnabled(f.api, url), false);

  const pending = toggleSiteAutoFromClick(f.api, url, 17, true);
  assert.deepEqual(f.events[0], ["request", ["https://en.wikipedia.org/*"]]);
  assert.equal(await pending, true);
  assert.deepEqual(f.events[1], [
    "sendMessage",
    {type: "set-auto", origin: "https://en.wikipedia.org/*", enabled: true, tabId: 17},
  ]);
  assert.equal(await isSiteAutoEnabled(f.api, url), true);

  assert.equal(await toggleSiteAutoFromClick(f.api, url, 17, false), false);
  assert.equal(await isSiteAutoEnabled(f.api, url), false);
});

test("toggleSiteAutoFromClick stops cleanly when permission is denied or site is paused", async () => {
  const denied = makeApi({granted: false, approve: false});
  const url = "https://fishbase.org/summary/123";
  assert.equal(await toggleSiteAutoFromClick(denied.api, url, 5, true), false);
  assert.equal(denied.events.length, 1);
  assert.equal(await isSiteAutoEnabled(denied.api, url), false);

  const paused = makeApi({
    granted: true,
    autoSites: ["https://fishbase.org/*"],
    pausedSites: ["https://fishbase.org/*"],
  });
  assert.equal(await isSiteAutoEnabled(paused.api, url), false);
});

test("panel, preview and summary expose welcome tip, site toggle and synonym mapping arrow", () => {
  const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
  const html = read("panel.html");
  const panel = read("panel.mjs");
  const preview = read("preview.js");
  const summary = read("summary.mjs");

  assert.match(html, /id="panel-allow-site"/);
  assert.match(html, /id="panel-welcome"/);
  assert.match(html, /id="panel-welcome-dismiss"/);
  assert.match(panel, /toggleSiteAutoFromClick/);
  assert.match(panel, /fthWelcomeDismissed/);
  assert.match(preview, /synonym-map/);
  assert.match(summary, /synonym-map/);
});
