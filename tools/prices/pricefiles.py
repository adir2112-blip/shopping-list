"""מוריד קובץ PriceFull העדכני לסניף ומחזיר רשימת פריטים מנורמלים."""
import sys, xml.etree.ElementTree as ET
sys.path.insert(0, '.')
from sources import Cerberus, Shufersal, Laib

CERB_USER = {'rami_levy': 'RamiLevi', 'yohananof': 'yohananof'}
CHAIN_ID = {'rami_levy': '7290058140886', 'yohananof': '7290803800003', 'shufersal': '7290027600007',
            'yesh_hesed': '7290027600007', 'victory': '7290696200003'}

def fetch_pricefull(chain, store_id):
    return fetch_file(chain, store_id, 'PriceFull')

def fetch_promofull(chain, store_id):
    return fetch_file(chain, store_id, 'PromoFull')

def fetch_file(chain, store_id, kind):
    sid = int(store_id)
    if chain in CERB_USER:
        import re
        c = Cerberus(CERB_USER[chain])
        pat = re.compile(rf"^{kind}{CHAIN_ID[chain]}-\d+-{sid:03d}-(\d{{8}}-\d+)")
        names = [(m.group(1), n) for n in c.list(f"{kind}{CHAIN_ID[chain]}") if (m := pat.match(n))]
        return c.get(max(names)[1]) if names else None
    if chain in ('shufersal', 'yesh_hesed'):
        s = Shufersal()
        links = [l for l in s.links(2 if kind == 'PriceFull' else 4, sid) if f"-{sid:03d}-" in l]
        return s.get(sorted(links)[-1]) if links else None
    if chain == 'victory':
        l = Laib(CHAIN_ID[chain])
        fs = [x for x in l.files() if x.get('fileType', '').lower() == kind.lower() and int(x.get('branchNumber', -1)) == sid]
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

def parse_promos(xml_bytes, regular_prices):
    """מבצעים פעילים -> {code: {unit, desc, min, club, end}}.
    regular_prices: {code: מחיר רגיל} לבדיקת סבירות. בלי קופונים ובלי 'מתנה'."""
    import datetime
    root = ET.fromstring(xml_bytes)
    now = datetime.datetime.now()
    best = {}
    for p in root.iter():
        if p.tag.split('}')[-1].lower() != 'promotion':
            continue
        f, codes = {}, []
        for e in p.iter():
            t = e.tag.split('}')[-1]
            if t == 'ItemCode':
                codes.append((e.text or '').strip())
            elif len(e) == 0 and t not in f:
                f[t] = (e.text or '').strip()
        desc = f.get('PromotionDescription', '')
        if f.get('AdditionalIsCoupon') == '1' or any(w in desc for w in ('קופון', 'פיצוי', 'מתנה')):
            continue
        try:
            start = datetime.datetime.fromisoformat(f.get('PromotionStartDateTime', '')[:19])
            end = datetime.datetime.fromisoformat(f.get('PromotionEndDateTime', '')[:19])
            if not (start <= now <= end): continue
        except ValueError:
            continue
        price = _f(f.get('DiscountedPrice'))
        mq = _f(f.get('MinQty')) or 1
        if not price or price <= 0: continue
        unit = price / mq if mq >= 1 else price
        mq = mq if mq >= 1 else 1
        club = not str(f.get('ClubID', '0')).strip().startswith('0')
        for c in codes:
            reg = regular_prices.get(c)
            if not reg or not (reg * 0.3 <= unit < reg * 0.98):
                continue
            cur = best.get(c)
            # מעדיפים מבצע לכולם על פני מבצע מועדון, ואז את הזול
            key = (club, unit)
            if cur is None or key < (cur['club'], cur['unit']):
                best[c] = {'code': c, 'unit': round(unit, 2), 'desc': desc[:80], 'min': mq, 'club': club,
                           'end': end.isoformat()}
    return best
