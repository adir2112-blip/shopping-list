"""מוריד קובץ PriceFull העדכני לסניף ומחזיר רשימת פריטים מנורמלים."""
import sys, xml.etree.ElementTree as ET
sys.path.insert(0, '.')
from sources import Cerberus, Shufersal, Laib

CERB_USER = {'rami_levy': 'RamiLevi', 'yohananof': 'yohananof'}
CHAIN_ID = {'rami_levy': '7290058140886', 'yohananof': '7290803800003', 'shufersal': '7290027600007',
            'yesh_hesed': '7290027600007', 'victory': '7290696200003'}

def fetch_pricefull(chain, store_id):
    sid = int(store_id)
    if chain in CERB_USER:
        import re
        c = Cerberus(CERB_USER[chain])
        pat = re.compile(rf"^PriceFull{CHAIN_ID[chain]}-\d+-{sid:03d}-(\d{{8}}-\d+)")
        names = [(m.group(1), n) for n in c.list(f"PriceFull{CHAIN_ID[chain]}") if (m := pat.match(n))]
        return c.get(max(names)[1]) if names else None
    if chain in ('shufersal', 'yesh_hesed'):
        s = Shufersal()
        links = [l for l in s.links(2, sid) if f"-{sid:03d}-" in l]
        return s.get(sorted(links)[-1]) if links else None
    if chain == 'victory':
        l = Laib(CHAIN_ID[chain])
        fs = [x for x in l.files() if x.get('fileType', '').lower() == 'pricefull' and int(x.get('branchNumber', -1)) == sid]
        if not fs: return None
        return l.get(max(fs, key=lambda x: x['fileDate'])['fileName'])

def _f(v):
    try: return float(v)
    except (TypeError, ValueError): return None

def parse_items(xml_bytes):
    root = ET.fromstring(xml_bytes)
    out = []
    for el in root.iter():
        k = {c.tag.split('}')[-1].lower(): (c.text or '').strip() for c in el}
        if 'itemcode' in k and 'itemprice' in k:
            price = _f(k.get('itemprice'))
            if not price: continue
            out.append({
                'code': k['itemcode'].lstrip('0') or '0',
                'name': k.get('itemname') or k.get('itemnm') or '',
                'brand': k.get('manufacturername', ''),
                'qty': k.get('quantity', ''), 'unit': k.get('unitqty', '') or k.get('unitofmeasure', ''),
                'weighted': k.get('bisweighted', '0') in ('1', 'true'),
                'price': price, 'unit_price': _f(k.get('unitofmeasureprice')),
                'internal': k.get('itemtype', '1') == '0',
            })
    return out

if __name__ == '__main__':
    import time, json
    rep = []
    for ch, sid in [('rami_levy', 70), ('yohananof', 51), ('shufersal', 163), ('yesh_hesed', 766), ('victory', 3)]:
        t = time.time()
        try:
            raw = fetch_pricefull(ch, sid)
            items = parse_items(raw) if raw else []
            rep.append(f"{ch} {sid}: {len(raw or b'')//1024}KB, {len(items)} items, {time.time()-t:.0f}s; sample {json.dumps(items[:2], ensure_ascii=False)}")
            json.dump(items, open(f"items_{ch}_{sid}.json", 'w', encoding='utf-8'), ensure_ascii=False)
        except Exception as e:
            rep.append(f"{ch} {sid}: ERR {e!r}")
    open('out.txt', 'w', encoding='utf-8').write('\n'.join(rep))
