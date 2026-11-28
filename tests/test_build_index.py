import sys
import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
from build_index import attach_ids, fishbase_code

class ColDPTests(unittest.TestCase):
    def test_name_usage_and_historical(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "coldp.zip"
            with ZipFile(path, "w") as archive:
                archive.writestr("metadata.yaml", "key: 316691\nversion: 2026-10-16 XR\n")
                archive.writestr("NameUsage.tsv",
                    "ID\trank\tscientificName\tstatus\tparentID\tsourceID\tsourceTaxonID\talternativeID\n"
                    "GG1\tgenus\tFundulopanchax\taccepted\t\t\t\t\n"
                    "6J3B9\tspecies\tFundulopanchax gardneri\taccepted\tGG1\t500\t12345\t\n"
                    "OLD1\tspecies\tAphyosemion gardneri\thistorical_superseded\t6J3B9\t500\t99999\t\n")
            records, aliases = attach_ids([["Fundulopanchax",2,-1,0],["Fundulopanchax gardneri",3,0,0]],path,None,fishbase_source_ids=["500"])
            self.assertEqual(records[1]["col_id"],"6J3B9")
            self.assertEqual(records[1]["fb_spec_code"],12345)
            self.assertIsNone(records[0]["fb_spec_code"])
            self.assertEqual(aliases[("Aphyosemion gardneri",1)],"historical_superseded")

    def test_separate_tables_and_binomial_join(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "coldp.zip"
            join = Path(tmp) / "fishbase.csv"
            join.write_text("genus,species,SpecCode\nPoecilia,reticulata,456\n")
            with ZipFile(path, "w") as archive:
                archive.writestr("metadata.yaml", "key: 316691\nversion: 2026-10-16 XR\n")
                archive.writestr("Name.tsv","ID\trank\tscientificName\nN1\tspecies\tPoecilia reticulata\n")
                archive.writestr("Taxon.tsv","ID\tnameID\tsourceID\n4KSF6\tN1\t500\n")
            records, _ = attach_ids([["Poecilia reticulata",3,-1,0]],path,None,join,["500"])
            self.assertEqual(records[0]["col_id"],"4KSF6")
            self.assertEqual(records[0]["fb_spec_code"],456)

    def test_source_dataset_key_is_not_spec_code(self):
        self.assertIsNone(fishbase_code({"sourceid":"500"},["500"]))
        self.assertIsNone(fishbase_code({"sourceid":"500"}))
        self.assertEqual(fishbase_code({"sourceid":"500","sourcetaxonid":"42"},["500"]),42)
        self.assertEqual(fishbase_code({"sourcedataset":"FishBase","sourceid":"42"},["500"]),42)
        self.assertEqual(fishbase_code({"alternativeid":"fishbase:12345"}),12345)

if __name__ == "__main__":
    unittest.main()
