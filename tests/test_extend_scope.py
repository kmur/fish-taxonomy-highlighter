import sys, unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"tools"))
from extend_fish_scope import ROOTS, extend
class ScopeTest(unittest.TestCase):
    def test_ancestor_scope_and_synonym(self):
        def row(name,rank,parent="",status="accepted",**kwargs):
            return dict(scientificname=name,rank=rank,parentid=parent,status=status,**kwargs)
        roots={f"R{i}":row(name,"class") for i,name in enumerate(ROOTS)}
        roots.update({"ORD1":row("Myliobatiformes","order","R0"),"GEN1":row("Potamotrygon","genus","ORD1"),
                      "SPEC1":row("Potamotrygon motoro","species","GEN1",environment="freshwater",alternativeid="inat:110338"),
                      "SYN1":row("Trygon motoro","species","SPEC1","synonym"),
                      "AMB1":row("Trygon dubious","species","SPEC1","ambiguous synonym"),
                      "TET1":row("Tetrapoda","megaclass"),"TET2":row("Rana temporaria","species","TET1")})
        data={"release":"2026-10-16 XR","dataset":"316691","taxa":[],"aliases":[],"references":{"fields":["inat_taxon_id","environment"],"rows":[]}}
        result,base=extend(data,roots)
        self.assertEqual(base,0)
        self.assertEqual(len(result["taxa"]),3)
        i=next(i for i,r in enumerate(result["taxa"]) if r["col_id"]=="SPEC1")
        self.assertEqual(result["references"]["rows"],[[i,110338,1]])
        self.assertEqual(result["aliases"],[("Trygon motoro",i,"synonym")])
        self.assertEqual(result["taxa"][result["taxa"][i]["parent_id"]]["accepted_name"],"Potamotrygon")
if __name__=="__main__":unittest.main()
