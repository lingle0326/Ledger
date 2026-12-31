"""Offline structural checks and cross-platform reference cases. Does not compile Swift."""
from pathlib import Path
import json, plistlib, re, struct, sys, unittest
from decimal import Decimal, ROUND_HALF_UP
from datetime import datetime, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
import xml.etree.ElementTree as ET
from simulators import phones

ROOT = Path(__file__).resolve().parents[1]
def read(path):
    return (ROOT/path).read_text(encoding="utf-8")

domain = read("Ledger/Core/Domain.swift")
capture = read("Ledger/Core/Capture.swift")
project = read("Ledger.xcodeproj/project.pbxproj")
def swift_pattern(code, name):
    return re.search('let '+name+r' = #"(.*)"#', code)[1]

class Structure(unittest.TestCase):
    def test_project_graph(self):
        objects = dict(re.findall(r'^  ([0-9A-F]{24}) = (.*);$',project,re.M))
        self.assertGreater(len(objects),45)
        references = set(re.findall(r'\b[A-F0-9]{24}\b',project))
        self.assertEqual(set(objects),references)
        self.assertEqual(project.count("PBXNativeTarget"),3)
        root = re.search("rootObject = ([0-9A-F]+);",project)[1]
        self.assertIn("PBXProject",objects[root])
        scheme = ET.parse(ROOT/"Ledger.xcodeproj/xcshareddata/xcschemes/Ledger.xcscheme")
        self.assertEqual(len(scheme.findall(".//TestableReference")),2)
        for ref in scheme.iter("BuildableReference"):
            obj=objects[ref.attrib["BlueprintIdentifier"]]
            self.assertIn("PBXNativeTarget",obj)
            self.assertIn('"'+ref.attrib["BlueprintName"]+'"',obj)
        for folder,target in [("Ledger","Ledger"),("Tests/Device","LedgerTests"),("Tests/UI","LedgerUITests")]:
            obj=next(v for v in objects.values() if 'isa = "PBXNativeTarget"' in v and 'name = "'+target+'"' in v)
            phases=re.search(r'buildPhases = \((.*?)\)',obj)[1]
            phase_sources = [objects[i] for i in re.findall(r'[0-9A-F]{24}',phases)]
            for path in (ROOT/folder).rglob('*'):
                if path.suffix not in ('.swift','.xcassets','.xcprivacy','.xcstrings'): continue
                relative=path.relative_to(ROOT).as_posix()
                refs=[i for i,v in objects.items() if 'path = "'+relative+'"' in v]
                self.assertEqual(len(refs),1,relative)
                build=next(i for i,v in objects.items() if "fileRef = "+refs[0] in v)
                which="Sources" if path.suffix==".swift" else "Resources"
                self.assertTrue(any(build in phase and "PBX"+which+"BuildPhase" in phase for phase in phase_sources),relative)

    def test_swift_delimiters(self):
        for folder in ['Ledger','Tests']:
            for path in (ROOT/folder).rglob("*.swift"):
                contents=path.read_text(encoding="utf-8")
                # Ignore literal contents, including interpolated strings, for a coarse source check.
                scrub=re.sub(r'#".*?"#|"(?:\\.|[^"\\\n])*"|//[^\n]*','',contents)
                stack=[]
                for char in scrub:
                    if char in "([{": stack.append(char)
                    if char in ")]}":
                        self.assertTrue(stack and stack.pop()=="([{"[")]}".index(char)],str(path))
                self.assertFalse(stack,str(path))

    def test_assets(self):
        plist=plistlib.loads((ROOT/"Ledger/PrivacyInfo.xcprivacy").read_bytes())
        self.assertFalse(plist["NSPrivacyTracking"])
        self.assertEqual(json.loads(read("Ledger/Localizable.xcstrings"))["sourceLanguage"],"en")
        icon=ROOT/"Ledger/Assets.xcassets/AppIcon.appiconset"
        data=json.loads((icon/"Contents.json").read_text())
        png=(icon/data['images'][0]['filename']).read_bytes()
        self.assertEqual(png[:8],b'\x89PNG\r\n\x1a\n')
        self.assertEqual(struct.unpack(">II",png[16:24]),(1024,1024))
        self.assertEqual(png[25],2) # RGB, no alpha

    def test_ci_safeguards(self):
        yaml=read(".github/workflows/ios.yml")
        self.assertNotIn(b"\r",(ROOT/"Scripts/verify-ios.sh").read_bytes())
        self.assertIn('workflow_dispatch:',yaml)
        self.assertIn("contains(github.event.head_commit.message, '[verify-ios]')", yaml)
        self.assertIn('branches: [main]',yaml)
        self.assertIn("contents: read",yaml)
        self.assertNotIn("publishing:",read("codemagic.yaml"))
        self.assertIn('CODE_SIGNING_ALLOWED=NO',read('Scripts/verify-ios.sh'))
        self.assertIn('app_store_connect:',read('Docs/testflight.yaml.example'))
        self.assertIn('submit_to_app_store: false',read('Docs/testflight.yaml.example'))
        app='\n'.join(x.read_text(encoding="utf-8") for x in (ROOT/"Ledger").rglob("*.swift"))
        self.assertNotIn("URLSession",app)
        self.assertNotIn("fatalError(",app)
        self.assertNotIn("try!",app)
        self.assertIn("try context.save()",app)
        self.assertIn("context.rollback()",app)
        self.assertEqual(app.count("openAppWhenRun: Bool = false"),2)

    def test_simulator_selection(self):
        cases={"iOS-17-2":[{"name":"iPhone 15","udid":"old"}],
               "iOS-26-0":[{"name":"iPhone 17 Pro Max","udid":"big"},{"name":"iPhone 17","udid":"small"},
                           {"name":"iPhone SE","udid":"absent","isAvailable":False}],
               "watchOS-26-0":[{"name":"Apple Watch","udid":"watch"}]}
        self.assertEqual(phones(cases),["small","big"])
        self.assertRaises(SystemExit,phones,{})

