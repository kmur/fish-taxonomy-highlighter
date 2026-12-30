#!/usr/bin/env python3
"""Build compact data/water-ranges.json (schema v2) from:
1. Wikipedia aquarium fish lists (CC BY-SA 4.0) + curated Wikipedia species-article ranges.
2. ORNL / DOE Thermal Tolerance Metrics for Freshwater Fish, CONUS, v1
   (DOI: 10.21951/GMLC_Thermal_Metric/1897392, Welch & Jager).

Resolves taxa strictly against data/fish.json without modifying data/fish.json.
"""
import argparse
import hashlib
import io
import json
import re
import statistics
import urllib.request
import xml.etree.ElementTree as ET
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from zipfile import ZipFile

from build_aquarium_aliases import (
    ROOT,
    WIKI_PAGES,
    WikiTableParser,
    extract_sci_candidates,
    fetch_wikipedia_html,
    find_columns,
    norm,
)

ORNL_DOI = "10.21951/GMLC_Thermal_Metric/1897392"
ORNL_URL = f"https://doi.org/{ORNL_DOI}"
ORNL_XLSX_URL = (
    "https://hydrosource.s3.us-east-2.amazonaws.com/files/data/datasets/"
    "GMLC_Thermal_Metrics/thermal_tolerance_metrics_freshwater_fish_v1.xlsx"
)
ORNL_CACHE_PATH = Path("/tmp/ornl_thermal.xlsx")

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
    ("Hypancistrus zebra", 26, 30, 6.0, 7.5),
    ("Baryancistrus xanthellus", 26, 30, 6.5, 7.5),
    ("Potamotrygon leopoldi", 24, 28, 6.0, 7.0),
    ("Pterophyllum altum", 26, 30, 4.8, 6.2),
    ("Apistogramma cacatuoides", 24, 28, 6.0, 7.5),
    ("Corydoras sterbai", 24, 28, 6.0, 7.5),
    ("Sewellia lineolata", 20, 24, 6.5, 7.5),
    ("Betta macrostoma", 24, 26, 4.5, 6.0),
    ("Parosphromenus deissneri", 24, 27, 4.5, 6.0),
    ("Carinotetraodon travancoricus", 24, 28, 6.5, 7.5),
    ("Petitella bleheri", 24, 28, 5.5, 7.0),
    # Flagship marine reef species (Wikipedia CC BY-SA 4.0)
    ("Gramma loreto", 22, 26, 8.1, 8.4),
    ("Pterapogon kauderni", 24, 27, 8.1, 8.4),
    ("Sphaeramia nematoptera", 23, 27, 8.1, 8.4),
    ("Amphiprion ocellaris", 24, 27, 8.0, 8.4),
    ("Amphiprion percula", 24, 27, 8.0, 8.4),
    ("Amphiprion biaculeatus", 24, 27, 8.0, 8.4),
    ("Synchiropus splendidus", 24, 26, 8.1, 8.4),
    ("Zebrasoma flavescens", 24, 26, 8.1, 8.4),
    ("Paracanthurus hepatus", 24, 26, 8.1, 8.4),
    ("Centropyge loriculus", 22, 26, 8.1, 8.4),
    ("Centropyge bispinosa", 22, 26, 8.1, 8.4),
    ("Nemateleotris magnifica", 22, 26, 8.1, 8.4),
    ("Nemateleotris decora", 22, 26, 8.1, 8.4),
    ("Pterois volitans", 22, 26, 8.1, 8.4),
    ("Labroides dimidiatus", 22, 26, 8.1, 8.4),
    ("Ecsenius bicolor", 22, 26, 8.1, 8.4),
    ("Cryptocentrus cinctus", 22, 26, 8.1, 8.4),
    ("Pseudocheilinus hexataenia", 22, 26, 8.1, 8.4),
    ("Chromis viridis", 24, 27, 8.1, 8.4),
    ("Chelmon rostratus", 24, 28, 8.1, 8.4),
    # TFH freshwater staples
    ("Danio margaritatus", 22, 24, 6.5, 7.5),
    ("Melanotaenia boesemani", 27, 30, 7.0, 8.0),
    ("Labidochromis caeruleus", 23, 26, 7.8, 8.6),
    ("Andinoacara pulcher", 22, 26, 6.5, 7.5),
    ("Kryptopterus vitreolus", 22, 26, 6.5, 7.5),
    ("Erpetoichthys calabaricus", 22, 28, 6.5, 7.5),
    ("Rocio octofasciata", 22, 28, 6.5, 7.5),
    ("Apteronotus albifrons", 23, 28, 6.0, 7.5),
    ("Boraras brigittae", 25, 28, 5.5, 7.0),
    ("Dichotomyctere ocellatus", 24, 28, 7.5, 8.5),
    # Florida bass & cold-sensitive Florida exotics
    ("Micropterus floridanus", 15, 30, 6.5, 8.5),
    ("Cichla ocellaris", 24, 28, 6.5, 7.5),
    ("Channa marulius", 24, 28, 6.0, 8.0),
    ("Clarias batrachus", 20, 28, 6.0, 8.0),
    ("Pterygoplichthys disjunctivus", 22, 28, 6.5, 8.0),
    ("Lepisosteus platyrhincus", 18, 28, 6.5, 8.0),
    # Core Florida & SE/Appalachian NANFA aquarium nanos
    ("Elassoma evergladei", 10, 30, 6.0, 7.5),
    ("Elassoma okefenokee", 10, 28, 5.5, 7.0),
    ("Heterandria formosa", 20, 26, 7.0, 8.0),
    ("Jordanella floridae", 18, 28, 6.5, 8.0),
    ("Lucania goodei", 18, 28, 7.0, 8.0),
    ("Fundulus chrysotus", 18, 28, 6.5, 8.0),
    ("Notropis chrosomus", 14, 24, 6.5, 7.8),
    ("Pteronotropis hypselopterus", 16, 26, 6.0, 7.2),
    ("Etheostoma caeruleum", 10, 22, 6.5, 8.0),
    ("Etheostoma zonale", 12, 24, 6.8, 8.0),
    ("Chrosomus erythrogaster", 12, 22, 6.5, 8.0),
    ("Aphredoderus sayanus", 12, 26, 6.0, 7.5),
    ("Noturus gyrinus", 14, 26, 6.5, 7.8),
    # Mekong Delta & SE Asian headwater species
    ("Pangasianodon hypophthalmus", 22, 28, 6.5, 7.5),
    ("Pangasianodon gigas", 22, 28, 6.5, 7.8),
    ("Pangasius bocourti", 22, 28, 6.5, 7.5),
    ("Pangasius krempfi", 22, 28, 6.5, 8.0),
    ("Catlocarpio siamensis", 22, 28, 6.5, 7.8),
    ("Probarbus jullieni", 22, 28, 6.5, 7.8),
    ("Channa striata", 22, 30, 6.0, 8.0),
    ("Anabas testudineus", 22, 30, 6.0, 8.0),
    ("Tor tambroides", 20, 26, 6.5, 7.8),
    ("Glyptothorax laosensis", 18, 24, 6.5, 7.5),
    ("Chitala blanci", 24, 28, 6.5, 7.5),
    ("Yasuhikotakia modesta", 24, 30, 6.5, 7.5),
    # High school aquarium & AP Biology staples
    ("Pangio kuhlii", 24, 30, 6.0, 7.0),
    ("Poecilia latipinna", 20, 28, 7.5, 8.2),
    ("Astyanax mexicanus", 20, 25, 6.5, 7.8),
    ("Cyprinodon diabolis", 32, 34, 7.4, 7.8),
    # Flagship Neotropical / Brazilian fishes
    ("Arapaima gigas", 25, 29, 6.0, 6.8),
    ("Colossoma macropomum", 22, 28, 5.5, 7.5),
    ("Piaractus mesopotamicus", 20, 28, 6.0, 7.8),
    ("Salminus brasiliensis", 20, 28, 6.0, 7.8),
    ("Pseudoplatystoma corruscans", 20, 28, 6.0, 7.8),
    ("Osteoglossum bicirrhosum", 24, 30, 6.0, 7.0),
    ("Symphysodon discus", 28, 31, 4.5, 6.0),
    ("Pygocentrus nattereri", 23, 27, 5.5, 7.5),
    ("Brycon orbignyanus", 20, 28, 6.0, 7.8),
    ("Brachyplatystoma rousseauxii", 24, 29, 6.0, 7.5),
    ("Prochilodus lineatus", 20, 28, 6.0, 7.8),
    ("Hoplias malabaricus", 20, 28, 6.0, 7.8),
    ("Simpsonichthys boitonei", 20, 24, 6.0, 7.0),
]


