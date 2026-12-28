#!/usr/bin/env python3
"""Build compact data/water-ranges.json from Wikipedia aquarium fish lists
(CC BY-SA 4.0) plus curated Wikipedia species-article temperature/pH ranges.

Resolves taxa strictly against data/fish.json without modifying data/fish.json.
"""
import argparse
import hashlib
import json
import re
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

from build_aquarium_aliases import (
    ROOT,
    WIKI_PAGES,
    WikiTableParser,
    extract_sci_candidates,
    fetch_wikipedia_html,
    find_columns,
    norm,
)

# Curated ranges documented in English Wikipedia species articles (CC BY-SA 4.0)
# for widely kept aquarium & killifish species whose overview table cells are blank.
# Format: (scientific_name, t_min_c, t_max_c, ph_min, ph_max)
CURATED_WATER_RANGES = [
    ("Aphyosemion australe", 21, 24, 6.0, 7.0),
    ("Fundulopanchax gardneri", 22, 25, 6.0, 7.2),
    ("Epiplatys annulatus", 22, 26, 6.0, 7.0),
    ("Nothobranchius rachovii", 20, 24, 6.5, 7.5),
    ("Austrolebias nigripinnis", 15, 22, 6.5, 7.5),
    ("Apricaphanius iberus", 10, 28, 7.2, 8.4),
    ("Betta splendens", 24, 28, 6.5, 7.5),
    ("Poecilia reticulata", 22, 28, 6.8, 7.8),
    ("Poecilia wingei", 22, 28, 7.0, 8.0),
    ("Poecilia sphenops", 22, 28, 7.0, 8.2),
    ("Xiphophorus hellerii", 22, 28, 7.0, 8.0),
    ("Xiphophorus maculatus", 20, 26, 7.0, 8.0),
    ("Paracheirodon innesi", 20, 26, 6.0, 7.0),
    ("Paracheirodon axelrodi", 23, 27, 5.0, 7.0),
    ("Carassius auratus", 10, 24, 7.0, 7.5),
    ("Danio rerio", 18, 24, 6.5, 7.5),
    ("Mikrogeophagus ramirezi", 25, 30, 5.5, 7.0),
    ("Pterophyllum scalare", 24, 30, 6.0, 7.5),
    ("Symphysodon aequifasciatus", 26, 30, 5.5, 7.0),
    ("Pelvicachromis pulcher", 24, 27, 6.0, 7.5),
    ("Astronotus ocellatus", 22, 28, 6.0, 7.5),
    ("Trigonostigma heteromorpha", 22, 28, 6.0, 7.5),
    ("Epalzeorhynchos bicolor", 22, 26, 6.5, 7.5),
    ("Ancistrus cirrhosus", 22, 26, 6.5, 7.5),
    ("Corydoras panda", 20, 25, 6.0, 7.5),
    ("Corydoras paleatus", 18, 24, 6.0, 7.5),
    ("Chromobotia macracanthus", 25, 30, 6.0, 7.5),
    ("Puntigrus tetrazona", 20, 26, 6.0, 7.5),
    ("Trichogaster lalius", 22, 28, 6.0, 7.5),
]


def round_num(val):
    r = round(float(val), 1)
    return int(r) if r.is_integer() else r


def parse_temp_c(text):
    clean = " ".join(str(text or "").split())
    if not clean:
        return None
    m = re.search(
        r"(\d+(?:\.\d+)?)\s*(?:[–—\-−]|to)\s*(\d+(?:\.\d+)?)\s*°?\s*C\b",
        clean,
        re.I,
    )
    if m:
        lo, hi = float(m.group(1)), float(m.group(2))
        if 2.0 <= lo <= hi <= 40.0:
            return round_num(lo), round_num(hi)
    f = re.search(
        r"(\d+(?:\.\d+)?)\s*(?:[–—\-−]|to)\s*(\d+(?:\.\d+)?)\s*°?\s*F\b",
        clean,
        re.I,
    )
    if f:
        lo = round(((float(f.group(1)) - 32.0) * 5.0 / 9.0) * 2) / 2
        hi = round(((float(f.group(2)) - 32.0) * 5.0 / 9.0) * 2) / 2
        if 2.0 <= lo <= hi <= 40.0:
            return round_num(lo), round_num(hi)
    return None


