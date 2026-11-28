"""Offline provenance check for the exact pinned official npm tarballs.

Obtain version metadata and tarballs from the official registry separately;
this helper makes no network requests or archive extractions to disk.
A matching package is evidence, not completion of the codec/rights audit.
"""
from pathlib import Path
import argparse, base64, hashlib, json, tarfile

ROOT = Path(__file__).resolve().parents[1]
PACKAGES = {
    "pdf-lib": ("1.17.1", {
        "package/dist/pdf-lib.min.js": "vendor/pdf-lib/pdf-lib.min.js",
        "package/LICENSE.md": "vendor/pdf-lib/LICENSE.md",
    }),
    "pdfjs-dist": ("6.5.438", {
        "package/legacy/build/pdf.min.mjs": "vendor/pdfjs/pdf.min.mjs",
        "package/legacy/build/pdf.worker.min.mjs": "vendor/pdfjs/pdf.worker.min.mjs",
        "package/LICENSE": "vendor/pdfjs/LICENSE",
    }),
}

def compare(name, metadata_path, archive_path):
    version, files = PACKAGES[name]
    meta = json.loads(metadata_path.read_text())
    expected_url = f"https://registry.npmjs.org/{name}/-/{name}-{version}.tgz"
    if meta.get("name") != name or meta.get("version") != version or meta.get("dist", {}).get("tarball") != expected_url:
        raise ValueError(f"{name}: metadata is not for pinned official registry package")
    raw = archive_path.read_bytes()
    actual_integrity = "sha512-" + base64.b64encode(hashlib.sha512(raw).digest()).decode()
    if actual_integrity not in meta["dist"]["integrity"].split():
        raise ValueError(f"{name}: tarball SHA-512 differs from supplied metadata")
    checks = []
    with tarfile.open(archive_path, "r:gz") as archive:
        files = dict(files)
        if name == "pdfjs-dist":
            for item in archive.getmembers():
                if item.isfile() and (item.name.startswith(("package/cmaps/", "package/standard_fonts/", "package/iccs/")) or
                    (item.name.startswith("package/wasm/") and "quickjs" not in item.name.lower())):
                    files[item.name] = "vendor/pdfjs/" + item.name.removeprefix("package/")
        for member, local in files.items():
            item = archive.getmember(member)
            if not item.isfile():
                raise ValueError(f"{member}: not a regular archive member")
            f = archive.extractfile(item)
            upstream = hashlib.sha256(f.read()).hexdigest()
            shipped = hashlib.sha256((ROOT / local).read_bytes()).hexdigest()
            checks.append({"upstream": member, "local": local, "upstream_sha256": upstream,
                           "local_sha256": shipped, "identical": upstream == shipped})
    return {"package": name, "version": version, "metadata_tarball": expected_url,
            "registry_integrity": actual_integrity, "files": checks}

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("pdf-lib", "pdfjs-dist"):
        parser.add_argument("--" + name, nargs=2, required=True, type=Path,
                            metavar=("OFFICIAL_METADATA_JSON", "OFFICIAL_TARBALL"))
    args = parser.parse_args()
    findings = [compare(name, *getattr(args, name.replace("-", "_"))) for name in PACKAGES]
    print(json.dumps({"packages": findings, "audit_complete": False,
        "note": "Exact byte comparison only; independently review codec, transitive notices, source rights and security before approval."}, indent=2))
    if not all(f["identical"] for p in findings for f in p["files"]):
        raise SystemExit("One or more upstream files differ; review before release.")

if __name__ == "__main__":
    main()
