// Index page-number mapping, clickable page jump links, and Index <-> Body
// cross-reference recovery for OCR-garbled taxa in archival/reference PDFs.

const RANKS = new Set(["order", "family", "genus", "species"]);

function folded(text) {
  return typeof text === "string"
    ? text.normalize("NFC").replace(/æ/gi, "ae").replace(/œ/gi, "oe")
    : "";
}

function cleanAlpha(text) {
  return folded(text).toLowerCase().replace(/[^a-z]+/g, "");
}

function diceSimilarity(a, b) {
  const s1 = cleanAlpha(a), s2 = cleanAlpha(b);
  if (!s1 || !s2) return 0;
  if (s1 === s2) return 1;
  if (s1.length < 2 || s2.length < 2) return s1[0] === s2[0] ? 0.5 : 0;
  const bigrams = str => {
    const map = new Map();
    for (let i = 0; i < str.length - 1; i++) {
      const bg = str.slice(i, i + 2);
      map.set(bg, (map.get(bg) || 0) + 1);
    }
    return map;
  };
  const m1 = bigrams(s1), m2 = bigrams(s2);
  let overlap = 0;
  for (const [bg, count] of m1) {
    if (m2.has(bg)) overlap += Math.min(count, m2.get(bg));
  }
  return (2 * overlap) / (s1.length + s2.length - 2);
}

export function extractPageMarginLines(extracted) {
  const lines = String(extracted?.text || "")
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean);
  if (!lines.length) return { topLines: [], bottomLines: [] };
  const clip = l => (l.length > 80 ? l.slice(0, 80) : l);
  return {
    topLines: lines.slice(0, 2).map(clip),
    bottomLines: lines.slice(-2).map(clip),
  };
}