def round_num(val):
    r = round(float(val), 1)
    return int(r) if r.is_integer() else r


def round_half(val):
    r = round(float(val) * 2.0) / 2.0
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


def _col_idx(ref):
    n = 0
    for ch in ref:
        if ch.isalpha():
            n = n * 26 + (ord(ch.upper()) - 64)
    return max(0, n - 1)


def read_xlsx_sheet_rows(xlsx_bytes, sheet_name="comp_long"):
    main_ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
    rel_ns = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
    ns = {"m": main_ns, "r": rel_ns}
    with ZipFile(io.BytesIO(xlsx_bytes)) as zf:
        wb = ET.fromstring(zf.read("xl/workbook.xml"))
        rels = ET.fromstring(zf.read("xl/_rels/workbook.xml.rels"))
        rid_to_target = {e.attrib["Id"]: e.attrib["Target"] for e in rels}
        ss = []
        if "xl/sharedStrings.xml" in zf.namelist():
            sst = ET.fromstring(zf.read("xl/sharedStrings.xml"))
            for si in sst.findall(f"{{{main_ns}}}si"):
                ss.append("".join(si.itertext()))
        for sh in wb.findall(".//m:sheet", ns):
            if sh.attrib.get("name") == sheet_name:
                rid = sh.attrib.get(f"{{{rel_ns}}}id")
                target = rid_to_target[rid]
                root = ET.fromstring(zf.read("xl/" + target.lstrip("/")))
                rows = []
                for row in root.findall(f".//{{{main_ns}}}row"):
                    vals = {}
                    max_c = -1
                    for c in row:
                        idx = _col_idx(c.attrib.get("r", "A1"))
                        if idx > max_c:
                            max_c = idx
                        t = c.attrib.get("t")
                        v = c.find(f"{{{main_ns}}}v")
                        is_el = c.find(f"{{{main_ns}}}is")
                        if v is not None and v.text is not None:
                            vals[idx] = ss[int(v.text)] if t == "s" else v.text
                        elif is_el is not None:
                            vals[idx] = "".join(is_el.itertext())
                    if max_c >= 0:
                        rows.append([vals.get(i, "") for i in range(max_c + 1)])
                return rows
    raise RuntimeError(f"Sheet {sheet_name!r} not found in ORNL workbook")


