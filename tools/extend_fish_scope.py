#!/usr/bin/env python3
"""Extend the ray-finned index using actual ancestor relationships in the same CoL XR ColDP.
Only compact accepted taxa, same-rank synonyms and source cross-references are bundled.
"""
import argparse
import json
import re
from collections import Counter
from functools import lru_cache
from pathlib import Path
from zipfile import ZipFile
from build_index import DATASET, RANKS, TAXON_ID, scientific_name
from enrich_index import Joiner, namespace_key, scoped_ids, INAT_ID, IUCN_URL, ENV

# Living non-ray-finned lineages (including fossil descendants where catalogued).
# Sarcopterygii itself must not be used: it also leads toward tetrapods.
ROOTS = ("Chondrichthyes", "Dipnoi", "Actinistia", "Myxini", "Petromyzonti")
ACCEPTED = {"accepted", "provisionally accepted"}
FIELDS = ("parentid","status","scientificname","rank","extinct","environment",
          "alternativeid","namealternativeid","link")

def read_chordates(path):
    with ZipFile(path) as z:
        meta=z.read("metadata.yaml").decode("utf-8-sig")
        if not re.search(r'(?m)^key:\s*[\'"]?'+DATASET+r'\b',meta) or "2026-10-16" not in meta:
            raise ValueError("Expected the same Catalogue of Life 2026-10-16 XR release")
        with z.open("NameUsage.tsv") as f:
            header=[namespace_key(v) for v in f.readline().decode("utf-8-sig").rstrip("\r\n").split("\t")]
            cols={k:i for i,k in enumerate(header)}
            rows={}
            for line in f:
                if b"\tChordata\t" not in line or b"\tAnimalia\t" not in line:
                    continue
                parts=line.rstrip(b"\r\n").split(b"\t")
                if len(parts)<=max(cols["phylum"],cols["kingdom"]):continue
                if parts[cols["phylum"]]!=b"Chordata" or parts[cols["kingdom"]]!=b"Animalia":continue
                rows[parts[cols["id"]].decode()]={k:parts[cols[k]].decode("utf-8").strip() for k in FIELDS if k in cols and cols[k]<len(parts)}
            return rows

