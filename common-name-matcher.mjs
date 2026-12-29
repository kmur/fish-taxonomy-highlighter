import { maskNonTaxonText } from "./non-taxon-text.mjs";

// Opt-in in-page common-name matching uses strictly unambiguous English
// multi-word species names (plus this small allowlist of unmistakable
// single-word fish names). Generic 1-word traps like bass/trout/carp/angler
// are intentionally excluded and handled via right-click Quick Lookup.
export const SINGLE_WORD_ALLOWLIST = new Set([
  "albacore",
  "arapaima",
  "barramundi",
  "bluegill",
  "bonefish",
  "bowfin",
  "cobia",
  "coelacanth",
  "dolphinfish",
  "flagfish",
  "goldfish",
  "guppy",
  "kribensis",
  "logperch",
  "mandarinfish",
  "muskellunge",
  "muskie",
  "paddlefish",
  "pumpkinseed",
  "roosterfish",
  "sauger",
  "shellcracker",
  "stonecat",
  "swordfish",
  "tarpon",
  "tench",
  "wahoo",
  "walleye",
  "warmouth",
  "zebrafish",
]);

export const MULTI_WORD_BLOCKLIST = new Set([
  "american angler",
  "angler fish",
  "bait fish",
  "big fish",
  "black bass",
  "black fish",
  "blue fish",
  "boar fish",
  "brown fish",
  "bug fish",
  "cat fish",
  "coarse fish",
  "common eel",
  "common fish",
  "crazy fish",
  "deal fish",
  "dirt fish",
  "dog fish",
  "electric fish",
  "fire fish",
  "flat fish",
  "flying fish",
  "freshwater eel",
  "freshwater fish",
  "game fish",
  "gold fish",
  "gray fish",
  "green fish",
  "grey fish",
  "ice fish",
  "king fish",
  "lake fish",
  "lizard fish",
  "marine fish",
  "mud fish",
  "nuisance fish",
  "pan fish",
  "pest fish",
  "pilot fish",
  "red fish",
  "river fish",
  "rock fish",
  "rough fish",
  "saltwater fish",
  "sand fish",
  "sea eel",
  "sea fish",
  "silver fish",
  "small fish",
  "sport fish",
  "stone fish",
  "sun fish",
  "trash fish",
  "trophy fish",
  "white fish",
  "wreck fish",
  "yellow fish",
]);

const TOKEN = /[\p{L}\p{M}0-9']+/gu;
const VALID_GAP = /^(?:[ \t]+|[-–—]|\r?\n[ \t]*)$/;

function normalizeToken(raw) {
  return String(raw || "")
    .normalize("NFC")
    .toLowerCase()
    .replaceAll("’", "'")
    .replace(/'s$/u, "");
}

function tokenizeWords(text) {
  const tokens = [];
  for (const m of String(text || "").matchAll(TOKEN)) {
    const word = normalizeToken(m[0]);
    if (!word) continue;
    tokens.push({ word, start: m.index, end: m.index + m[0].length });
  }
  return tokens;
}

function singularForms(word) {
  const out = [];
  if (word.endsWith("ies") && word.length >= 5) out.push(word.slice(0, -3) + "y");
  if (word.endsWith("es") && word.length >= 4) out.push(word.slice(0, -2));
  if (word.endsWith("s") && !word.endsWith("ss") && word.length >= 4) out.push(word.slice(0, -1));
  return out;
}

function isBlockedPhrase(words) {
  const joined = words.join(" ");
  if (MULTI_WORD_BLOCKLIST.has(joined)) return true;
  if (words.length >= 2 && words.at(-1) === "angler") return true;
  return false;
}

export function createCommonNameMatcher(index, { vernaculars = null, aquariumAliases = null } = {}) {
  const byPhrase = new Map();
  const tokensByPhrase = new Map();

  function ingest(data) {
    for (const pair of data?.names || []) {
      if (!Array.isArray(pair) || typeof pair[0] !== "number" || typeof pair[1] !== "string") continue;
      if (pair[3]) continue; // non-English curated tag
      const tid = pair[0];
      const row = index?.taxa?.[tid];
      if (!row || row[1] !== 3 || (row[3] & 1)) continue;
      const words = tokenizeWords(pair[1]).map((t) => t.word);
      if (!words.length || words.length > 6) continue;
      const key = words.join(" ");
      let set = byPhrase.get(key);
      if (!set) {
        set = new Set();
        byPhrase.set(key, set);
        tokensByPhrase.set(key, words);
      }
      set.add(tid);
    }
  }

  ingest(aquariumAliases);
  ingest(vernaculars);

  // Trie node: children Map(word -> node), optional leaf tid & phrase
  const root = { next: new Map(), tid: -1, phrase: "" };
  let phraseCount = 0;

  for (const [key, tids] of byPhrase) {
    if (tids.size !== 1) continue;
    const words = tokensByPhrase.get(key);
    if (words.length === 1) {
      if (!SINGLE_WORD_ALLOWLIST.has(words[0])) continue;
    } else if (isBlockedPhrase(words)) {
      continue;
    }
    const tid = tids.values().next().value;
    let node = root;
    for (const w of words) {
      let child = node.next.get(w);
      if (!child) {
        child = { next: new Map(), tid: -1, phrase: "" };
        node.next.set(w, child);
      }
      node = child;
    }
    node.tid = tid;
    node.phrase = key;
    phraseCount++;
  }

  function overlaps(start, end, existingHits) {
    for (const h of existingHits) {
      if (start < h.end && end > h.start) return true;
    }
    return false;
  }

  function scan(text, existingHits = []) {
    if (!phraseCount || typeof text !== "string" || text.length < 4) return [];
    const masked = maskNonTaxonText(text);
    const tokens = tokenizeWords(masked);
    if (!tokens.length) return [];

    const hits = [];
    for (let i = 0; i < tokens.length; i++) {
      let node = root;
      let best = null;
      for (let j = i; j < tokens.length; j++) {
        if (j > i) {
          const gap = masked.slice(tokens[j - 1].end, tokens[j].start);
          if (!VALID_GAP.test(gap)) break;
        }
        const w = tokens[j].word;
        const exact = node.next.get(w);
        if (exact) {
          if (exact.tid >= 0) {
            best = { endIdx: j, tid: exact.tid, end: tokens[j].end };
          }
          node = exact;
          continue;
        }
        // Only check plural stripping as a terminal word match.
        let pluralMatch = null;
        for (const base of singularForms(w)) {
          const cand = node.next.get(base);
          if (cand && cand.tid >= 0) {
            pluralMatch = cand;
            break;
          }
        }
        if (pluralMatch) {
          best = { endIdx: j, tid: pluralMatch.tid, end: tokens[j].end };
        }
        break;
      }
      if (!best) continue;
      const start = tokens[i].start;
      const end = best.end;
      if (overlaps(start, end, existingHits)) continue;
      const tid = best.tid;
      hits.push({
        start,
        end,
        written: text.slice(start, end),
        ids: [tid],
        form: "common-name",
        uncertain: false,
        match_method: "common-name",
        inferred_name: index.taxa[tid][0],
      });
      i = best.endIdx;
    }
    return hits;
  }

  return { scan, size: phraseCount };
}
