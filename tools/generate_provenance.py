"""Generate a provenance manifest from the exact locally compiled index.
Dates not documented in input metadata remain null; do not infer retrieval
dates from filesystem mtimes. Run after building/enriching/extending the index.
"""
import json, hashlib, collections
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
def generate(root=ROOT):
    index=root/"data/fish.json"; raw=index.read_bytes(); data=json.loads(raw)
    refs=data.get("references",{}); fields=refs.get("fields",[])
    counts={field:sum(len(row)>i+1 and row[i+1] is not None for row in refs.get("rows",[])) for i,field in enumerate(fields)}
    sources=data.get("sources",{})
    items=[
      {"key":"col","publisher":"Catalogue of Life","title":"Catalogue of Life, Extended Release","version":data["release"],"dataset":data["dataset"],"doi":data["doi"],"url":"https://www.checklistbank.org/dataset/"+str(data["dataset"]),"license":"CC-BY-4.0","license_url":"https://creativecommons.org/licenses/by/4.0/","credit":"Bánki, O., Roskov, Y., Döring, M., et al. (2026); full creator list in data/source-creators.txt","fields":["accepted_name","rank","parent_id","col_id","aliases","flags","environment"],"transformation":"Extract fish lineages; project order/family/genus/species, normalize names, compact same-rank synonyms and source cross-references.","source_archives":["https://download.checklistbank.org/col/monthly/2026-10-16_xr_txtree.zip","https://download.checklistbank.org/col/monthly/2026-10-16_xr_coldp.zip"]},
      {"key":"fishbase","publisher":"FishBase","fields":["fishbase_name"],"transformation":"Unique accepted-name joins or unambiguous synonym joins with lineage confirmation; source binomial or exact-name marker. WoRMS identifiers are not FishBase SpecCodes.","license_url":"https://creativecommons.org/licenses/by/4.0/","count":counts.get("fishbase_name",0),**sources.get("fishbase",{})},
      {"key":"iucn","publisher":"International Union for Conservation of Nature","fields":["iucn_taxon_id","iucn_assessment_id","iucn_category","iucn_match"],"transformation":"Join GBIF-hosted checklist by explicit identifiers or unambiguous names with lineage checks; retain global assessment category and identifiers, no assessment narratives or maps.","license_url":"https://creativecommons.org/licenses/by/4.0/","count":counts.get("iucn_category",0),**sources.get("iucn",{})},
      {"key":"inat","publisher":"iNaturalist","fields":["inat_taxon_id","inat_match"],"transformation":"Explicit CoL cross-identifiers first, then unique active-name or confirmed synonym joins; factual numeric identifiers only.","count":counts.get("inat_taxon_id",0),**sources.get("inat",{})},
      {"key":"gbif","publisher":"GBIF","title":"GBIF reference links and optional strict taxon ID resolution","url":"https://www.gbif.org/","license":None,"fields":["gbif_backbone_key"],"transformation":"No occurrence records bundled. User-requested strict lookup may query GBIF species match for a missing CoL ID. IUCN source is separately attributed.","count":sum(t.get("gbif_backbone_key") is not None for t in data["taxa"])},
      {"key":"variants","publisher":"Fish Taxonomy Highlighter contributors","title":"Curated historical name and spelling mappings","url":"https://researcharchive.calacademy.org/research/ichthyology/catalog/fishcatmain.asp","license":None,"fields":["spelling-variants.mjs","subgenus-matcher.mjs","tools/verified_links.csv"],"transformation":"Independently curated matching rules, not a redistributed proprietary checklist. See source comments and README."}
    ]
    for item in items:
        item.setdefault("retrieved_at",None)
        if item.get("doi"): item["doi_url"]="https://doi.org/"+item["doi"]
    out={"schema":1,"index":{"path":"data/fish.json","sha256":hashlib.sha256(raw).hexdigest(),"byte_count":len(raw),"taxon_records":len(data["taxa"]),"ranks":dict(collections.Counter(t["rank"] for t in data["taxa"])),"alias_mappings":len(data["aliases"]),"reference_coverage":counts,"scope":data.get("scope"),"enrichment_report":data.get("enrichment_report")},"sources":items,"notes":["Retrieval timestamps absent from the retained release metadata are null; snapshot version is not a download timestamp.","Licenses apply to their respective data, not to the entire mixed index or extension code.","Original raw source archives are not included."]}
    (root/"DATA_SOURCES.json").write_text(json.dumps(out,ensure_ascii=False,indent=2)+"\n")
    return out
if __name__=="__main__": generate()
