"""בונה stores.json: כל סניפי הרשתות הנבחרות (רשת, מזהה סניף, שם, עיר, כתובת)."""
import sys, json, xml.etree.ElementTree as ET
sys.path.insert(0, '.')
from sources import Cerberus, Shufersal, Laib

CHAINS = {
    "rami_levy": ("רמי לוי", "7290058140886"),
    "yohananof": ("יוחננוף", "7290803800003"),
    "shufersal": ("שופרסל", "7290027600007"),
    "victory":   ("ויקטורי", "7290696200003"),
}

def parse_stores(xml_bytes):
    root = ET.fromstring(xml_bytes)
    out = []
    for el in root.iter():
        kids = {c.tag.split('}')[-1].lower(): (c.text or '').strip() for c in el}
        sid = kids.get('storeid') or kids.get('storeId'.lower())
        if sid and ('storename' in kids or 'city' in kids):
            out.append({"store_id": str(int(sid)) if sid.isdigit() else sid,
                        "name": kids.get('storename', ''), "city": kids.get('city', ''),
                        "address": kids.get('address', ''), "sub_chain": kids.get('subchainname', '')})
    return out

def fetch(chain):
    if chain in ("rami_levy", "yohananof"):
        c = Cerberus({"rami_levy": "RamiLevi", "yohananof": "yohananof"}[chain])
        return c.get(c.latest("Stores"))
    if chain == "shufersal":
        s = Shufersal(); return s.get(s.links(5)[0])
    if chain == "victory":
        l = Laib(CHAINS[chain][1])
        f = max((x for x in l.files() if x.get('fileType', '').lower() in ('stores', 'store', 'storefull')), key=lambda x: x['fileDate'])
        return l.get(f['fileName'])

if __name__ == "__main__":
    allst = []
    for ch, (heb, cid) in CHAINS.items():
        try:
            raw = fetch(ch); st = parse_stores(raw)
            for s in st: s.update(chain=ch, chain_name=heb)
            print(ch, len(st)); allst += st
            if not st: open(f"raw_{ch}.xml", "wb").write(raw[:4000])
        except Exception as e:
            print(ch, "ERR", repr(e))
    json.dump(allst, open("stores.json", "w", encoding="utf-8"), ensure_ascii=False, indent=0)
