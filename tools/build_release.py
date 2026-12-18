"""Create deterministic source and Chrome Web Store candidate archives.

No network activity. The candidate includes the runtime and complete retained
notices, while excluding build inputs, tests and developer-only files.
"""
from pathlib import Path
import argparse, hashlib, json, re, zipfile

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = json.loads((ROOT / "manifest.json").read_text())
VERSION = MANIFEST["version"]
LOCALES = ("en","es","fr","de","pt_BR","pt_PT","zh_CN","zh_TW","ru")

def verify():
    prov = json.loads((ROOT / "DATA_SOURCES.json").read_text())
    payload = (ROOT / prov["index"]["path"]).read_bytes()
    assert hashlib.sha256(payload).hexdigest() == prov["index"]["sha256"]
    assert len(payload) == prov["index"]["byte_count"]
    vern = prov.get("vernacular")
    if vern:
        v_bytes = (ROOT / vern["path"]).read_bytes()
        assert hashlib.sha256(v_bytes).hexdigest() == vern["sha256"]
        assert len(v_bytes) == vern["byte_count"]
    aq = prov.get("aquarium_aliases")
    if aq:
        aq_bytes = (ROOT / aq["path"]).read_bytes()
        assert hashlib.sha256(aq_bytes).hexdigest() == aq["sha256"]
        assert len(aq_bytes) == aq["byte_count"]
    bm = prov.get("basinmap")
    if bm:
        bm_bytes = (ROOT / bm["path"]).read_bytes()
        assert hashlib.sha256(bm_bytes).hexdigest() == bm["sha256"]
        assert len(bm_bytes) == bm["byte_count"]
    demo = prov["optional_demo_pack"]
    demo_bytes = (ROOT/demo["path"]).read_bytes()
    assert len(demo_bytes) == demo["byte_count"] and hashlib.sha256(demo_bytes).hexdigest() == demo["sha256"]
    sample = json.loads(demo_bytes)
    assert sample["pack_id"] == "local-reference-demo" and sample["record_count"] == demo["record_count"] and demo["enabled_by_default"] is False
    code_demo = prov["optional_code_demo_pack"]
    code_bytes = (ROOT/code_demo["path"]).read_bytes()
    assert len(code_bytes) == code_demo["byte_count"] and hashlib.sha256(code_bytes).hexdigest() == code_demo["sha256"]
    sample = json.loads(code_bytes)
    assert sample["pack_id"] == "local-code-demo" and sample["record_count"] == code_demo["record_count"] and code_demo["enabled_by_default"] is False
    data = json.loads(payload)
    assert len(data["taxa"]) == prov["index"]["taxon_records"]
    assert len(data["aliases"]) == prov["index"]["alias_mappings"]
    inventory = json.loads((ROOT/"SOFTWARE_DEPENDENCIES.json").read_text())
    assert inventory["release"] == VERSION
    actual = {p.relative_to(ROOT).as_posix() for p in (ROOT/"vendor").rglob("*") if p.is_file() and not p.name.startswith(".")}
    assert actual == {a["path"] for a in inventory["artifacts"]}
    for artifact in inventory["artifacts"]:
        p = ROOT / artifact["path"]
        assert p.stat().st_size == artifact["byte_count"]
        assert hashlib.sha256(p.read_bytes()).hexdigest() == artifact["sha256"], p
    for dep in inventory["components"]:
        for notice in dep["notice_paths"]:
            assert (ROOT/notice).is_file(), notice
    baseline = json.loads((ROOT/"src/i18n/locales/en.json").read_text())
    guide = json.loads((ROOT/"src/i18n/help-sections.json").read_text())
    for lang in LOCALES:
        d = json.loads((ROOT/f"src/i18n/locales/{lang}.json").read_text())
        assert d.keys() == baseline.keys(), lang
        for key, value in d.items():
            assert value and sorted(re.findall(r"\{\w+\}",key)) == sorted(re.findall(r"\{\w+\}",value)), (lang,key)
        for section in guide:
            assert section["heading"] in d and all(p in d for p in section["paragraphs"])
        meta = json.loads((ROOT/f"_locales/{lang}/messages.json").read_text())
        assert meta["extName"]["message"] and len(meta["extDescription"]["message"]) <= 132
    assert MANIFEST["offline_enabled"] is True and MANIFEST["default_locale"] == "en"
    assert re.search(r"^version: "+re.escape(VERSION)+r"$",(ROOT/"CITATION.cff").read_text(),re.M)
    assert (ROOT/"LICENSE").read_text().startswith("MIT License")
    assert re.search(r"^license: MIT$",(ROOT/"CITATION.cff").read_text(),re.M)
    assert (ROOT/"DATA-ATTRIBUTION.md").is_file()
    evidence=json.loads((ROOT/"AUDIT_EVIDENCE.json").read_text())
    assert evidence["release"] == VERSION
    assert evidence["audit_complete"] == inventory["audit_complete"]
    if inventory.get("binary_comparison_complete"):
        for package in evidence["official_package_comparison"]:
            for item in package["files"]:
                assert item["identical"]
                assert hashlib.sha256((ROOT/item["local"]).read_bytes()).hexdigest() == item["upstream_sha256"]
    return inventory

