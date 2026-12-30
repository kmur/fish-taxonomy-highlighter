#!/usr/bin/env python3
"""Fetch or build the bundled BasinMap species coverage snapshot (basinmap-species-maps/1).

Tries https://data.basinmap.org/releases/species-maps.json first. If that index
has not been published yet (e.g. HTTP 404), reconstructs the identical compact
index directly from https://data.basinmap.org/releases/datasets.json and each
CoL dataset's release manifest, species_index, and optional sensitive layer.
"""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

BASE_URL = "https://data.basinmap.org"
SPECIES_MAPS_URL = f"{BASE_URL}/releases/species-maps.json"
DATASETS_URL = f"{BASE_URL}/releases/datasets.json"
DEFAULT_OUT = Path(__file__).resolve().parent.parent / "data" / "basinmap-species.json"
SCHEMA = "basinmap-species-maps/1"
THREATENED = {"CR", "EN", "VU"}
USER_AGENT = "fish-taxonomy-highlighter-snapshot/1.0 (+https://github.com/kmur/fish-taxonomy-highlighter)"


def fetch_json(url: str, timeout: float = 30.0):
  req = Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
  with urlopen(req, timeout=timeout) as resp:
    return json.loads(resp.read().decode("utf-8"))


def join_data_url(path: str) -> str:
  if path.startswith("https://") or path.startswith("http://"):
    return path
  return f"{BASE_URL}/{path.lstrip('/')}"


def _layer_path(layers: dict, name: str) -> str:
  val = layers.get(name)
  if isinstance(val, dict):
    return str(val.get("path") or "")
  if isinstance(val, str):
    return val
  return ""


def _extract_taxonomy_fields(dataset: dict, manifest: dict, si_doc: dict) -> tuple[str, str, str]:
  tax = manifest.get("taxonomy") or si_doc.get("source") or dataset.get("taxonomy") or {}
  if isinstance(tax, dict):
    tax_name = str(tax.get("name") or tax.get("title") or tax.get("dataset") or "Catalogue of Life XR")
    tax_doi = str(tax.get("doi") or manifest.get("taxonomy_doi") or "")
    key_type = str(si_doc.get("key_type") or tax.get("key_type") or manifest.get("key_type") or dataset.get("key_type") or "col")
  else:
    tax_name = str(tax or "Catalogue of Life XR")
    tax_doi = str(manifest.get("taxonomy_doi") or "")
    key_type = str(si_doc.get("key_type") or manifest.get("key_type") or dataset.get("key_type") or "col")
  return key_type, tax_name, tax_doi


def build_from_datasets(datasets_doc: dict) -> dict:
  datasets = datasets_doc.get("datasets") or []
  if not isinstance(datasets, list):
    raise ValueError("datasets.json missing 'datasets' list")

  ordered = sorted(
      [d for d in datasets if isinstance(d, dict) and d.get("id") and d.get("manifest_path")],
      key=lambda d: str(d["id"]),
  )

  maps_out: list[dict] = []
  species_agg: dict[str, dict] = {}

  for ds in ordered:
    manifest_url = join_data_url(str(ds["manifest_path"]))
    manifest = fetch_json(manifest_url)
    layers = manifest.get("layers") or {}
    si_path = _layer_path(layers, "species_index")
    if not si_path:
      continue

    si_doc = fetch_json(join_data_url(si_path))
    key_type, tax_name, tax_doi = _extract_taxonomy_fields(ds, manifest, si_doc)
    if key_type != "col":
      continue

    rows = si_doc.get("species") or []
    if isinstance(rows, dict):
      rows = list(rows.values())

    sensitive_keys: set[str] = set()
    sens_path = _layer_path(layers, "sensitive")
    if sens_path:
      try:
        sens_doc = fetch_json(join_data_url(sens_path))
        raw_sens = sens_doc.get("species") or []
        if isinstance(raw_sens, dict):
          sensitive_keys.update(str(k) for k in raw_sens.keys())
        elif isinstance(raw_sens, list):
          for item in raw_sens:
            if isinstance(item, str):
              sensitive_keys.add(item)
            elif isinstance(item, dict):
              sk = item.get("speciesKey") or item.get("col_id") or item.get("key")
              if sk:
                sensitive_keys.add(str(sk))
      except (HTTPError, URLError, ValueError):
        pass

    map_idx = len(maps_out)
    map_species_count = 0
    for row in rows:
      if not isinstance(row, dict):
        continue
      raw_key = row.get("speciesKey") or row.get("key") or row.get("id")
      if raw_key is None:
        continue
      key = str(raw_key).strip()
      if not key:
        continue
      name = str(row.get("scientificName") or row.get("canonicalName") or row.get("name") or "").strip()
      records = int(row.get("records") or row.get("occurrence_count") or row.get("count") or 0)
      basins = int(row.get("basin_count") or row.get("basins") or 0)
      iucn = str(row.get("iucn_category") or row.get("iucn") or "").strip().upper()
      fam = str(row.get("family") or "").strip()
      is_sens = bool(row.get("sensitive")) or (key in sensitive_keys)
      map_species_count += 1

      entry = species_agg.get(key)
      if entry is None:
        entry = {"name": name, "pairs": [], "flags": {}}
        species_agg[key] = entry
      elif name and not entry["name"]:
        entry["name"] = name
      entry["pairs"].append([map_idx, records, basins])
      if fam and "family" not in entry["flags"]:
        entry["flags"]["family"] = fam
      if iucn in THREATENED and "iucn" not in entry["flags"]:
        entry["flags"]["iucn"] = iucn
      if is_sens:
        entry["flags"]["sensitive"] = 1

    maps_out.append({
        "id": str(ds["id"]),
        "title": str(ds.get("title") or manifest.get("title") or ds["id"]),
        "version": str(manifest.get("version") or ds.get("current_version") or ds.get("version") or ""),
        "key_type": key_type,
        "taxonomy": tax_name,
        "taxonomy_doi": tax_doi,
        "species": map_species_count,
    })

  compact_species: dict[str, list] = {}
  for key in sorted(species_agg.keys()):
    entry = species_agg[key]
    pairs = sorted(entry["pairs"], key=lambda p: (-p[1], p[0]))
    row_val: list = [entry["name"], pairs]
    if entry["flags"]:
      row_val.append(entry["flags"])
    compact_species[key] = row_val

  return {
      "schema": SCHEMA,
      "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
      "maps": maps_out,
      "species": compact_species,
  }


def fetch_or_build_snapshot() -> tuple[dict, str]:
  try:
    doc = fetch_json(SPECIES_MAPS_URL)
    if isinstance(doc, dict) and doc.get("schema") == SCHEMA and isinstance(doc.get("species"), dict):
      return doc, "species-maps.json"
  except HTTPError as exc:
    if exc.code != 404:
      raise
  except URLError:
    raise

  datasets_doc = fetch_json(DATASETS_URL)
  return build_from_datasets(datasets_doc), "datasets.json"


def main() -> int:
  parser = argparse.ArgumentParser(description="Fetch BasinMap species-maps snapshot.")
  parser.add_argument("--out", type=Path, default=DEFAULT_OUT, help="Output JSON path")
  args = parser.parse_args()

  doc, source = fetch_or_build_snapshot()
  args.out.parent.mkdir(parents=True, exist_ok=True)
  encoded = json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
  args.out.write_bytes(encoded)
  print(
      f"Wrote {args.out} from {source}: {len(doc.get('maps', []))} maps, "
      f"{len(doc.get('species', {}))} species, {len(encoded)} bytes"
  )
  return 0


if __name__ == "__main__":
  raise SystemExit(main())