class ReferenceCases(unittest.TestCase):
    def test_amount_pattern_and_reference_cents(self):
        pattern=swift_pattern(domain,'pattern')
        maximum=int(re.search(r'let limit: Cents = ([0-9_]+)',domain)[1])
        def reference(value):
            match=re.fullmatch(pattern,value.strip().upper())
            if not match:return None
            c=int(match[1].replace(",",""))*100+int((match[2] or "").ljust(2,"0"))
            return c if 0<c<=maximum else None
        for value,cents in {"0.01":1,"0.1":10,"A$1,245.60":124560,"AUD 42":4200,
                            "  5.50 AUD ":550,"$999,999,999.99":99999999999}.items():
            self.assertEqual(reference(value),cents,value)
        for value in ["1e4","USD 1","1,2","$","-1","0.00","0","-0.01","1.001","1,000,000,000","NaN","１２","AUD",""]:
            self.assertIsNone(reference(value),value)
        for cents in range(1,10000):
            self.assertEqual(reference(f"{cents//100}.{cents%100:02d}"),cents)

    def test_rules_from_source(self):
        aliases=dict(re.findall(r'"([^"]+)": "([^"]+)"',capture.split("static let prefix")[0]))
        cats=set(re.findall(r'\.init\(id: "([^"]+)"',domain))
        self.assertEqual(len(cats),12)
        self.assertTrue(set(aliases.values()) <= cats)
        def match(name):
            key=re.sub(r"[^a-z0-9]+"," ",name.lower()).strip()
            key=re.sub(swift_pattern(capture,'prefix'),'',key)
            key=re.sub(swift_pattern(capture,'suffix'),'',key)
            return next((aliases[k] for k in sorted(aliases,key=len,reverse=True) if key==k or key.startswith(k+" ")),None)
        for name,category in {"SQ *Market Lane Coffee 123":"coffee","ALDI 450":"groceries","Coleslaw":None,
                              "Uber Eats Melbourne":"dining","PayPal * UBER":"transport","Spotify":"subscriptions",
                              "Anytime Fitness CBD":"fitness","Woolworths Metro":"groceries","Local":None}.items():
            self.assertEqual(match(name),category,name)

    def test_forecast_reference(self):
        # Independent integer oracle for Swift test fixtures, including tie handling.
        for daily,elapsed,length,fixed,expected in [(10000,10,29,100000,129000),(-49,1,31,0,-49),
                                                    (1,2,31,0,16),(222,28,28,500,722),(0,1,30,500,500)]:
            projected=Decimal(max(0,daily)*(length-elapsed))/elapsed
            self.assertEqual(fixed+daily+int(projected.quantize(1,rounding=ROUND_HALF_UP)),expected)
        self.assertLess(100000*99999999999*31,2**63)

    def test_melbourne_calendar_reference(self):
        try: tz=ZoneInfo("Australia/Melbourne")
        except ZoneInfoNotFoundError: self.skipTest("Install tzdata for DST references")
        for month,day,hours in [(4,5,25),(10,4,23)]:
            first=datetime(2026,month,day,tzinfo=tz).timestamp()
            end=datetime(2026,month,day+1,tzinfo=tz).timestamp()
            self.assertEqual(end-first,hours*3600)
        self.assertEqual(datetime(2026,12,31,13,tzinfo=timezone.utc).astimezone(tz).year,2027)

if __name__=="__main__":
    unittest.main(verbosity=2)