// Calibrate printed book page number <-> PDF page index (1-indexed).
// Tier 1 uses native PDF /PageLabels; Tier 2 falls back to modal
// running header/footer page numbers when labels are missing.
export function buildPageNumberMap(pageLabels, pageMarginLines, totalPages) {
  const total = Math.max(0, Number(totalPages) || 0);
  const empty = () => ({
    source: "none",
    confident: false,
    offset: null,
    printedToPdf: new Map(),
    pdfToPrinted: new Map(),
    resolve: () => null,
  });
  if (!total) return empty();

  if (Array.isArray(pageLabels) && pageLabels.length) {
    const printedToPdf = new Map();
    const pdfToPrinted = new Map();
    const offsetCounts = new Map();
    let numericCount = 0;
    let minLabeledPdf = Infinity;
    for (let i = 0; i < Math.min(total, pageLabels.length); i++) {
      const raw = String(pageLabels[i] ?? "").trim();
      if (!/^\d{1,5}$/.test(raw)) continue;
      const printed = Number(raw);
      if (printed < 1 || printed > total + 100) continue;
      const pdfPage = i + 1;
      numericCount++;
      if (pdfPage < minLabeledPdf) minLabeledPdf = pdfPage;
      if (!printedToPdf.has(printed)) printedToPdf.set(printed, pdfPage);
      if (!pdfToPrinted.has(pdfPage)) pdfToPrinted.set(pdfPage, printed);
      const off = pdfPage - printed;
      offsetCounts.set(off, (offsetCounts.get(off) || 0) + 1);
    }
    if (numericCount >= 3) {
      let bestOffset = null, bestCount = 0;
      for (const [off, count] of offsetCounts) {
        if (count > bestCount) { bestCount = count; bestOffset = off; }
      }
      const consistentRatio = bestCount / numericCount;
      // Fill isolated unlabelled pages (e.g. chapter-1 page "1" where /PageLabels is blank).
      if (consistentRatio >= 0.8 && bestOffset !== null) {
        for (let pdfPage = 1; pdfPage <= total; pdfPage++) {
          if (String(pageLabels[pdfPage - 1] ?? "").trim()) continue;
          const printed = pdfPage - bestOffset;
          if (printed < 1 || printed > total) continue;
          if (printedToPdf.has(printed) || pdfToPrinted.has(pdfPage)) continue;
          if (pdfToPrinted.has(pdfPage + 1) || pdfToPrinted.has(pdfPage - 1)) {
            printedToPdf.set(printed, pdfPage);
            pdfToPrinted.set(pdfPage, printed);
            if (pdfPage < minLabeledPdf) minLabeledPdf = pdfPage;
          }
        }
      }
      return {
        source: "labels",
        confident: true,
        offset: consistentRatio >= 0.8 ? bestOffset : null,
        printedToPdf,
        pdfToPrinted,
        resolve(printed) {
          const p = Number(printed);
          if (!Number.isInteger(p) || p < 1) return null;
          if (printedToPdf.has(p)) return printedToPdf.get(p);
          if (consistentRatio >= 0.8 && bestOffset !== null) {
            const target = p + bestOffset;
            if (target >= Math.max(1, minLabeledPdf - 1) && target <= total &&
                !String(pageLabels[target - 1] ?? "").trim()) {
              return target;
            }
          }
          return null;
        },
      };
    }
  }

  // Tier 2: running header/footer margin number calibration.
  if (Array.isArray(pageMarginLines) && pageMarginLines.length >= 3) {
    const offsetVoters = new Map();
    const standalone = /^\s*(\d{1,4})\s*$/;
    const leftHdr = /^\s*(\d{1,4})\s+\p{Lu}[\p{L}.\s,&'-]{2,50}\s*$/u;
    const rightHdr = /^\s*\p{Lu}[\p{L}.\s,&'-]{2,50}\s+(\d{1,4})\s*$/u;
    for (const entry of pageMarginLines) {
      const pdfPage = Number(entry?.page);
      if (!Number.isInteger(pdfPage) || pdfPage < 1 || pdfPage > total) continue;
      const lines = [...(entry.topLines || []), ...(entry.bottomLines || [])];
      for (const line of lines) {
        const m = line.match(standalone) || line.match(leftHdr) || line.match(rightHdr);
        if (!m) continue;
        const printed = Number(m[1]);
        if (printed < 1 || printed > total + 20) continue;
        if (total < 1700 && printed >= 1700) continue;
        const off = pdfPage - printed;
        if (off < -5) continue;
        if (!offsetVoters.has(off)) offsetVoters.set(off, new Set());
        offsetVoters.get(off).add(pdfPage);
      }
    }
    const ranked = [...offsetVoters.entries()]
      .map(([off, set]) => [off, set.size])
      .sort((a, b) => b[1] - a[1]);
    if (ranked.length) {
      const [bestOffset, bestCount] = ranked[0];
      const secondCount = ranked[1]?.[1] || 0;
      const minVotes = Math.min(5, Math.max(3, Math.floor(total * 0.15)));
      if (bestCount >= minVotes && bestCount >= secondCount * 2) {
        const printedToPdf = new Map();
        const pdfToPrinted = new Map();
        for (let printed = 1; printed <= total; printed++) {
          const pdfPage = printed + bestOffset;
          if (pdfPage >= 1 && pdfPage <= total) {
            printedToPdf.set(printed, pdfPage);
            pdfToPrinted.set(pdfPage, printed);
          }
        }
        return {
          source: "headers",
          confident: true,
          offset: bestOffset,
          printedToPdf,
          pdfToPrinted,
          resolve(printed) {
            const p = Number(printed);
            if (!Number.isInteger(p) || p < 1) return null;
            const target = p + bestOffset;
            return target >= 1 && target <= total ? target : null;
          },
        };
      }
    }
  }

  return empty();
}

const NON_INDEX_PREFIX = /^\s*(?:fig(?:ure)?s?|pl(?:ate)?s?|tab(?:le)?s?|subord|ord(?:er)?|fam(?:ily)?|subfam|tribe|class|section|vol(?:ume)?|part|key\s+to)\b/i;
const UNIT_BEFORE_NUM = /\b(?:mm|cm|dm|km|ft|in|kg|mg|ml|vol|no|nos|pl|pls|fig|figs|tab|pp|p)\s*\.?\s*$/i;
const INDEX_TITLE_RE = /\b(?:systematic\s+index|table\s+of\s+contents|contents|index|synopsis)\b|\bI\s+N\s+D\s+E\s+X\b/i;
const HIGHER_RANK_RE = /^\s*(?:subord|ord(?:er)?|fam(?:ily)?|subfam|tribe|class|section|division)\b/i;

function extractTrailingPageRefs(rawLine, lineStart) {
  const m = rawLine.match(/^((?:.*?[^\d.\n])??)(\d{1,4}(?:\s*,\s*\d{1,4})*)\s*(?:\.(?:\d{1,2}[)”"']?|[)”"']+)?|[,;:—–\-”"']*)\s*$/);
  if (!m) return null;
  const prefix = m[1], listStr = m[2];
  if (/\d\.\s*$/.test(prefix) || UNIT_BEFORE_NUM.test(prefix)) return null;
  const listOffset = prefix.length;
  const pageRefs = [];
  for (const dm of listStr.matchAll(/\d{1,4}/g)) {
    const printedPage = Number(dm[0]);
    if (!Number.isInteger(printedPage) || printedPage < 1) continue;
    const numStart = lineStart + listOffset + dm.index;
    pageRefs.push({ printedPage, numStart, numEnd: numStart + dm[0].length });
  }
  return pageRefs.length ? { prefix, pageRefs } : null;
}

function parseIndexTokenSpan(rawLine, numStart) {
  const beforeNum = rawLine.slice(0, numStart).replace(/[\s.·•…_–—-]+$/u, "");
  if (!beforeNum.trim()) return null;

  // Inverted alphabetical entry: "abbreviata (Polycentropsis)" -> underline full phrase, resolve against Genus
  const invMatch = beforeNum.match(/^\s*(?:["“”„‟'‘’.,;•·▪\-–—=»›\\/|]\s*)?([\p{Ll}][\p{L}\p{M}-]{2,})\s*\(\s*([\p{Lu}][\p{L}\p{M}-]{2,})\s*\)\s*[,;:.]*$/u);
  if (invMatch) {
    const epRaw = invMatch[1], genusRaw = invMatch[2];
    const epOffset = beforeNum.indexOf(epRaw);
    const closeParen = beforeNum.indexOf(")", epOffset + epRaw.length);
    return {
      itemNumber: 0,
      epStart: epOffset,
      epEnd: closeParen >= 0 ? closeParen + 1 : epOffset + epRaw.length,
      epText: epRaw,
      explicitGenus: genusRaw,
      isGenusHeading: false,
      isInvertedEntry: true,
      isDittoGenusLine: false,
    };
  }

  // Ditto-epithet alphabetical entry: "„ (Pelmatochromis)" -> underline "(Pelmatochromis)"
  const dittoEpMatch = beforeNum.match(/^\s*(?:["“”„‟'‘’»›.,;:*\-–—=•·]{1,3}\s*|(?:[A-Za-z0-9]{1,3}[.,:;'"”]?)\s+)?\(\s*([\p{Lu}][\p{L}\p{M}-]{2,})\s*\)\s*[,;:.]*$/u);
  if (dittoEpMatch) {
    const openParen = beforeNum.indexOf("("), pre = beforeNum.slice(0, openParen).trim();
    if (!/[\p{L}\p{M}]{4,}/u.test(pre)) {
      const closeParen = beforeNum.indexOf(")", openParen);
      return {
        itemNumber: 0,
        epStart: openParen,
        epEnd: closeParen >= 0 ? closeParen + 1 : openParen + dittoEpMatch[1].length + 2,
        epText: "",
        explicitGenus: dittoEpMatch[1],
        isGenusHeading: false,
        isInvertedEntry: false,
        isDittoGenusLine: true,
      };
    }
  }

  const numPrefix = beforeNum.match(/^\s*(\d{1,3})\s*[.,:;)-](?!\+)/);
  const itemNumber = numPrefix ? Number(numPrefix[1]) : 0;

  // Strip catalog numbering or OCR prefix noise ("1+. ", "Tt; ", "175 ", "O2. ", "30).; ", "toto. ").
  const prefixMatch = beforeNum.match(
    /^\s*(?:(?:\d{1,3}(?:\+|(?![\p{L}]))|[A-Za-z]\d{1,2}|\d{1,2}[A-Za-z+]|[IlL]{1,2}|[A-Za-z]{1,2}|[a-z]{3,4})[.,:;)+-]{0,3}\s+|\d{1,3}\s+(?=[\p{L}]))[‘'“"–—-]*/u
  ) || beforeNum.match(/^\s*(?:["“”„‟.,;•·▪\-–—=»›\\/|]|te|sf)\s+/u) || beforeNum.match(/^\s*[.,;•·▪\-–—=»›\\/|]+\s*/);
  const afterPrefixStart = prefixMatch ? prefixMatch[0].length : 0;
  let body = beforeNum.slice(afterPrefixStart);

  // Trim at dot leaders first, then at comma/semicolon separating taxon from author.
  const leaderAt = body.search(/[.·•…]{2,}|\s{2,}/);
  if (leaderAt > 0) body = body.slice(0, leaderAt);
  const sepAt = body.search(/[,;]/);
  const taxonChunk = (sepAt > 0 ? body.slice(0, sepAt) : body).trim();
  if (!taxonChunk) return null;

  const chunkOffsetInBody = body.indexOf(taxonChunk);
  const chunkStart = afterPrefixStart + Math.max(0, chunkOffsetInBody);
  const cleanWords = [...taxonChunk.matchAll(/[\p{L}\p{M}][\p{L}\p{M}-]{1,}/gu)];

  let epStart = chunkStart;
  let epEnd = chunkStart + taxonChunk.length;
  let epText = taxonChunk;
  let isGenusHeading = false;
  let explicitGenus = "";

  if (/\(\s*con(?:t|tinued)?\.?\s*\)/i.test(beforeNum)) {
    isGenusHeading = true;
    if (cleanWords.length) {
      epStart = chunkStart + cleanWords[0].index;
      epEnd = epStart + cleanWords[0][0].length;
      epText = cleanWords[0][0];
    }
  } else if (cleanWords.length === 1 && cleanWords[0][0].length >= 4) {
    epStart = chunkStart + cleanWords[0].index;
    epEnd = epStart + cleanWords[0][0].length;
    epText = cleanWords[0][0];
    if (/^\p{Lu}[\p{Ll}\p{M}-]{3,}$/u.test(epText)) {
      // Single capitalized word in an index row (e.g. "1. Tilapia, A. Smith" or "Anguilla, 3.")
      isGenusHeading = true;
    }
  } else if (cleanWords.length >= 2) {
    const first = cleanWords[0][0], second = cleanWords[1][0], last = cleanWords.at(-1)[0];
    const hasGarbagePrefix = cleanWords.slice(0, -1).some(w => w[0].length >= 14 || /[a-z][A-Z]/.test(w[0]));
    if (/^\p{Lu}[\p{Ll}\p{M}-]{2,}$/u.test(first) && /^\p{Ll}[\p{L}\p{M}-]{2,}$/u.test(second) && !hasGarbagePrefix) {
      // Binomial in index ("Haplochilus playfairii" or "Anguilla bengalensis, 7.")
      epStart = chunkStart + cleanWords[0].index;
      epEnd = chunkStart + cleanWords[1].index + second.length;
      epText = taxonChunk.slice(cleanWords[0].index, cleanWords[1].index + second.length);
      explicitGenus = first;
    } else if (hasGarbagePrefix && /^\p{Ll}[\p{L}\p{M}-]{3,}$/u.test(last)) {
      // Clean epithet after long/garbled OCR prefix ("TeWOWDK... . melanospilus")
      const lw = cleanWords.at(-1);
      epStart = chunkStart + lw.index;
      epEnd = epStart + lw[0].length;
      epText = lw[0];
    } else if (sepAt < 0 && first.length >= 4 && /^\p{Lu}/u.test(second)) {
      // Uncomma'd OCR line where second word begins author/noise ("1DOruss Or GV forte ane")
      epStart = chunkStart + cleanWords[0].index;
      epEnd = epStart + first.length;
      epText = first;
    } else {
      // Space-split OCR epithet like "play tari" -> span whole taxonChunk
      const joinedAlpha = cleanAlpha(taxonChunk);
      if (joinedAlpha.length >= 4) {
        epText = taxonChunk;
      }
    }
  } else {
    // Glued OCR token like "l6itkribensis"
    const m = taxonChunk.match(/[A-Za-z]{4,}$/);
    if (m) {
      epStart = chunkStart + m.index;
      epEnd = epStart + m[0].length;
      epText = m[0];
    }
  }

  return { itemNumber, epStart, epEnd, epText, explicitGenus, isGenusHeading, isInvertedEntry: false, isDittoGenusLine: false };
}

export function extractIndexCandidates(extracted, pageNumber) {
  const blocks = extracted?.blocks?.length
    ? extracted.blocks
    : [{ text: String(extracted?.text || ""), offset: 0, kind: "single" }];
  const explicitIndex = INDEX_TITLE_RE.test(
    String(extracted?.text || "").split(/\r?\n/).slice(0, 6).join(" ")
  );

  const rawCandidates = [];
  for (let blockIndex = 0; blockIndex < blocks.length; blockIndex++) {
    const block = blocks[blockIndex];
    const blockText = String(block.text || "");
    const blockOffset = Number(block.offset) || 0;
    const lines = blockText.split("\n");
    let pos = blockOffset;
    for (const rawLine of lines) {
      const lineStart = pos;
      const lineEnd = lineStart + rawLine.length;
      pos = lineEnd + 1;

      const trimmed = rawLine.trim();
      if (!trimmed) continue;

      // Wrapped numeric-only continuation lines right under an index entry ("169, 173, 190, 197, 206.")
      if (/^\d{1,4}(?:\s*,\s*\d{1,4})+\s*[.,;]*$/.test(trimmed)) {
        const prev = rawCandidates.at(-1);
        if (prev && prev.blockIndex === blockIndex) {
          const contRefs = extractTrailingPageRefs(rawLine, lineStart);
          if (contRefs) {
            rawCandidates.push({
              page: pageNumber,
              printedPage: contRefs.pageRefs[0].printedPage,
              numStart: contRefs.pageRefs[0].numStart,
              numEnd: contRefs.pageRefs[0].numEnd,
              pageRefs: contRefs.pageRefs,
              lineStart,
              lineEnd,
              lineText: rawLine,
              blockIndex,
              hasLeader: false,
              isAlphaEntry: false,
              isInvertedEntry: false,
              isDittoGenusLine: false,
              isLinkOnly: true,
              itemNumber: 0,
              epStart: lineStart,
              epEnd: lineStart,
              epText: "",
              explicitGenus: "",
              isGenusHeading: false,
            });
          }
        }
        continue;
      }

      if (trimmed.length < 6 || trimmed.length > 130) continue;
      if (NON_INDEX_PREFIX.test(trimmed) || HIGHER_RANK_RE.test(trimmed)) continue;

      const refsInfo = extractTrailingPageRefs(rawLine, lineStart);
      if (!refsInfo) continue;
      const { prefix, pageRefs } = refsInfo;
      const firstRef = pageRefs[0];

      const hasLeader = /[.·•…]{2,}|(?:\.\s*){3,}/.test(prefix);
      const hasNumberedPrefix = /^\s*(?:\d{1,3}|[A-Za-z0-9+]{1,3})[.,:;)-]\s+/.test(trimmed);
      const isAlphaEntry = /^\s*(?:(?:["“”„‟'‘’»›.,;:*\-–—=•·]{1,3}\s*|(?:[A-Za-z0-9]{1,3}[.,:;'"”]?)\s+)?(?:\([\p{Lu}][\p{L}\p{M}-]{2,}\)|[\p{L}\p{M}][\p{L}\p{M}-]{2,}(?:\s+\([\p{Lu}][\p{L}\p{M}-]{2,}\)|\s+[\p{Ll}][\p{L}\p{M}-]{2,})?))\s*,\s*$/u.test(prefix);
      const hasClearSep = /[.·•…,;:]\s*$|(?:\s{2,}|\.{2,}|·{2,})\s*$|[,;].+\s+$|\s+$/.test(prefix);
      if (!hasLeader && !hasNumberedPrefix && !isAlphaEntry && !(explicitIndex && hasClearSep)) continue;

      const lowerWordCount = (prefix.match(/\b[\p{Ll}]{3,}\b/gu) || []).length;
      if (!hasLeader && lowerWordCount >= 8) continue;

      const parsed = parseIndexTokenSpan(rawLine, prefix.length);
      if (!parsed) continue;

      rawCandidates.push({
        page: pageNumber,
        printedPage: firstRef.printedPage,
        numStart: firstRef.numStart,
        numEnd: firstRef.numEnd,
        pageRefs,
        lineStart,
        lineEnd,
        lineText: rawLine,
        blockIndex,
        hasLeader,
        isAlphaEntry,
        isInvertedEntry: parsed.isInvertedEntry,
        isDittoGenusLine: parsed.isDittoGenusLine,
        isLinkOnly: false,
        itemNumber: parsed.itemNumber,
        epStart: lineStart + parsed.epStart,
        epEnd: lineStart + parsed.epEnd,
        epText: parsed.epText,
        explicitGenus: parsed.explicitGenus || "",
        isGenusHeading: parsed.isGenusHeading,
      });
    }
  }

  const entryCandidates = rawCandidates.filter(c => !c.isLinkOnly);
  if (entryCandidates.length < (explicitIndex ? 3 : 5)) {
    return { isIndexPage: false, explicitIndex, candidates: [] };
  }

  const leaderCount = entryCandidates.filter(c => c.hasLeader).length;
  const alphaCount = entryCandidates.filter(c => c.isAlphaEntry).length;
  const invertedCount = entryCandidates.filter(c => c.isInvertedEntry).length;
  let monotonicPairs = 0, blockTransitions = 0;
  for (let i = 1; i < entryCandidates.length; i++) {
    if (entryCandidates[i].blockIndex === entryCandidates[i - 1].blockIndex) {
      blockTransitions++;
      if (entryCandidates[i].printedPage >= entryCandidates[i - 1].printedPage) monotonicPairs++;
    }
  }
  const distinctPages = new Set(entryCandidates.map(c => c.printedPage)).size;
  const isBackIndex = invertedCount >= 3 || (alphaCount >= 10 && leaderCount / entryCandidates.length < 0.2);
  const isIndexPage =
    explicitIndex ||
    leaderCount / entryCandidates.length >= 0.5 ||
    (monotonicPairs / Math.max(1, blockTransitions) >= 0.6 && distinctPages >= 3) ||
    (alphaCount >= 10 && distinctPages >= 4 && (invertedCount >= 3 || alphaCount / entryCandidates.length >= 0.7));

  if (!isIndexPage) {
    return { isIndexPage: false, explicitIndex, candidates: [] };
  }

  // Drop obvious truncated OCR numbers inside an ascending systematic index block
  // (e.g. "24" between "323" and "325"). Alphabetical back indexes naturally jump across pages.
  const filtered = isBackIndex ? rawCandidates : rawCandidates.filter((cur, i) => {
    const prev = rawCandidates[i - 1];
    const next = rawCandidates[i + 1];
    if (!cur.isLinkOnly && prev && next && prev.blockIndex === cur.blockIndex && next.blockIndex === cur.blockIndex) {
      if (prev.printedPage >= 100 && next.printedPage >= 100 &&
          Math.abs(next.printedPage - prev.printedPage) <= 30 &&
          cur.printedPage < prev.printedPage - 30 &&
          prev.printedPage > cur.printedPage * 3) {
        return false;
      }
    }
    return true;
  });

  return { isIndexPage: true, explicitIndex, isBackIndex, candidates: filtered };
}

export function resolveIndexLinks(candidates, pageMap, pageNumber, totalPages) {
  if (!pageMap?.confident || !Array.isArray(candidates) || !candidates.length) return [];
  const total = Math.max(0, Number(totalPages) || 0);
  const links = [];
  for (const cand of candidates) {
    const refs = Array.isArray(cand.pageRefs) && cand.pageRefs.length
      ? cand.pageRefs
      : [{ printedPage: cand.printedPage, numStart: cand.numStart, numEnd: cand.numEnd, rects: cand.rects }];
    for (const ref of refs) {
      if (total && ref.printedPage > total) continue;
      const targetPage = pageMap.resolve(ref.printedPage);
      if (!Number.isInteger(targetPage) || targetPage < 1 || (total && targetPage > total)) continue;
      if (targetPage === pageNumber) continue;
      links.push({
        page: pageNumber,
        printedPage: ref.printedPage,
        targetPage,
        numStart: ref.numStart,
        numEnd: ref.numEnd,
        lineStart: cand.lineStart,
        lineEnd: cand.lineEnd,
        rects: ref.rects || (cand.pageRefs ? [] : cand.rects) || [],
      });
    }
  }
  return links;
}

const HEADING_IGNORE = /^(?:systematic\s+index|fig(?:ure)?s?|pl(?:ate)?s?|tab(?:le)?s?|skel|young|half-grown|type|types|subord|ord|fam|vol)\b/i;

export function extractBodyHeadings(extracted, pageNumber, pageMatches, records) {
  const text = String(extracted?.text || "");
  if (!text.trim()) return [];
  const lines = text.split("\n");
  const out = [];
  let pos = 0;

  // Match species headings in historical catalogues: "11. HAPLOCHILUS PLAYFAIRII."
  // or numbered bold headings with mixed OCR case ("19. HAPLOCHILUS PETERSITI.").
  const headingRe = /^\s*(?:(\d{1,3})\s*[.,:;)-]\s*|[.,:;•·\-–—]\s+)?([A-Z][A-Za-z-]{3,})\s+([A-Z][A-Za-z-]{2,})(?:\s*[,.;:]|\s*$)/;
  for (const rawLine of lines) {
    const lineStart = pos;
    const lineEnd = lineStart + rawLine.length;
    pos = lineEnd + 1;

    const trimmed = rawLine.trim();
    if (trimmed.length < 10 || trimmed.length > 90) continue;
    if (HEADING_IGNORE.test(trimmed)) continue;

    const m = rawLine.match(headingRe);
    if (!m) continue;
    const itemNumber = m[1] ? Number(m[1]) : 0;
    const genusRaw = m[2], epithetRaw = m[3];
    if (HEADING_IGNORE.test(genusRaw) || HEADING_IGNORE.test(epithetRaw)) continue;
    // Avoid ordinary capitalized two-word phrases unless numbered or ALL CAPS.
    const isAllCaps = genusRaw === genusRaw.toUpperCase() && epithetRaw === epithetRaw.toUpperCase();
    if (!isAllCaps && !itemNumber) continue;
    // Reject boilerplate running headers like "SYSTEMATIC INDEX." or "WEST AFRICA."
    if (/^(?:WEST|EAST|NORTH|SOUTH|CENTRAL|TROPICAL|AFRICA|AMERICA|ASIA|EUROPE|CATALOGUE|FRESHWATER|FRESH|WATER|FISHES|INDEX|PLATE|FIGURE)$/i.test(genusRaw)) continue;

    const start = lineStart + rawLine.indexOf(genusRaw);
    const end = lineStart + rawLine.indexOf(epithetRaw, rawLine.indexOf(genusRaw) + genusRaw.length) + epithetRaw.length;

    const overlapping = (pageMatches || [])
      .map(pm => pm.hit || pm)
      .filter(h => h.start < lineEnd && h.end > lineStart && h.ids?.some(id => records?.[id]?.rank === "species"));
    const hitIds = [...new Set(overlapping.flatMap(h => h.ids).filter(id => records?.[id]?.rank === "species"))];
    const resolved = overlapping.some(h => !h.uncertain);

    out.push({
      page: pageNumber,
      itemNumber,
      genusText: folded(genusRaw),
      epithetText: folded(epithetRaw),
      rawLine: trimmed,
      queryText: (itemNumber ? itemNumber + ". " : "") + genusRaw + " " + epithetRaw,
      start,
      end,
      hitIds,
      resolved,
    });
  }
  return out;
}

function genusMatches(a, b) {
  const ga = cleanAlpha(a), gb = cleanAlpha(b);
  if (!ga || !gb) return false;
  return ga === gb || diceSimilarity(ga, gb) >= 0.78;
}

function buildGenusStateForIndexCandidates(indexPage, records) {
  const candidates = indexPage.candidates || [];
  const matches = (indexPage.matches || []).map(m => m.hit || m).sort((a, b) => a.start - b.start);
  const blocks = indexPage.blocks || [];
  const enriched = [];

  // Map blockIndex -> ordered higher-rank reset positions
  const resetByBlock = new Map();
  for (let bi = 0; bi < blocks.length; bi++) {
    const b = blocks[bi];
    const resets = [];
    let p = Number(b.offset) || 0;
    for (const line of String(b.text || "").split("\n")) {
      if (HIGHER_RANK_RE.test(line)) resets.push(p);
      p += line.length + 1;
    }
    resetByBlock.set(bi, resets);
  }

  let currentBlock = -1;
  let activeGenus = "";
  let activeEpithet = "";
  let prevOffset = 0;

  for (const cand of candidates) {
    if (cand.blockIndex !== currentBlock) {
      currentBlock = cand.blockIndex;
      activeGenus = "";
      activeEpithet = "";
      prevOffset = 0;
    }
    if (cand.isLinkOnly) {
      prevOffset = cand.lineEnd;
      continue;
    }
    const resets = resetByBlock.get(currentBlock) || [];
    if (resets.some(rp => rp >= prevOffset && rp <= cand.lineStart)) {
      activeGenus = "";
      activeEpithet = "";
    }
    const lineHits = matches.filter(h => h.start >= cand.lineStart && h.end <= cand.lineEnd);
    const genusHit = lineHits.find(h => h.ids?.some(id => records?.[id]?.rank === "genus"));
    const speciesHit = lineHits.find(h => h.ids?.some(id => records?.[id]?.rank === "species"));

    if (cand.isInvertedEntry) {
      activeEpithet = cand.epText || "";
      activeGenus = "";
    } else if (!cand.isDittoGenusLine) {
      activeEpithet = "";
    }

    let lineActiveGenus = cand.explicitGenus || activeGenus;
    if (speciesHit?.context_genus) activeGenus = lineActiveGenus = speciesHit.context_genus;
    else if (speciesHit?.inferred_name && speciesHit.inferred_name.includes(" ")) {
      activeGenus = lineActiveGenus = speciesHit.inferred_name.split(" ")[0];
    } else if (genusHit && !cand.isInvertedEntry && !cand.isDittoGenusLine) {
      const nameHit = genusHit.inferred_name || genusHit.written;
      if (nameHit && /^[A-Za-z-]+$/.test(nameHit.trim())) activeGenus = lineActiveGenus = folded(nameHit.trim());
      else if (records?.[genusHit.ids[0]]?.name) activeGenus = lineActiveGenus = records[genusHit.ids[0]].name;
    }
    if (cand.isInvertedEntry || cand.isDittoGenusLine) activeGenus = "";

    const lineSpeciesIds = lineHits
      .filter(h => h.ids?.some(id => records?.[id]?.rank === "species"))
      .flatMap(h => h.ids.filter(id => records?.[id]?.rank === "species"));

    const allPrintedPages = Array.isArray(cand.pageRefs) && cand.pageRefs.length
      ? cand.pageRefs.map(r => r.printedPage)
      : [cand.printedPage];

    enriched.push({
      ...cand,
      epText: cand.epText || (cand.isDittoGenusLine ? activeEpithet : ""),
      activeGenus: lineActiveGenus,
      allPrintedPages,
      matchedSpeciesIds: [...new Set(lineSpeciesIds)],
      hasSpeciesMatch: lineSpeciesIds.length > 0,
    });
    prevOffset = cand.lineEnd;
  }
  return enriched;
}

export async function crossReferenceIndexAndBody({
  indexPages = [],
  bodyPages = [],
  pageMap,
  records = {},
  resolveOcrHeadings = null,
}) {
  const indexHitsByPage = new Map();
  const bodyHitsByPage = new Map();
  const extraRecords = {};
  if (!pageMap?.confident || !indexPages.length || !bodyPages.length) {
    return { indexHitsByPage, bodyHitsByPage, extraRecords };
  }

  const allRecords = { ...records };
  const bodyByPageNum = new Map(bodyPages.map(bp => [bp.page, bp]));
  const enrichedIndexPages = indexPages.map(ip => ({
    ...ip,
    candidates: buildGenusStateForIndexCandidates(ip, allRecords),
  }));

  // Step A: Collect unresolved body headings referenced by unmatched index lines
  // and resolve them in a single OCR-assisted batch call.
  const referencedTargets = new Set();
  for (const ip of enrichedIndexPages) {
    for (const cand of ip.candidates) {
      if (cand.hasSpeciesMatch || cand.isGenusHeading || cand.isLinkOnly) continue;
      for (const pp of cand.allPrintedPages || [cand.printedPage]) {
        const target = pageMap.resolve(pp);
        if (target) referencedTargets.add(target);
      }
    }
  }

  const headingsToResolve = [];
  for (const target of referencedTargets) {
    const bp = bodyByPageNum.get(target);
    if (!bp?.headings?.length) continue;
    for (const h of bp.headings) {
      if (!h.hitIds.length) headingsToResolve.push(h);
    }
  }

  if (headingsToResolve.length && typeof resolveOcrHeadings === "function") {
    const uniqueQueries = [...new Set(headingsToResolve.map(h => h.queryText))];
    try {
      const ocrRes = await resolveOcrHeadings(uniqueQueries);
      if (ocrRes?.records) Object.assign(extraRecords, ocrRes.records), Object.assign(allRecords, ocrRes.records);
      const queryToIds = new Map();
      (ocrRes?.results || []).forEach((hits, i) => {
        const spIds = [...new Set((hits || []).flatMap(h => h.ids || []).filter(id => allRecords[id]?.rank === "species"))];
        if (spIds.length) queryToIds.set(uniqueQueries[i], spIds);
      });
      for (const h of headingsToResolve) {
        const ids = queryToIds.get(h.queryText);
        if (ids?.length) h.hitIds = ids;
      }
    } catch {
      // Cross-referencing degrades gracefully to already-matched headings if OCR helper fails.
    }
  }

  // Step B: Direction A (Index -> Body) to rescue garbled index lines.
  const alreadyMatchedByTarget = new Map();
  for (const ip of enrichedIndexPages) {
    for (const cand of ip.candidates) {
      if (!cand.hasSpeciesMatch) continue;
      const target = pageMap.resolve(cand.printedPage);
      if (!target) continue;
      if (!alreadyMatchedByTarget.has(target)) alreadyMatchedByTarget.set(target, new Set());
      for (const id of cand.matchedSpeciesIds) alreadyMatchedByTarget.get(target).add(id);
    }
  }

  for (const ip of enrichedIndexPages) {
    const pageHits = [];
    for (const cand of ip.candidates) {
      if (cand.hasSpeciesMatch || cand.isGenusHeading || cand.isLinkOnly) continue;
      if (!cand.epText || cleanAlpha(cand.epText).length < 3) continue;
      let chosen = null, chosenTarget = 0, chosenPrintedPage = cand.printedPage;
      for (const pp of cand.allPrintedPages || [cand.printedPage]) {
        const target = pageMap.resolve(pp);
        if (!target || target === ip.page) continue;
        const bp = bodyByPageNum.get(target);
        if (!bp) continue;

        const taken = alreadyMatchedByTarget.get(target) || new Set();
        const headingCandidates = (bp.headings || [])
          .map(h => ({
            itemNumber: h.itemNumber,
            genusText: h.genusText,
            epithetText: h.epithetText,
            ids: (h.hitIds || []).filter(id => !taken.has(id) && allRecords[id]?.rank === "species"),
            fromHeading: true,
          }))
          .filter(c => c.ids.length);

        const fallbackCandidates = headingCandidates.length
          ? headingCandidates
          : (bp.speciesHits || [])
              .map(sh => ({
                itemNumber: 0,
                genusText: (sh.writtenGenus || "").trim(),
                epithetText: (sh.writtenEpithet || "").trim(),
                ids: (sh.ids || []).filter(id => !taken.has(id) && allRecords[id]?.rank === "species"),
                fromHeading: false,
              }))
              .filter(c => c.ids.length && cand.activeGenus && genusMatches(c.genusText, cand.activeGenus));

        if (!fallbackCandidates.length) continue;

        const compatible = fallbackCandidates.filter(c =>
          !(cand.itemNumber > 0 && c.itemNumber > 0 && cand.itemNumber !== c.itemNumber)
        );
        if (!compatible.length) continue;

        const epSim = c => Math.max(
          diceSimilarity(cand.epText, c.epithetText),
          ...c.ids.map(id => diceSimilarity(cand.epText, (allRecords[id]?.name || "").split(" ")[1] || ""))
        );

        let candidateChosen = null;
        if (cand.itemNumber > 0) {
          const numMatches = compatible.filter(c =>
            c.itemNumber === cand.itemNumber &&
            ((cand.activeGenus && genusMatches(c.genusText, cand.activeGenus)) || epSim(c) >= 0.25)
          );
          if (numMatches.length === 1) candidateChosen = numMatches[0];
        }
        if (!candidateChosen) {
          const genusFiltered = cand.activeGenus
            ? compatible.filter(c => genusMatches(c.genusText, cand.activeGenus))
            : compatible.filter(c => epSim(c) >= 0.35);
          if (genusFiltered.length === 1 && genusFiltered[0].fromHeading) {
            candidateChosen = genusFiltered[0];
          } else if (genusFiltered.length > 1) {
            const scored = genusFiltered
              .map(c => ({ c, sim: epSim(c) }))
              .sort((a, b) => b.sim - a.sim);
            if (scored[0].sim >= 0.38 && scored[0].sim - scored[1].sim >= 0.12) {
              candidateChosen = scored[0].c;
            }
          } else if (!genusFiltered.length && (cand.isInvertedEntry || cand.explicitGenus)) {
            // Back-index cross-genus historical combination ("Chromis andersonii, 171." -> p. 171 Tilapia andersonii).
            const crossScored = compatible
              .filter(c => c.fromHeading)
              .map(c => ({ c, sim: epSim(c) }))
              .sort((a, b) => b.sim - a.sim);
            if (crossScored.length === 1 && crossScored[0].sim >= 0.45) {
              candidateChosen = crossScored[0].c;
            } else if (crossScored.length > 1 && crossScored[0].sim >= 0.45 && crossScored[0].sim - crossScored[1].sim >= 0.15) {
              candidateChosen = crossScored[0].c;
            }
          }
        }
        if (candidateChosen && candidateChosen.ids.length) {
          chosen = candidateChosen;
          chosenTarget = target;
          chosenPrintedPage = pp;
          break;
        }
      }

      if (!chosen || !chosen.ids.length) continue;
      if (!alreadyMatchedByTarget.has(chosenTarget)) alreadyMatchedByTarget.set(chosenTarget, new Set());
      for (const id of chosen.ids) alreadyMatchedByTarget.get(chosenTarget).add(id);

      const recName = allRecords[chosen.ids[0]]?.name || "";
      pageHits.push({
        start: cand.epStart,
        end: cand.epEnd,
        written: cand.lineText ? cand.lineText.slice(cand.epStart - cand.lineStart, cand.epEnd - cand.lineStart) || cand.epText : cand.epText,
        ids: chosen.ids,
        form: "context",
        match_method: "index-crossref",
        inferred_name: (cand.activeGenus ? cand.activeGenus + " " + cleanAlpha(cand.epText) : recName),
        ...(cand.activeGenus ? { context_genus: cand.activeGenus } : {}),
        uncertain: true,
        review_reason: `Cross-referenced from p. ${chosenPrintedPage} (PDF p. ${chosenTarget})`,
        crossref_page: chosenTarget,
        crossref_printed_page: chosenPrintedPage,
        page: ip.page,
        key: `${ip.page}-${cand.epStart}-xref`,
        rects: cand.epRects || null,
      });
    }
    if (pageHits.length) indexHitsByPage.set(ip.page, pageHits);
  }

  // Step C: Direction B (Body -> Index) to rescue garbled body headings using index entries.
  const indexByTarget = new Map();
  for (const ip of enrichedIndexPages) {
    for (const cand of ip.candidates) {
      if (!cand.hasSpeciesMatch || cand.isGenusHeading) continue;
      const target = pageMap.resolve(cand.printedPage);
      if (!target) continue;
      if (!indexByTarget.has(target)) indexByTarget.set(target, []);
      indexByTarget.get(target).push({
        indexPage: ip.page,
        printedPage: cand.printedPage,
        itemNumber: cand.itemNumber,
        genus: cand.activeGenus,
        epText: cand.epText,
        ids: cand.matchedSpeciesIds,
      });
    }
  }

  for (const bp of bodyPages) {
    const idxEntries = indexByTarget.get(bp.page);
    if (!idxEntries?.length || !bp.headings?.length) continue;
    const matchedOnBody = new Set((bp.speciesHits || []).flatMap(sh => sh.ids || []));
    const pageHits = [];
    for (const h of bp.headings) {
      if (h.hitIds.length) continue;
      const avail = idxEntries.filter(ie =>
        ie.ids.some(id => !matchedOnBody.has(id)) &&
        !(h.itemNumber > 0 && ie.itemNumber > 0 && h.itemNumber !== ie.itemNumber)
      );
      if (!avail.length) continue;
      let chosen = null;
      if (h.itemNumber > 0) {
        const byNum = avail.filter(ie =>
          ie.itemNumber === h.itemNumber &&
          ((ie.genus && genusMatches(h.genusText, ie.genus)) || diceSimilarity(h.epithetText, ie.epText) >= 0.25)
        );
        if (byNum.length === 1) chosen = byNum[0];
      }
      if (!chosen) {
        const byGenus = avail.filter(ie =>
          ie.genus && genusMatches(h.genusText, ie.genus) &&
          diceSimilarity(h.epithetText, ie.epText) >= 0.25
        );
        if (byGenus.length === 1) chosen = byGenus[0];
      }
      if (!chosen) continue;
      for (const id of chosen.ids) matchedOnBody.add(id);
      pageHits.push({
        start: h.start,
        end: h.end,
        written: h.genusText + " " + h.epithetText,
        ids: chosen.ids,
        form: "context",
        match_method: "index-crossref",
        inferred_name: allRecords[chosen.ids[0]]?.name || "",
        uncertain: true,
        review_reason: `Cross-referenced from index (PDF p. ${chosen.indexPage})`,
        crossref_page: chosen.indexPage,
        crossref_printed_page: chosen.printedPage,
        page: bp.page,
        key: `${bp.page}-${h.start}-xref`,
        rects: h.rects || null,
      });
    }
    if (pageHits.length) bodyHitsByPage.set(bp.page, pageHits);
  }

  return { indexHitsByPage, bodyHitsByPage, extraRecords };
}
