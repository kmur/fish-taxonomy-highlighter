#!/usr/bin/env python3
"""Offline reference join. Only canonical fish records and compact crosswalks
are shipped; all source archives stay outside the extension."""
import argparse
import csv
import io
import json
import re
import unicodedata
import xml.etree.ElementTree as ET
from collections import defaultdict, Counter
from pathlib import Path
from zipfile import ZipFile
from build_index import scientific_name, fishbase_code, positive_integer, RANKS, DATASET

FIELDS = ("inat_taxon_id", "iucn_taxon_id", "iucn_assessment_id", "iucn_category",
          "environment", "fishbase_name", "inat_match", "iucn_match")
CATEGORIES = {"least concern": "LC", "near threatened": "NT", "vulnerable": "VU",
              "endangered": "EN", "critically endangered": "CR", "data deficient": "DD",
              "extinct": "EX", "extinct in the wild": "EW", "not evaluated": "NE"}
CATEGORIES.update({v.lower(): v for v in list(CATEGORIES.values())})
IUCN_URL = re.compile(r"https?://(?:www\.)?iucnredlist\.org/species/([1-9][0-9]*)(?:/([1-9][0-9]*))?/?$", re.I)
INAT_ID = re.compile(r"(?:inat:|https?://(?:www\.)?inaturalist\.org/taxa/)([1-9][0-9]*)(?:-[^/]+)?/?$", re.I)
ENV = {"freshwater": 1, "brackish": 2, "marine": 4, "terrestrial": 8}

def normalized(text):
    return unicodedata.normalize("NFC", " ".join(str(text or "").split())).casefold()

def columns_name(row, rank):
    body = row.get("scientificname") or " ".join(filter(None, (row.get("genericname") or row.get("genus"), row.get("specificepithet"))))
    return scientific_name(body, rank)

def namespace_key(value):
    return value.rsplit(":", 1)[-1].lower()

def scoped_ids(row, pattern):
    return {tuple(int(x) if x else None for x in m.groups())
            for field in ("alternativeid", "namealternativeid", "link", "references")
            for value in re.split(r"[,;|]", row.get(field, ""))
            if (m := pattern.fullmatch(value.strip()))}

def dwca_rows(archive, kind):
    """Honor actual Darwin Core Archive field indexes, delimiters and headers."""
    root = ET.fromstring(archive.read("meta.xml"))
    for entity in root:
        if entity.attrib.get("rowType", "").rsplit("/", 1)[-1].lower() != kind.lower():
            continue
        children = list(entity)
        fields = {int(e.attrib["index"]): e.attrib["term"].rsplit("/", 1)[-1].lower()
                  for e in children if e.tag.rsplit("}", 1)[-1] == "field" and "index" in e.attrib}
        for e in children:
            if e.tag.rsplit("}", 1)[-1] in ("id", "coreid"):
                fields[int(e.attrib["index"])] = "_id"
        term = entity.attrib.get("fieldsTerminatedBy", "\t").replace("\\t", "\t")
        enclosure = entity.attrib.get("fieldsEnclosedBy", "")
        files = [e.text for e in entity.iter() if e.tag.rsplit("}", 1)[-1] == "location"]
        for file in files:
            with archive.open(file) as raw:
                reader = csv.reader(io.TextIOWrapper(raw, encoding=entity.attrib.get("encoding", "utf-8"), errors="strict", newline=""),
                                    delimiter=term, quotechar=enclosure or None, quoting=csv.QUOTE_MINIMAL if enclosure else csv.QUOTE_NONE)
                for _ in range(int(entity.attrib.get("ignoreHeaderLines", "0"))):
                    next(reader, None)
                for row in reader:
                    if row:
                        yield {key: row[i].strip() for i, key in fields.items() if i < len(row)}

