#!/usr/bin/env python3
"""Build compact data/vernacular.json from FishBase ChecklistBank dataset 1010 (CC BY 4.0).

Joins English vernacular names strictly against existing non-provisional species
in data/fish.json without modifying data/fish.json.
"""
import argparse
import csv
import hashlib
import io
import json
import unicodedata
from collections import defaultdict
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]


def norm(text):
    return unicodedata.normalize("NFC", " ".join(str(text or "").split())).casefold()


def build_vernacular(archive_path, out_path):
    fish = json.loads((ROOT / "data/fish.json").read_text(encoding="utf-8"))
    taxa = fish["taxa"]
    fields = fish.get("references", {}).get("fields", [])
    fb_idx = fields.index("fishbase_name") + 1 if "fishbase_name" in fields else -1
    ref_rows = {int(r[0]): r for r in fish.get("references", {}).get("rows", [])}

    lineage_family = {}
    exact = defaultdict(set)
    alias_map = defaultdict(set)

    for i, row in enumerate(taxa):
        if row.get("flags", 0) & 1:
            continue
        anc = i
        fam = ""
        while anc >= 0:
            t = taxa[anc]
            if t.get("rank") == "family":
                fam = norm(t.get("accepted_name"))
                break
            anc = t.get("parent_id", -1)
        lineage_family[i] = fam
        if row.get("rank") == "species":
            exact[norm(row["accepted_name"])].add(i)
            if fb_idx > 0:
                row_ref = ref_rows.get(i)
                fb_name = row_ref[fb_idx] if row_ref and fb_idx < len(row_ref) else None
                if fb_name:
                    exact[norm(fb_name)].add(i)

    for name, tid, *_ in fish.get("aliases", []):
        if tid < len(taxa) and taxa[tid].get("rank") == "species" and not (taxa[tid].get("flags", 0) & 1):
            alias_map[norm(name)].add(tid)

    def resolve_taxon(sci_name, family_name):
        key = norm(sci_name)
        if not key:
            return None
        fam = norm(family_name)
        for pool in (exact, alias_map):
            candidates = pool.get(key, set())
            if not candidates:
                continue
            if fam:
                fam_filtered = {c for c in candidates if lineage_family.get(c) == fam}
                if len(fam_filtered) == 1:
                    return next(iter(fam_filtered))
            if len(candidates) == 1:
                return next(iter(candidates))
        return None

    col_id_to_fish_id = {}
    with ZipFile(archive_path) as zf:
        with zf.open("Taxon.txt") as raw:
            reader = csv.DictReader(io.TextIOWrapper(raw, encoding="utf-8", errors="replace"), delimiter="\t")
            for row in reader:
                if row.get("provisional") == "1":
                    continue
                genus = (row.get("genus") or "").strip()
                species = (row.get("species") or "").strip()
                if not genus or not species:
                    continue
                matched = resolve_taxon(f"{genus} {species}", row.get("family", ""))
                if matched is not None:
                    col_id_to_fish_id[row["ID"].strip()] = matched

        seen = defaultdict(set)
        pairs = []
        with zf.open("VernacularName.txt") as raw:
            reader = csv.DictReader(io.TextIOWrapper(raw, encoding="utf-8", errors="replace"), delimiter="\t")
            for row in reader:
                if (row.get("language") or "").strip().lower() not in ("eng", "en"):
                    continue
                tid = col_id_to_fish_id.get((row.get("taxonID") or "").strip())
                if tid is None:
                    continue
                vname = " ".join(str(row.get("name") or "").split()).strip()
                if len(vname) < 3 or len(vname) > 80:
                    continue
                vn = norm(vname)
                if vn in seen[tid]:
                    continue
                seen[tid].add(vn)
                pairs.append([tid, vname])

    pairs.sort(key=lambda item: (item[0], item[1].casefold(), item[1]))
    payload = {
        "schema": 1,
        "source": "FishBase, ChecklistBank dataset 1010 (2026-11-01)",
        "doi": "https://doi.org/10.48580/d37v",
        "license": "CC-BY-4.0",
        "names": pairs,
    }
    encoded = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    Path(out_path).write_bytes(encoded)
    return {
        "entries": len(pairs),
        "species": len(seen),
        "byte_count": len(encoded),
        "sha256": hashlib.sha256(encoded).hexdigest(),
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--archive", required=True)
    parser.add_argument("--out", default=str(ROOT / "data/vernacular.json"))
    args = parser.parse_args()
    report = build_vernacular(args.archive, args.out)
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
