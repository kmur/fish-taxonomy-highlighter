import pathlib,sys,tempfile,unittest,zipfile
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/"tools"))
import build_release as release
class ReleaseTests(unittest.TestCase):
    def test_provenance_locales_and_notice_bytes(self):
        self.assertTrue(release.verify()["audit_complete"])
    def test_production_allowlist(self):
        paths={rel for _,rel in release.package_files(True)}
        for name in ("manifest.json","pack-schema.mjs","reference-packs.mjs","pack-manager.mjs","basinmap-bridge.js","basinmap-bridge.mjs","command-palette.mjs","tour.mjs","data/aquarium-aliases.json","data/basinmap-species.json","data/reference-pack-demo.json","data/reference-pack-code-demo.json","REFERENCE_PACKS.md","panel.html","popup.html","toolbar-mode.mjs","background.mjs","SOFTWARE_DEPENDENCIES.json","DATA_SOURCES.json","CITATION.cff","src/i18n/locales/en.json","src/i18n/help-sections.json","vendor/pdf-lib/licenses/pako-1.0.10-Zlib.txt","pdf-engine.mjs","vendor/pdfjs/wasm/openjpeg.wasm","vendor/pdfjs/wasm/jbig2.wasm","vendor/pdfjs/wasm/qcms_bg.wasm","vendor/pdfjs/standard_fonts/LICENSE_FOXIT","vendor/pdfjs/licenses/core-js-3.51.0-MIT.txt"):
            self.assertIn(name,paths)
        for name in ("tools/build_release.py","tests/test_release_011.py","store/en.txt","src/i18n/phrases.tsv","vendor/pdfjs/pdf.sandbox.min.mjs","vendor/pdfjs/wasm/quickjs-eval.wasm","tests/fixtures/pdfjs-jpx-color.pdf"):
            self.assertNotIn(name,paths)
        source={rel for _,rel in release.package_files(False)}
        self.assertIn("tools/build_release.py",source)
        self.assertIn("tests/test_release_011.py",source)
if __name__=="__main__":
    unittest.main()