def parse_ph(text):
    clean = " ".join(str(text or "").split())
    if not clean:
        return None
    m = re.search(
        r"(\d+(?:\.\d+)?)\s*(?:[–—\-−]|to)\s*(\d+(?:\.\d+)?)",
        clean,
        re.I,
    )
    if not m:
        return None
    lo, hi = float(m.group(1)), float(m.group(2))
    if 3.0 <= lo <= hi <= 10.0:
        return round_num(lo), round_num(hi)
    return None


def build_water_ranges(html_list, out_path):
    fish = json.loads((ROOT / "data/fish.json").read_text(encoding="utf-8"))
    taxa = fish["taxa"]

    by_name = defaultdict(list)
    by_alias = defaultdict(list)
    for i, row in enumerate(taxa):
        if row.get("flags", 0) & 1 or row.get("rank") != "species":
            continue
        n = norm(row.get("accepted_name"))
        if n:
            by_name[n].append(i)
    for alias, tid, *_ in fish.get("aliases", []):
        if tid < len(taxa) and taxa[tid].get("rank") == "species" and not (taxa[tid].get("flags", 0) & 1):
            by_alias[norm(alias)].append(tid)

    def resolve_species(sci_name):
        key = norm(sci_name)
        hits = by_name.get(key) or by_alias.get(key) or []
        return hits[0] if hits else None

    ranges = {}  # tid -> [t_min, t_max, ph_min, ph_max]

    def merge_entry(tid, t_pair, ph_pair, overwrite=False):
        cur = ranges.get(tid, [None, None, None, None])
        if t_pair and (overwrite or cur[0] is None):
            cur[0], cur[1] = t_pair
        if ph_pair and (overwrite or cur[2] is None):
            cur[2], cur[3] = ph_pair
        if any(v is not None for v in cur):
            ranges[tid] = cur

    for html in html_list:
        parser = WikiTableParser()
        parser.feed(html)
        for table in parser.tables:
            if len(table) < 2:
                continue
            headers = [" ".join(c[1].split()).casefold() for c in table[0]]
            _, sci_idx = find_columns(table[0])
            t_idx = next((i for i, h in enumerate(headers) if "temp" in h), None)
            p_idx = next((i for i, h in enumerate(headers) if h == "ph" or "ph " in h or " ph" in h or "ph range" in h), None)
            if sci_idx is None or (t_idx is None and p_idx is None):
                continue
            need_col = max(x for x in (sci_idx, t_idx, p_idx) if x is not None)
            for row in table[1:]:
                if len(row) <= need_col or row[sci_idx][0] != "td":
                    continue
                t_pair = parse_temp_c(row[t_idx][1]) if t_idx is not None else None
                ph_pair = parse_ph(row[p_idx][1]) if p_idx is not None else None
                if not t_pair and not ph_pair:
                    continue
                scis = extract_sci_candidates(row[sci_idx][2], row[sci_idx][1])
                for sci_name, expected_rank in scis:
                    if expected_rank != "species":
                        continue
                    tid = resolve_species(sci_name)
                    if tid is not None:
                        merge_entry(tid, t_pair, ph_pair, overwrite=False)

    missing = []
    for sci_name, t_min, t_max, ph_min, ph_max in CURATED_WATER_RANGES:
        tid = resolve_species(sci_name)
        if tid is None:
            missing.append(sci_name)
            continue
        merge_entry(tid, (t_min, t_max), (ph_min, ph_max), overwrite=True)

    if missing:
        raise RuntimeError(f"Curated water-range species failed to resolve: {missing}")

    ordered = {str(tid): ranges[tid] for tid in sorted(ranges)}
    payload = {
        "schema": 1,
        "source": "Wikipedia: List of freshwater & marine aquarium fish species + curated Wikipedia species articles",
        "wikipedia_urls": [url for _, url in WIKI_PAGES],
        "retrieved_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "license": "CC-BY-SA-4.0",
        "ranges": ordered,
    }
    encoded = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    Path(out_path).write_bytes(encoded)
    return {
        "path": str(Path(out_path).relative_to(ROOT)),
        "sha256": hashlib.sha256(encoded).hexdigest(),
        "byte_count": len(encoded),
        "species_count": len(ordered),
        "retrieved_at": payload["retrieved_at"],
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default=str(ROOT / "data/water-ranges.json"))
    args = parser.parse_args()
    html_list = [fetch_wikipedia_html(title) for title, _ in WIKI_PAGES]
    stats = build_water_ranges(html_list, args.out)
    print(json.dumps(stats, indent=2))


if __name__ == "__main__":
    main()