class Joiner:
    def __init__(self, data):
        self.data = data
        self.taxa = data["taxa"]
        self.refs = {int(row[0]): dict(zip(data.get("references", {}).get("fields", ()), row[1:]))
                     for row in data.get("references", {}).get("rows", [])}
        self.exact, self.alias, self.lineage = defaultdict(set), defaultdict(set), {}
        self.report = {}
        self.sources = data.get("sources", {})
        for i, row in enumerate(self.taxa):
            # Extinct species may have real assessments; provisional concepts
            # do not receive name-based identifiers.
            if row.get("flags", 0) & 1:
                continue
            self.exact[(row["rank"], normalized(row["accepted_name"]))].add(i)
            ancestor, lineage = i, {}
            while ancestor >= 0:
                t = self.taxa[ancestor]
                lineage[t["rank"]] = normalized(t["accepted_name"])
                ancestor = t["parent_id"]
            self.lineage[i] = lineage
        for name, i, *_ in data["aliases"]:
            if i in self.lineage:
                self.alias[(self.taxa[i]["rank"], normalized(name))].add(i)

    def ref(self, i):
        return self.refs.setdefault(i, {})

    def compatible(self, i, row, rank, alias=False):
        if row.get("kingdom") and normalized(row["kingdom"]) != "animalia":
            return False
        if row.get("phylum") and normalized(row["phylum"]) != "chordata":
            return False
        lineage = self.lineage[i]
        if not alias and rank == "species" and lineage.get("family") and row.get("family"):
            return lineage["family"] == normalized(row["family"])
        checks = [r for r in ("order", "family") if r != rank and lineage.get(r) and row.get(r)]
        if any(lineage[r] != normalized(row[r]) for r in checks):
            return False
        # Name joins require supporting classification for species and genus.
        # Alias joins require both levels, not just a shared name.
        if rank in ("species", "genus") and (len(checks) < (2 if alias else 1)):
            return False
        return True

    def match(self, row, rank, allow_alias=True):
        name = columns_name(row, rank)
        if not name:
            return None
        key = (rank, normalized(name))
        ids = self.exact.get(key, set())
        possible = self.alias.get(key, set()) | ids
        # A name that refers to several accepted concepts is never guessed.
        if ids:
            if len(possible) != 1:
                return None
            i = next(iter(ids))
            return (i, "exact") if self.compatible(i, row, rank) else None
        if allow_alias and len(possible) == 1:
            i = next(iter(possible))
            if self.compatible(i, row, rank, alias=True):
                return i, "synonym"
        return None

    def apply_candidates(self, source, candidates, key_fields, match_field=None):
        # Both directions must be unique. Several alternative source taxa may
        # represent a split; prefer a unique exact concept over aliases only.
        selected = {}
        for i, values in candidates.items():
            precedence = min(v[0] for v in values)
            options = {v[1] for v in values if v[0] == precedence}
            if len(options) == 1:
                selected[i] = (precedence, next(iter(options)))
        reverse = defaultdict(set)
        for i, (_, values) in selected.items():
            reverse[values[0]].add(i)
        counts = Counter()
        for i, (priority, values) in selected.items():
            if len(reverse[values[0]]) != 1:
                counts["conflicting source ID"] += 1
                continue
            ref = self.ref(i)
            for key, value in zip(key_fields, values):
                if value is not None:
                    ref[key] = value
            if match_field:
                ref[match_field] = ("identifier", "exact", "synonym")[priority]
            counts[("identifier", "exact", "synonym")[priority]] += 1
        self.report[source] = dict(counts)
        return selected

    def inat(self, path):
        candidates = defaultdict(set)
        # CoL-supplied IDs have precedence, but must be active in the archive.
        by_id = defaultdict(set)
        for i, ref in self.refs.items():
            if ref.get("inat_taxon_id"):
                by_id[ref["inat_taxon_id"]].add(i)
        for ref in self.refs.values():
            ref.pop("inat_taxon_id", None); ref.pop("inat_match", None)
        with ZipFile(path) as z:
            # The actual archive's metadata says taxonomy is factual; retain
            # ONLY the numeric cross-reference, not common names or images.
            eml = ET.fromstring(z.read("eml.xml"))
            date = next((e.text for e in eml.iter() if e.tag.rsplit("}",1)[-1] == "pubDate"), None)
            self.sources["inat"] = {"title": "iNaturalist Taxonomy Darwin Core Archive", "version": date,
                "url": "https://www.inaturalist.org/pages/developers", "license": "Taxonomic factual identifiers only; archive EML intellectualRights statement"}
            for row in dwca_rows(z, "Taxon"):
                rank = row.get("taxonrank", "").lower()
                if rank not in RANKS or normalized(row.get("phylum")) != "chordata":
                    continue
                code = positive_integer(row.get("_id"))
                if not code:
                    continue
                linked = by_id.get(code, ())
                if len(linked) == 1:
                    i = next(iter(linked))
                    if self.taxa[i]["rank"] == rank:
                        candidates[i].add((0, (code,)))
                        continue
                match = self.match(row, rank)
                if match:
                    i, method = match
                    candidates[i].add((1 if method == "exact" else 2, (code,)))
        self.apply_candidates("inat", candidates, ("inat_taxon_id",), "inat_match")

    def iucn(self, path):
        candidates = defaultdict(set)
        by_id = defaultdict(set)
        for i, ref in self.refs.items():
            if ref.get("iucn_taxon_id"):
                by_id[ref["iucn_taxon_id"]].add(i)
            for field in ("iucn_taxon_id", "iucn_assessment_id", "iucn_category", "iucn_match"):
                ref.pop(field, None)
        with ZipFile(path) as z:
            eml = z.read("eml.xml").decode()
            if "CC-BY-4.0" not in eml and "creativecommons.org/licenses/by/4.0" not in eml:
                raise ValueError("Expected the CC BY 4.0 GBIF-hosted IUCN checklist")
            version = re.search(r"Version ([0-9]{4}-[0-9]+)", eml, re.I)
            self.sources["iucn"] = {"title": "IUCN Red List of Threatened Species (GBIF checklist)",
                "version": version[1] if version else "see source metadata", "license": "CC BY 4.0",
                "doi": "10.15468/0qnb58", "url": "https://doi.org/10.15468/0qnb58"}
            # Only accepted species and explicit GLOBAL categories are used.
            core = defaultdict(set)
            for row in dwca_rows(z, "Taxon"):
                if row.get("taxonrank", "").lower() != "species" or row.get("taxonomicstatus", "").lower() != "accepted" or normalized(row.get("phylum")) != "chordata":
                    continue
                m = IUCN_URL.fullmatch(row.get("references", ""))
                if not m:
                    continue
                code, assessment = int(m[1]), int(m[2]) if m[2] else None
                linked = by_id.get(code, ())
                if len(linked) == 1 and self.taxa[next(iter(linked))]["rank"] == "species":
                    matched = (next(iter(linked)), 0)
                else:
                    match = self.match(row, "species")
                    if not match:
                        continue
                    matched = (match[0], 1 if match[1] == "exact" else 2)
                core[row["_id"]].add((*matched, code, assessment))
            global_categories = defaultdict(set)
            for row in dwca_rows(z, "Distribution"):
                if row.get("_id") in core and normalized(row.get("locality")) == "global" and not row.get("countrycode"):
                    category = CATEGORIES.get(normalized(row.get("threatstatus")))
                    if category:
                        global_categories[row["_id"]].add(category)
            for key, values in core.items():
                if len(values) != 1:
                    continue
                i, priority, code, assessment = next(iter(values))
                categories = global_categories.get(key, set())
                # Conflicting global assessments are not arbitrarily selected.
                if len(categories) > 1:
                    continue
                candidates[i].add((priority, (code, assessment, next(iter(categories), None))))
        self.apply_candidates("iucn", candidates, ("iucn_taxon_id", "iucn_assessment_id", "iucn_category"), "iucn_match")

    def coldp(self, path):
        """Stream the public COL release; namespace prefixes are valid ColDP."""
        found = defaultdict(set)
        with ZipFile(path) as z:
            metadata = next(n for n in z.namelist() if Path(n).name == "metadata.yaml")
            meta = z.read(metadata).decode("utf-8-sig")
            if not re.search(r'(?m)^key:\s*[\'"]?316691\b', meta) or "2026-10-16" not in meta:
                raise ValueError("Expected same release 2026-10-16 XR, dataset 316691")
            filename = next(n for n in z.namelist() if Path(n).stem.lower() == "nameusage")
            with z.open(filename) as raw:
                header = [namespace_key(v) for v in raw.readline().decode("utf-8-sig").rstrip("\r\n").split("\t")]
                cols = {k: i for i,k in enumerate(header)}
                wanted = ("id","rank","status","scientificname","kingdom","phylum","order","family",
                          "alternativeid","namealternativeid","environment","link","sourceid","genericname","specificepithet")
                status_index = cols["status"]
                for line in raw:
                    # The 3.57 GB expanded file includes all kingdoms. Cheap
                    # byte checks avoid building dictionaries for unrelated rows.
                    if b"\tChordata\t" not in line:
                        continue
                    parts = line.rstrip(b"\r\n").split(b"\t")
                    if status_index >= len(parts) or parts[status_index] not in (b"accepted", b"provisionally accepted"):
                        continue
                    row = {k: parts[cols[k]].decode("utf-8").strip() for k in wanted if k in cols and cols[k] < len(parts)}
                    rank = row.get("rank","").lower()
                    if rank not in RANKS:
                        continue
                    match = self.match(row, rank, allow_alias=False)
                    if not match:
                        continue
                    i = match[0]
                    col = row.get("id")
                    if not re.fullmatch(r"[A-Z0-9]+", col or ""):
                        continue
                    inat = scoped_ids(row, INAT_ID)
                    iucn = scoped_ids(row, IUCN_URL)
                    # A scoped IUCN identifier alone may identify a taxon but
                    # never supplies a threat category.
                    for field in ("alternativeid", "namealternativeid"):
                        for v in re.split(r"[,;|]", row.get(field,"")):
                            m = re.fullmatch(r"iucn:([1-9][0-9]*)", v.strip(), re.I)
                            if m:
                                iucn.add((int(m[1]), None))
                    env = 0
                    for token in re.split(r"[,;|]", row.get("environment","")):
                        env |= ENV.get(normalized(token), 0)
                    fb = fishbase_code(row) if rank == "species" else None
                    found[i].add((col, next(iter(inat))[0] if len(inat)==1 else None,
                                  next(iter(iucn))[0] if len({t[0] for t in iucn})==1 else None, env or None, fb))
        counts = Counter()
        for i, values in found.items():
            if len(values) != 1:
                counts["ambiguous"] += 1
                continue
            col, inat, iucn, env, fb = next(iter(values))
            taxon = self.taxa[i]
            if taxon.get("col_id") and taxon["col_id"] != col:
                counts["conflicting verified CoL ID"] += 1
                continue
            taxon["col_id"] = col
            if fb and not taxon.get("fb_spec_code"):
                taxon["fb_spec_code"] = fb
            ref = self.ref(i)
            for key, value in (("inat_taxon_id", inat),("iucn_taxon_id",iucn),("environment",env)):
                if value:
                    ref[key] = value
            counts["CoL IDs"] += 1
        self.report["coldp"] = dict(counts)
        self.sources["coldp"] = {"title": "Catalogue of Life XR", "version": "2026-10-16 XR", "doi":"10.48580/dgzlf", "license":"CC BY 4.0", "url":"https://www.checklistbank.org/dataset/316691"}

    def fishbase(self, path):
        """Optional licensed accepted FishBase names + SpecCodes + lineage TSV/CSV."""
        candidates = defaultdict(set)
        with open(path, encoding="utf-8-sig", newline="") as f:
            for raw in csv.DictReader(f,delimiter="\t" if path.suffix.lower()==".tsv" else ","):
                row = {k.lower(): (v or "").strip() for k,v in raw.items() if k}
                name = row.get("accepted_name") or (" ".join((row.get("genus",""), row.get("species",""))))
                row["scientificname"] = name
                code = positive_integer(row.get("speccode") or row.get("fb_spec_code"))
                match = self.match(row,"species")
                if code and match and columns_name(row,"species") == name:
                    candidates[match[0]].add((1 if match[1]=="exact" else 2, (code,name)))
        self.apply_candidates("fishbase", candidates, ("fb_spec_code","fishbase_name"))
        for i,ref in self.refs.items():
            if "fb_spec_code" in ref:
                self.taxa[i]["fb_spec_code"] = ref.pop("fb_spec_code")

    def fishbase_tree(self, path, metadata_path=None):
        """Accepted FishBase names from the CC BY ChecklistBank source 1010.
        This export uses WoRMS identifiers; these are NOT FishBase SpecCodes."""
        if not metadata_path:
            raise ValueError("Supply --fishbase-metadata from ChecklistBank dataset 1010")
        metadata = json.loads(metadata_path.read_text())
        if str(metadata.get("key")) != "1010" or metadata.get("title") != "FishBase" or metadata.get("license","").lower() != "cc by":
            raise ValueError("Expected CC BY metadata for ChecklistBank FishBase source 1010")
        data = json.loads(path.read_text())
        candidates = defaultdict(set)
        def visit(node, lineage):
            rank = node.get("rank", "")
            name = node.get("name", "")
            if rank in ("order", "family"):
                lineage = {**lineage, rank:name}
            if rank == "species" and node.get("status") == "accepted" and node.get("id"):
                row = {"scientificname":name, "kingdom":"Animalia", "phylum":"Chordata", **lineage}
                match = self.match(row,"species")
                if match:
                    i, method = match
                    # 1 means the FishBase binomial is identical to CoL;
                    # retain a separate string only when it differs.
                    source_name = 1 if name == self.taxa[i]["accepted_name"] else name
                    candidates[i].add((1 if method=="exact" else 2,(node["id"],source_name)))
            for child in node.get("children", []):
                visit(child, lineage)
        for node in data:
            visit(node,{})
        for ref in self.refs.values():
            ref.pop("fishbase_name",None)
        self.apply_candidates("fishbase",candidates,("_fishbase_identity","fishbase_name"))
        for ref in self.refs.values():
            ref.pop("_fishbase_identity",None)
        self.sources["fishbase"] = {"title":"FishBase, ChecklistBank dataset 1010",
            "version":metadata.get("version"), "doi":metadata.get("doi") or "10.48580/d37v", "url":"https://www.checklistbank.org/dataset/1010",
            "license":"CC BY 4.0", "note":"Accepted binomials only; source IDs are WoRMS, not SpecCodes."}

    def finish(self):
        rows=[]
        for i,ref in sorted(self.refs.items()):
            values=[ref.get(key) for key in FIELDS]
            while values and values[-1] is None:
                values.pop()
            if any(v is not None for v in values):
                rows.append([i,*values])
        self.data["schema"] = 3
        self.data["references"] = {"fields":FIELDS, "rows":rows}
        self.data["sources"] = self.sources
        self.data["enrichment_report"] = self.report
        return self.data

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--index",type=Path,default=Path("data/fish.json"))
    p.add_argument("--output",type=Path,default=Path("data/fish.json"))
    for arg in ("coldp","inat","iucn","fishbase","fishbase-tree"):
        p.add_argument("--"+arg,type=Path)
    p.add_argument("--fishbase-metadata",type=Path,help="Metadata JSON from ChecklistBank dataset 1010")
    args=p.parse_args()
    join=Joiner(json.loads(args.index.read_text()))
    for arg in ("coldp","fishbase_tree","fishbase","inat","iucn"):
        if (path:=getattr(args,arg)):
            if arg=="fishbase_tree":
                join.fishbase_tree(path,args.fishbase_metadata)
            else:
                getattr(join,arg)(path)
            print(arg, join.report.get("fishbase" if arg=="fishbase_tree" else arg), flush=True)
    data=join.finish()
    tmp=args.output.with_suffix(".tmp")
    tmp.write_text(json.dumps(data,ensure_ascii=False,separators=(",",":"))+"\n")
    tmp.replace(args.output)
    print("Coverage", {k:sum(bool(r.get(k)) for r in join.refs.values()) for k in FIELDS}, flush=True)

if __name__=="__main__":
    main()