def load_ornl_bytes(ornl_xlsx_arg=None):
    if ornl_xlsx_arg:
        p = Path(ornl_xlsx_arg)
        if p.exists():
            return p.read_bytes()
    if ORNL_CACHE_PATH.exists():
        return ORNL_CACHE_PATH.read_bytes()
    req = urllib.request.Request(
        ORNL_XLSX_URL, headers={"User-Agent": "FishTaxonomyHighlighter/1.2"}
    )
    with urllib.request.urlopen(req, timeout=60) as resp:
        data = resp.read()
    try:
        ORNL_CACHE_PATH.write_bytes(data)
    except OSError:
        pass
    return data


def build_water_ranges(html_list, ornl_bytes, out_path, offline_merge=False):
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

    # 1. Wikipedia aquarium table + curated Wikipedia species-article ranges
    wiki_ranges = {}  # tid -> [t_min, t_max, ph_min, ph_max]

    def merge_wiki(tid, t_pair, ph_pair, overwrite=False):
        cur = wiki_ranges.get(tid, [None, None, None, None])
        if t_pair and (overwrite or cur[0] is None):
            cur[0], cur[1] = t_pair
        if ph_pair and (overwrite or cur[2] is None):
            cur[2], cur[3] = ph_pair
        if any(v is not None for v in cur):
            wiki_ranges[tid] = cur

    if offline_merge and Path(out_path).exists():
        existing = json.loads(Path(out_path).read_text(encoding="utf-8"))
        for raw_tid, entry in existing.get("ranges", {}).items():
            if not isinstance(entry, dict) or entry.get("s") not in ("w", "wo"):
                continue
            tid = int(raw_tid)
            t_pair = tuple(entry["t"][:2]) if isinstance(entry.get("t"), list) and len(entry["t"]) >= 2 else None
            ph_pair = tuple(entry["ph"][:2]) if isinstance(entry.get("ph"), list) and len(entry["ph"]) >= 2 else None
            merge_wiki(tid, t_pair, ph_pair, overwrite=False)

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
                        merge_wiki(tid, t_pair, ph_pair, overwrite=False)

    missing = []
    for sci_name, t_min, t_max, ph_min, ph_max in CURATED_WATER_RANGES:
        tid = resolve_species(sci_name)
        if tid is None:
            missing.append(sci_name)
            continue
        merge_wiki(tid, (t_min, t_max), (ph_min, ph_max), overwrite=True)

    if missing:
        raise RuntimeError(f"Curated water-range species failed to resolve: {missing}")

    # 2. ORNL CONUS v1 freshwater fish thermal tolerance metrics
    ornl_rows = read_xlsx_sheet_rows(ornl_bytes, "comp_long")
    hdr = ornl_rows[0]
    i_sp = hdr.index("SpeciesFinal")
    i_st = hdr.index("Stage_days")
    i_met = hdr.index("Metric")
    i_val = hdr.index("MetricValue")

    ornl_raw = defaultdict(lambda: defaultdict(list))
    for r in ornl_rows[1:]:
        if len(r) <= i_val:
            continue
        parts = " ".join(r[i_sp].split()).split()
        if len(parts) < 2:
            continue
        tid = resolve_species(f"{parts[0]} {parts[1]}")
        if tid is None:
            continue
        try:
            fv = float(r[i_val])
        except ValueError:
            continue
        if not (0.0 <= fv <= 44.0):
            continue
        ornl_raw[tid][(r[i_met].strip(), r[i_st].strip())].append(fv)

    ornl_ranges = {}
    for tid, metrics in ornl_raw.items():
        # Preferred / optimal temp: OGT (non-spawner) + FTP (adult/NA), fallback FTP juvenile
        pref_vals = [
            v
            for (m, st), vs in metrics.items()
            if (m == "OGT" and st != "spawner") or (m == "FTP" and st in ("adult", "NA", ""))
            for v in vs
        ]
        if not pref_vals:
            pref_vals = [v for (m, st), vs in metrics.items() if m == "FTP" and st == "juvenile" for v in vs]
        pref_c = round_half(statistics.median(pref_vals)) if pref_vals else None

        # Spawning range: Tmin/Tmax spawner; fallback OS / FTP spawner
        smin_vals = [v for (m, st), vs in metrics.items() if m == "Tmin" and st == "spawner" for v in vs]
        smax_vals = [v for (m, st), vs in metrics.items() if m == "Tmax" and st == "spawner" for v in vs]
        spawn_pair = None
        if smin_vals and smax_vals:
            lo = round_half(statistics.median(smin_vals))
            hi = round_half(statistics.median(smax_vals))
            if 0.0 <= lo <= hi <= 35.0:
                spawn_pair = [lo, hi]
        if spawn_pair is None:
            sopt_vals = [
                v
                for (m, st), vs in metrics.items()
                if m == "OS" or (m == "FTP" and st == "spawner")
                for v in vs
            ]
            if sopt_vals:
                opt = round_half(statistics.median(sopt_vals))
                if 0.0 <= opt <= 35.0:
                    spawn_pair = [opt, opt]

        # Chronic upper lethal limit: UILT (adult/NA), fallback juvenile
        uilt_vals = [v for (m, st), vs in metrics.items() if m == "UILT" and st in ("adult", "NA", "") for v in vs]
        if not uilt_vals:
            uilt_vals = [v for (m, st), vs in metrics.items() if m == "UILT" and st == "juvenile" for v in vs]
        uilt_c = round_half(statistics.median(uilt_vals)) if uilt_vals else None

        entry = {}
        if pref_c is not None:
            entry["p"] = pref_c
        if spawn_pair is not None:
            entry["sp"] = spawn_pair
        if uilt_c is not None:
            entry["u"] = uilt_c
        if entry:
            ornl_ranges[tid] = entry

    all_tids = sorted(set(wiki_ranges) | set(ornl_ranges))
    merged = {}
    for tid in all_tids:
        entry = {}
        w = wiki_ranges.get(tid)
        o = ornl_ranges.get(tid)
        if w:
            if w[0] is not None and w[1] is not None:
                entry["t"] = [w[0], w[1]]
            if w[2] is not None and w[3] is not None:
                entry["ph"] = [w[2], w[3]]
        if o:
            entry.update(o)
        entry["s"] = "wo" if (w and o) else ("w" if w else "o")
        merged[str(tid)] = entry

    payload = {
        "schema": 2,
        "sources": [
            {
                "id": "w",
                "name": "Wikipedia: List of freshwater & marine aquarium fish species + curated Wikipedia species articles",
                "urls": [url for _, url in WIKI_PAGES],
                "license": "CC-BY-SA-4.0",
            },
            {
                "id": "o",
                "name": "ORNL / DOE Thermal Tolerance Metrics for Freshwater Fish, CONUS, Version 1 (Welch & Jager)",
                "doi": ORNL_DOI,
                "url": ORNL_URL,
                "license": "U.S. DOE / ORNL open scientific data",
            },
        ],
        "wikipedia_species_count": len(wiki_ranges),
        "ornl_species_count": len(ornl_ranges),
        "species_count": len(merged),
        "retrieved_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "ranges": merged,
    }
    encoded = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    Path(out_path).write_bytes(encoded)
    return {
        "path": str(Path(out_path).relative_to(ROOT)),
        "sha256": hashlib.sha256(encoded).hexdigest(),
        "byte_count": len(encoded),
        "wikipedia_species_count": len(wiki_ranges),
        "ornl_species_count": len(ornl_ranges),
        "species_count": len(merged),
        "retrieved_at": payload["retrieved_at"],
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default=str(ROOT / "data/water-ranges.json"))
    parser.add_argument("--ornl-xlsx", default=None)
    parser.add_argument("--offline-merge", action="store_true", help="Reuse cached Wikipedia ranges from existing --out file instead of fetching Wikipedia.")
    args = parser.parse_args()
    html_list = [] if args.offline_merge else [fetch_wikipedia_html(title) for title, _ in WIKI_PAGES]
    ornl_bytes = load_ornl_bytes(args.ornl_xlsx)
    stats = build_water_ranges(html_list, ornl_bytes, args.out, offline_merge=args.offline_merge)
    print(json.dumps(stats, indent=2))


if __name__ == "__main__":
    main()
