import json, tempfile, unittest, sys
from pathlib import Path
from zipfile import ZipFile
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"tools"))
from enrich_index import Joiner

def fixture():
    taxa = [{"accepted_name":"Cyprinodontiformes","rank":"order","parent_id":-1,"flags":0},
            {"accepted_name":"Nothobranchiidae","rank":"family","parent_id":0,"flags":0},
            {"accepted_name":"Nothobranchius","rank":"genus","parent_id":1,"flags":0},
            {"accepted_name":"Nothobranchius attenboroughi","rank":"species","parent_id":2,"flags":0},
            {"accepted_name":"Nothobranchius furzeri","rank":"species","parent_id":2,"flags":0}]
    return {"schema":2,"taxa":taxa,"aliases":[["Oldgenus attenboroughi",3,"synonym"],["Oldgenus conflict",3,"synonym"],["Oldgenus conflict",4,"synonym"]]}

class JoinTests(unittest.TestCase):
    def test_lineage_and_ambiguous_alias(self):
        j=Joiner(fixture())
        row={"scientificname":"Oldgenus attenboroughi", "family":"Nothobranchiidae","order":"Cyprinodontiformes","phylum":"Chordata"}
        self.assertEqual(j.match(row,"species"),(3,"synonym"))
        self.assertIsNone(j.match({**row,"scientificname":"Oldgenus conflict"},"species"))
        self.assertIsNone(j.match({**row,"family":"Poeciliidae"},"species"))
        self.assertIsNone(j.match({**row,"family":""},"species"))
    def test_exact_species_survives_order_reclassification_when_family_matches(self):
        j=Joiner(fixture())
        exact_row={"scientificname":"Nothobranchius attenboroughi","family":"Nothobranchiidae","order":"Perciformes","phylum":"Chordata"}
        self.assertEqual(j.match(exact_row,"species"),(3,"exact"))
        self.assertIsNone(j.match({**exact_row,"family":"Poeciliidae"},"species"))
        syn_row={"scientificname":"Oldgenus attenboroughi","family":"Nothobranchiidae","order":"Perciformes","phylum":"Chordata"}
        self.assertIsNone(j.match(syn_row,"species"))
    def test_source_id_collision_and_compact_output(self):
        j=Joiner(fixture())
        j.apply_candidates("inat",{3:{(1,(7,))},4:{(1,(7,))}},("inat_taxon_id",),"inat_match")
        self.assertEqual(len(j.finish()["references"]["rows"]),0)
        j.apply_candidates("inat",{3:{(1,(8,)),(2,(9,))}},("inat_taxon_id",),"inat_match")
        d=j.finish()
        self.assertEqual(d["references"]["rows"][0][:2],[3,8])
    def test_namespaced_coldp_real_columns(self):
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/"coldp.zip"
            with ZipFile(path,"w") as z:
                z.writestr("metadata.yaml","key: 316691\nversion: 2026-10-16 XR\n")
                z.writestr("NameUsage.tsv","col:ID\tcol:rank\tcol:status\tcol:scientificName\tcol:kingdom\tcol:phylum\tcol:order\tcol:family\tcol:environment\tcol:alternativeID\tcol:sourceID\n"
                "D55JB\tspecies\taccepted\tNothobranchius attenboroughi\tAnimalia\tChordata\tCyprinodontiformes\tNothobranchiidae\tfreshwater,brackish\tinat:1313611,fishbase:12345\t1010\n")
            j=Joiner(fixture());j.coldp(path)
            self.assertEqual(j.taxa[3]["col_id"],"D55JB")
            self.assertEqual(j.taxa[3]["fb_spec_code"],12345)
            self.assertEqual(j.refs[3]["environment"],3)
            self.assertEqual(j.refs[3]["inat_taxon_id"],1313611)
    def test_fishbase_source_metadata_and_tree(self):
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/"fishbase.json"; meta=Path(tmp)/"metadata.json"
            meta.write_text(json.dumps({"key":1010,"title":"FishBase","license":"cc by","version":"test"}))
            path.write_text(json.dumps([{"rank":"order","name":"Cyprinodontiformes","children":[{"rank":"family","name":"Nothobranchiidae","children":[{"rank":"species","name":"Nothobranchius attenboroughi","status":"accepted","id":"urn:lsid:marinespecies.org:taxname:1523835","children":[]}]}]}]))
            j=Joiner(fixture());j.fishbase_tree(path,meta)
            self.assertEqual(j.refs[3]["fishbase_name"],1)
            self.assertNotIn("fb_spec_code",j.taxa[3])
if __name__=="__main__":unittest.main()
