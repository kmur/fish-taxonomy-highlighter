#!/usr/bin/env python3
"""Build the bundled name index from a Catalogue of Life TextTree ZIP."""

import argparse
import csv
import itertools
import io
import json
import re
from collections import defaultdict
from pathlib import Path
from zipfile import ZipFile

DATASET = "316691"
RANKS = ("order", "family", "genus", "species")
NAME_ROW = re.compile(r"(.+?) \[([^\[\]]+)\]$")
TAXON_ID = re.compile(r"[A-Z0-9]+")


def scientific_name(body, rank):
    length = 2 if rank == "species" else 1
    parts = body.split()[:length]
    if len(parts) != length or not parts[0][0].isupper():
        return None
    if length == 2 and not parts[1][0].islower():
        return None
    if not all(all(char.isalpha() or char == "-" for char in part) for part in parts):
        return None
    return " ".join(parts)


def load_texttree(path):
    taxa = []
    aliases = set()
    stack = []
    with ZipFile(path) as archive:
        entries = [name for name in archive.namelist() if name.endswith(".txtree")]
        if len(entries) != 1 or not entries[0].endswith(f"dataset-{DATASET}.txtree"):
            raise ValueError(f"Expected the TextTree from ChecklistBank dataset {DATASET}")
        with archive.open(entries[0]) as stream:
            scope_indent = None
            for raw_line in stream:
                line = raw_line.decode("utf-8").rstrip()
                row = line.lstrip()
                depth = len(line) - len(row)
                if scope_indent is None:
                    if row.startswith("Actinopterygii ["):
                        scope_indent = depth
                    continue
                if not row:
                    continue
                if depth <= scope_indent:
                    break
                parsed = NAME_ROW.fullmatch(row)
                if not parsed:
                    continue
                body, rank = parsed.groups()
                while stack and stack[-1][0] >= depth:
                    stack.pop()
                if body.startswith(("=", "≡", "$")):
                    target = stack[-1][1] if stack else -1
                    if target >= 0 and rank in RANKS and taxa[target][1] == RANKS.index(rank):
                        name = scientific_name(body.lstrip("=≡$† "), rank)
                        if name and name != taxa[target][0]:
                            aliases.add((name, target))
                    continue

                status = (stack[-1][2] if stack else 0)
                status |= (1 if body.startswith("?") else 0) | (2 if "†" in body[:2] else 0)
                index = -1
                name = scientific_name(body.lstrip("?† "), rank) if rank in RANKS else None
                if name:
                    level = RANKS.index(rank)
                    # Nested same-rank nodes occur in the source. Project each
                    # recognized taxon onto the nearest strictly higher rank.
                    parent = next((entry[1] for entry in reversed(stack)
                                   if entry[1] >= 0 and taxa[entry[1]][1] < level), -1)
                    index = len(taxa)
                    taxa.append([name, level, parent, status])
                stack.append((depth, index, status))
    if not taxa:
        raise ValueError("Actinopterygii was not found or yielded no supported records")
    return taxa, sorted(aliases)


def read_table(archive, table):
    matching = [name for name in archive.namelist()
                if Path(name).stem.lower() == table.lower()
                and Path(name).suffix.lower() in (".tsv", ".csv", ".txt")]
    if not matching:
        return
    filename = matching[0]
    delimiter = "," if filename.lower().endswith(".csv") else "\t"
    with archive.open(filename) as stream:
        rows = csv.DictReader(io.TextIOWrapper(stream, encoding="utf-8-sig", newline=""),
                              delimiter=delimiter)
        for row in rows:
            yield {key.rsplit(":",1)[-1].lower(): (value or "").strip()
                   for key, value in row.items() if key}


def positive_integer(value):
    return int(value) if re.fullmatch(r"[1-9][0-9]*", str(value or "")) else None


