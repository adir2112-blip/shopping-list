"""stores.json -> stores_norm.json + stores.sql: עיר תקנית לכל סניף, יש חסד כרשת נפרדת, בלי BE."""
import json, re
Y = json.load(open('yishuvim.json', encoding='utf-8'))['result']['records']
def clean(s): return re.sub(r'\s+', ' ', re.sub(r'[()\-]', ' ', s or '')).strip()
code2name = {}
for r in Y:
    k = list(r.keys()); code = str(r[k[1]]).strip(); name = clean(r[k[2]])
    if code and name and code != '0': code2name[code] = name
names = sorted(set(code2name.values()), key=len, reverse=True)
ALIAS = {'תל אביב': 'תל אביב - יפו', 'תל אביב יפו': 'תל אביב - יפו', 'תל אבית יפה': 'תל אביב - יפו', 'ת"א': 'תל אביב - יפו',
         'פתח תקוה': 'פתח תקווה', 'קרית': 'קריית', 'באר-שבע': 'באר שבע'}
STREET_WORDS = {'שדרות', 'הדר', 'גבעת', 'נווה'}
def find_name(text, is_address=False):
    t = clean(text)
    for a, b in ALIAS.items():
        if a in t and a not in ('קרית',): return b
    for cand in (t, t.replace('קרית ', 'קריית '), t.replace('קריית ', 'קרית ')):
        for n in names:
            if is_address and n in STREET_WORDS: continue
            if len(n) >= 3 and re.search(r'(^|\s)' + re.escape(n) + r'(\s|$)', cand): return n
    return ''
CHAIN_NAMES = {'rami_levy': 'רמי לוי', 'yohananof': 'יוחננוף', 'shufersal': 'שופרסל', 'victory': 'ויקטורי', 'yesh_hesed': 'יש חסד'}
out = []
for s in json.load(open('stores.json', encoding='utf-8')):
    nm = s['name'].strip()
    if s['chain'] == 'shufersal' and re.match(r'^(BE|Be)\b', nm): continue
    if s['chain'] == 'shufersal' and nm.startswith('יש חסד'): s['chain'] = 'yesh_hesed'
    c = s['city'].strip()
    city = code2name.get(c) if c.isdigit() else (find_name(c) or clean(c))
    if not city: city = find_name(nm) or find_name(s['address'], True)
    out.append({'chain': s['chain'], 'store_id': s['store_id'], 'name': nm, 'city': city or '', 'address': s['address'] if s['address'] != 'unknown' else ''})
json.dump(out, open('stores_norm.json', 'w', encoding='utf-8'), ensure_ascii=False)
def q(v): return "'" + v.replace("'", "''") + "'"
rows = ",\n".join(f"({q(x['chain'])},{q(x['store_id'])},{q(x['name'])},{q(x['city'])},{q(x['address'])})" for x in out)
open('stores.sql', 'w', encoding='utf-8').write(
    "insert into stores (chain, store_id, name, city, address) values\n" + rows +
    "\non conflict (chain, store_id) do update set name=excluded.name, city=excluded.city, address=excluded.address, updated_at=now();\n")
import collections
miss = [x for x in out if not x['city']]
rep = [f"total {len(out)} missing city {len(miss)}", str(collections.Counter(x['chain'] for x in out))]
rep += [f"{x['chain']} {x['name']} | {x['address']}" for x in miss[:25]]
rep += ['--sderot'] + [f"{x['chain']} {x['store_id']} {x['name']}" for x in out if x['city'] == 'שדרות']
open('out.txt', 'w', encoding='utf-8').write('\n'.join(rep))