def package_files(production):
    runtime_dirs={"data","icons","_locales","vendor"}
    docs={"LICENSE","NOTICE","THIRD_PARTY_NOTICES.md","DATA-ATTRIBUTION.md","AUDIT_EVIDENCE.json","SOFTWARE_DEPENDENCIES.json","DATA_SOURCES.json","CITATION.cff","PRIVACY.md","README.md","CHANGELOG.md","REFERENCE_PACKS.md","REMOTE_PACKS.md","ISSUES.md","ROADMAP.md","QA.md"}
    for p in sorted(ROOT.rglob("*")):
        rel=p.relative_to(ROOT)
        if not p.is_file() or any(x.startswith(".") or x=="__pycache__" for x in rel.parts) or p.suffix in (".pyc",".zip"):
            continue
        # Never bundle an unreviewed user-imported data pack in either ZIP.
        if rel.parts[0]=="data" and rel.as_posix() not in {"data/fish.json","data/vernacular.json","data/aquarium-aliases.json","data/basinmap-species.json","data/source-creators.txt","data/reference-pack-demo.json","data/reference-pack-code-demo.json"}:
            continue
        if production:
            if len(rel.parts)==1:
                include=p.name in docs or p.name=="manifest.json" or p.suffix in (".html",".css",".js",".mjs")
            else:
                include=rel.parts[0] in runtime_dirs or (rel.parts[:2]==("src","i18n") and (p.suffix in (".js",".json")))
            if not include: continue
        yield p,rel.as_posix()

def build(path,production):
    names=[]
    with zipfile.ZipFile(path,"w",compression=zipfile.ZIP_DEFLATED,compresslevel=9) as archive:
        for p,rel in package_files(production):
            name=rel if production else "fish-taxonomy-highlighter/"+rel
            info=zipfile.ZipInfo(name,date_time=(2026,11,26,0,0,0))
            info.compress_type=zipfile.ZIP_DEFLATED
            info.external_attr=0o100644<<16
            archive.writestr(info,p.read_bytes(),compresslevel=9)
            names.append(name)
    with zipfile.ZipFile(path) as z:
        assert z.testzip() is None
        if production:
            assert "manifest.json" in names
            assert "DATA-ATTRIBUTION.md" in names
            assert "AUDIT_EVIDENCE.json" in names
            assert all(not n.startswith(("tools/","tests/","store/","docs/")) for n in names)
            assert "src/i18n/phrases.tsv" not in names
            assert "SOFTWARE_DEPENDENCIES.json" in names
            assert json.loads(z.read("manifest.json"))["version"]==VERSION
    return len(names)

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--output",type=Path,default=ROOT.parent)
    parser.add_argument("--require-audit",action="store_true",help="Fail if upstream binary/codec audit is incomplete")
    args=parser.parse_args()
    inventory=verify()
    if not inventory["audit_complete"]:
        if args.require_audit: raise SystemExit("Public-release audit incomplete; see SOFTWARE_DEPENDENCIES.json")
        print("Building candidates; public-release dependency/safety audit remains open.")
    args.output.mkdir(parents=True,exist_ok=True)
    for production,suffix in [(True,"chrome"),(False,"source")]:
        path=args.output/f"fish-taxonomy-highlighter-{VERSION}-{suffix}.zip"
        count=build(path,production)
        print(f"{path.name}: {count} files, {path.stat().st_size:,} bytes")
if __name__=="__main__":
    main()