def fishbase_code(row, fishbase_source_ids=()):
    """A ColDP sourceID normally identifies a dataset, not a species."""
    codes = set()
    for field in ("fb_spec_code", "speccode", "fishbasespeccode"):
        code = positive_integer(row.get(field))
        if code:
            codes.add(code)
    source = row.get("sourcedataset") or row.get("sourcedatasetkey") or ""
    source_id = row.get("sourceid", "")
    fishbase = ("fishbase" in source.lower() or source in fishbase_source_ids
                or source_id in fishbase_source_ids)
    # Only interpret a nonstandard sourceID as a record key when a separate
    # FishBase dataset field and its verified dataset IDs disambiguate it.
    fields = ["sourcetaxonid", "sourcerecordid"]
    if source and fishbase_source_ids:
        fields.append("sourceid")
    for field in fields:
        value = row.get(field, "")
        if fishbase and value not in fishbase_source_ids and value != source:
            code = positive_integer(value)
            if code:
                codes.add(code)
    for value in re.split(r"[;,|]", (row.get("alternativeid", "") + "," + row.get("namealternativeid", ""))):
        m = re.fullmatch(r"(?:fishbase:|fb:|https?://(?:www\.)?fishbase\.(?:se|org|ca|us)/summary/)([1-9][0-9]*)/?", value.strip(), re.I)
        if m:
            codes.add(int(m[1]))
    return next(iter(codes)) if len(codes) == 1 else None


def name_key(row):
    rank = row.get("rank", "").lower()
    body = row.get("scientificname") or " ".join(
        value for value in (row.get("uninomial") or row.get("genus"),
                            row.get("specificepithet")) if value)
    return (rank, scientific_name(body, rank)) if rank in RANKS else (rank, None)


def coldp_identifiers(path, names, fishbase_source_ids=()):
    candidates = defaultdict(dict)
    historical = []
    with ZipFile(path) as archive:
        metadata = next((name for name in archive.namelist()
                         if Path(name).name in ("metadata.yaml", "dataset.yaml")), None)
        if not metadata or not re.search(r"(?m)^key:\s*['\"]?316691\b",
                                        archive.read(metadata).decode("utf-8-sig")):
            raise ValueError(f"ColDP metadata must identify Catalogue of Life dataset {DATASET}")
        if b"2026-10-16" not in archive.read(metadata):
            raise ValueError("Expected the 2026-10-16 XR release")

        def collect(name_row, usage_row):
            key = name_key(name_row)
            identifier = usage_row.get("id", "")
            if key not in names or not TAXON_ID.fullmatch(identifier):
                return
            # Both tables can contain source identifiers; retain only agreement.
            codes = {code for row in (name_row, usage_row)
                     if (code := fishbase_code(row, fishbase_source_ids)) is not None}
            gbif_keys = {code for row in (name_row, usage_row)
                         if (code := positive_integer(row.get("gbif_backbone_key"))) is not None}
            entry = candidates[key].setdefault(identifier, [set(), set()])
            if key[0] == "species":
                entry[0].update(codes)
            entry[1].update(gbif_keys)

        usage = read_table(archive, "NameUsage")
        first = next(usage, None)
        if first is not None:
            for row in itertools.chain((first,), usage):
                status = row.get("status", "").lower()
                if status in ("accepted", "provisionally accepted"):
                    collect(row, row)
                elif status == "historical_superseded":
                    historical.append((name_key(row), row.get("parentid") or row.get("taxonid") or row.get("acceptednameusageid")))
        else:
            name_rows = {}
            for row in read_table(archive, "Name"):
                if row.get("rank", "").lower() in RANKS:
                    name_rows[row.get("id", "")] = row
            for row in read_table(archive, "Taxon"):
                name = name_rows.get(row.get("nameid", ""))
                if name is not None:
                    collect(name, row)
            for row in read_table(archive, "Synonym"):
                name = name_rows.get(row.get("nameid", ""))
                if name and row.get("status", "").lower() == "historical_superseded":
                    historical.append((name_key(name), row.get("taxonid")))
    unique = {}
    for key, records in candidates.items():
        if len(records) != 1:
            continue
        identifier, (codes, gbif_keys) = next(iter(records.items()))
        unique[key] = dict(col_id=identifier,
                           fb_spec_code=next(iter(codes)) if len(codes) == 1 else None,
                           gbif_backbone_key=next(iter(gbif_keys)) if len(gbif_keys) == 1 else None)
    return unique, historical


def fishbase_join(path):
    candidates = defaultdict(set)
    with open(path, encoding="utf-8-sig", newline="") as stream:
        for row in csv.DictReader(stream, delimiter="\t" if path.suffix == ".tsv" else ","):
            row = {key.rsplit(":",1)[-1].lower(): (value or "").strip() for key, value in row.items() if key}
            name = row.get("accepted_name") or " ".join((row.get("genus", ""), row.get("species", "")))
            code = positive_integer(row.get("fb_spec_code") or row.get("speccode"))
            if code and re.fullmatch(r"[^ ]+ [^ ]+", name) and scientific_name(name, "species") == name:
                candidates[name].add(code)
    return {name: next(iter(codes)) for name, codes in candidates.items() if len(codes) == 1}