def extend(data, rows):
    if data["dataset"]!=DATASET or data["release"]!="2026-10-16 XR":
        raise ValueError("Base index must come from 2026-10-16 XR")
    roots={}
    for name in ROOTS:
        ids=[i for i,r in rows.items() if r["scientificname"]==name and r["status"]=="accepted"]
        if len(ids)!=1:raise ValueError(f"Missing or ambiguous scope root {name}: {ids}")
        roots[ids[0]]=name
    if data.get("scope",{}).get("additional_branches"):
        raise ValueError("Start from the ray-finned base index, not an already extended index")
    @lru_cache(None)
    def root(identifier):
        if identifier in roots:return roots[identifier]
        row=rows.get(identifier)
        return root(row["parentid"]) if row and row["parentid"] and row["parentid"]!=identifier else None

    @lru_cache(None)
    def flags(identifier):
        row=rows.get(identifier)
        if not row:return 0
        # A provisional ancestor makes descendants provisional, as in TextTree.
        return (1 if row["status"]=="provisionally accepted" else 0) | (2 if row.get("extinct")=="true" else 0) | (flags(row["parentid"]) if identifier not in roots and row["parentid"]!=identifier else 0)

    taxa=data["taxa"]
    base_count=len(taxa)
    old_ids={r.get("col_id") for r in taxa if r.get("col_id")}
    new_ids={}
    counts={name:Counter() for name in ROOTS}
    refs={int(r[0]):dict(zip(data.get("references",{}).get("fields",[]),r[1:])) for r in data.get("references",{}).get("rows",[])}
    def add(identifier):
        if identifier in new_ids:return new_ids[identifier]
        row=rows.get(identifier)
        if not row or not root(identifier) or row["status"] not in ACCEPTED:
            return -1
        parent=add(row["parentid"]) if row["parentid"]!=identifier else -1
        rank=row["rank"]
        name=scientific_name(row["scientificname"],rank) if rank in RANKS else None
        if not name or not TAXON_ID.fullmatch(identifier):return parent
        if identifier in old_ids:raise ValueError(f"Overlap with ray-finned records: {identifier}")
        while parent>=0 and RANKS.index(taxa[parent]["rank"])>=RANKS.index(rank):
            parent=taxa[parent]["parent_id"]
        index=len(taxa)
        taxa.append(dict(accepted_name=name,rank=rank,parent_id=parent,flags=flags(identifier),
                         col_id=identifier if not flags(identifier)&1 else None,fb_spec_code=None,
                         gbif_backbone_key=None,is_fish=True))
        new_ids[identifier]=index
        counter=counts[root(identifier)];counter["taxa"]+=1
        if rank=="species":counter["species"]+=1
        if flags(identifier)&1:counter["provisional"]+=1
        else:
            ref={}
            inat=scoped_ids(row,INAT_ID)
            if len(inat)==1:ref["inat_taxon_id"]=next(iter(inat))[0]
            iucn=scoped_ids(row,IUCN_URL)
            for field in ("alternativeid","namealternativeid"):
                for value in re.split(r"[,;|]",row.get(field,"")):
                    m=re.fullmatch(r"iucn:([1-9][0-9]*)",value.strip(),re.I)
                    if m:iucn.add((int(m[1]),None))
            ids={v[0] for v in iucn}
            if len(ids)==1:ref["iucn_taxon_id"]=next(iter(ids))
            env=0
            for token in re.split(r"[,;|]",row.get("environment","")):env|=ENV.get(token.strip().lower(),0)
            if env:ref["environment"]=env
            if ref:refs[index]=ref
        return index

    for identifier in sorted(rows):
        row=rows[identifier]
        if row["status"] in ACCEPTED and row["rank"] in RANKS and root(identifier):add(identifier)
    new_aliases=set()
    for identifier,row in rows.items():
        if row["status"]!="synonym" or row["rank"] not in RANKS or not root(identifier):continue
        target=new_ids.get(row["parentid"])
        if target is None or taxa[target]["rank"]!=row["rank"]:continue
        name=scientific_name(row["scientificname"],row["rank"])
        if name and name!=taxa[target]["accepted_name"]:new_aliases.add((name,target,"synonym"))
    branch_by_index={v:root(k) for k,v in new_ids.items()}
    for alias in new_aliases:
        counts[branch_by_index[alias[1]]]["aliases"]+=1
    data["aliases"].extend(sorted(new_aliases))
    data["scope"]={"ray_finned":"Actinopterygii","additional_branches":{name:dict(counts[name]) for name in ROOTS},
                   "base_taxa":base_count}
    data["references"]={"fields":list(data["references"]["fields"]),
                        "rows":[[i,*[ref.get(k) for k in data["references"]["fields"]]] for i,ref in sorted(refs.items())]}
    return data,base_count

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--index",type=Path,required=True)
    p.add_argument("--coldp",type=Path,required=True)
    p.add_argument("--output",type=Path,default=Path("data/fish.json"))
    p.add_argument("--fishbase-tree",type=Path,required=True)
    p.add_argument("--fishbase-metadata",type=Path,required=True)
    p.add_argument("--inat",type=Path,required=True)
    p.add_argument("--iucn",type=Path,required=True)
    a=p.parse_args()
    original=json.loads(a.index.read_text())
    original_refs={r[0]:r for r in original["references"]["rows"]}
    data,base=extend(original,read_chordates(a.coldp))
    print("Scope:",data["scope"],flush=True)
    join=Joiner(data)
    join.fishbase_tree(a.fishbase_tree,a.fishbase_metadata)
    print("FishBase joined",flush=True)
    join.inat(a.inat)
    print("iNaturalist joined",flush=True)
    join.iucn(a.iucn)
    print("IUCN joined",flush=True)
    # Keep every previously enriched record and cross-reference unchanged.
    result=join.finish()
    result["references"]["rows"]=list(original_refs.values())+[r for r in result["references"]["rows"] if r[0]>=base]
    result["enrichment_report"]["scope_extension"]={"base_taxa":base,"added_taxa":len(result["taxa"])-base}
    a.output.write_text(json.dumps(result,ensure_ascii=False,separators=(",",":"))+"\n")
    if a.output.resolve()==(Path(__file__).resolve().parents[1]/"data/fish.json").resolve():
        from generate_provenance import generate
        generate()
    print("Total",len(result["taxa"]),"aliases",len(result["aliases"]),flush=True)
if __name__=="__main__":main()