def attach_ids(taxa, coldp, verified, fishbase=None, fishbase_source_ids=()):
    indexes = defaultdict(list)
    canonical = []
    for index, (name, rank, parent, flags) in enumerate(taxa):
        indexes[(RANKS[rank], name)].append(index)
        canonical.append(dict(accepted_name=name, rank=RANKS[rank], parent_id=parent,
                              flags=flags, col_id=None, fb_spec_code=None,
                              gbif_backbone_key=None, is_fish=True))
    historical = []
    if coldp:
        candidates, historical = coldp_identifiers(coldp, indexes, fishbase_source_ids)
        for key, identifiers in candidates.items():
            if len(indexes[key]) == 1:
                canonical[indexes[key][0]].update(identifiers)
    if verified:
        with open(verified, newline="", encoding="utf-8") as stream:
            for row in csv.DictReader(stream):
                key = (row["rank"], row["name"])
                ids = indexes.get(key, [])
                col_id = row["col_id"]
                if len(ids) != 1 or not TAXON_ID.fullmatch(col_id):
                    raise ValueError(f"Invalid or ambiguous verified taxon: {key}")
                accepted = canonical[ids[0]]
                if accepted["col_id"] and accepted["col_id"] != col_id:
                    raise ValueError(f"Conflicting taxon IDs for {key}")
                accepted["col_id"] = col_id
                for field in ("fb_spec_code", "gbif_backbone_key"):
                    value = positive_integer(row.get(field))
                    if value and accepted[field] and accepted[field] != value:
                        raise ValueError(f"Conflicting {field} for {key}")
                    if value and (field != "fb_spec_code" or key[0] == "species"):
                        accepted[field] = value
    if fishbase:
        joined = fishbase_join(fishbase)
        for key, ids in indexes.items():
            if key[0] != "species" or len(ids) != 1 or key[1] not in joined:
                continue
            row = canonical[ids[0]]
            code = joined[key[1]]
            if row["fb_spec_code"] not in (None, code):
                raise ValueError(f"Conflicting FishBase code for {key}")
            row["fb_spec_code"] = code
    by_col_id = defaultdict(list)
    for index, row in enumerate(canonical):
        if row["col_id"]:
            by_col_id[row["col_id"]].append(index)
    historical_aliases = {}
    for (rank, name), identifier in historical:
        ids = by_col_id.get(identifier, [])
        if name and len(ids) == 1 and canonical[ids[0]]["rank"] == rank and name != canonical[ids[0]]["accepted_name"]:
            historical_aliases[(name, ids[0])] = "historical_superseded"
    return canonical, historical_aliases


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("texttree", type=Path)
    parser.add_argument("--coldp", type=Path, help="Optional same-release ColDP ZIP with taxon IDs")
    parser.add_argument("--verified", type=Path, help="CSV of independently verified source IDs")
    parser.add_argument("--fishbase", type=Path, help="Optional accepted-name/SpecCode CSV or TSV")
    parser.add_argument("--fishbase-source-id", action="append", default=[], help="Verified FishBase source dataset identifier from ColDP metadata (repeatable)")
    parser.add_argument("--output", type=Path, default=Path("data/fish.json"))
    args = parser.parse_args()
    taxa, aliases = load_texttree(args.texttree)
    canonical, historical = attach_ids(taxa, args.coldp, args.verified, args.fishbase, args.fishbase_source_id)
    aliases = [(*pair, historical.get(pair, "synonym")) for pair in sorted(set(aliases) | set(historical))]
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with args.output.open("w", encoding="utf-8") as out:
        json.dump({"schema": 2, "release": "2026-10-16 XR", "dataset": DATASET,
                   "doi": "10.48580/dgzlf", "taxa": canonical, "aliases": aliases},
                  out, ensure_ascii=False, separators=(",", ":"))
        out.write("\n")
    print(f"{len(taxa):,} taxa, {len(aliases):,} unique alias links, "
          f"{sum(bool(row['col_id']) for row in canonical):,} CoL IDs, "
          f"{sum(bool(row['fb_spec_code']) for row in canonical):,} FishBase codes")


if __name__ == "__main__":
    main()
