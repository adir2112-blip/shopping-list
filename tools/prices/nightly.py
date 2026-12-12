"""ריצה לילית: מוריד מחירים לכל הסניפים שמשפחות בחרו ומעלה ל-Supabase.
הטוקן נקרא מ-%USERPROFILE%\\.ships-prices\\token (לא בריפו)."""
import sys, os, json, time, urllib.request, urllib.error, datetime, traceback
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pricefiles import fetch_pricefull, fetch_promofull, parse_items, parse_promos
from sources import unpack

URL = 'https://byvirurdinudkelrktna.supabase.co/rest/v1/rpc/'
ANON = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'assets', 'supabase-client.js'), encoding='utf-8').read()
ANON = ANON.split("SUPABASE_ANON_KEY")[1].split("'")[1] if "SUPABASE_ANON_KEY = '" in ANON else ANON.split('SUPABASE_ANON_KEY')[1].split('"')[1]
TOKEN = open(os.path.join(os.path.expanduser('~'), '.ships-prices', 'token'), encoding='utf-8').read().strip()
LOG = os.path.join(os.path.expanduser('~'), '.ships-prices', 'nightly.log')

def rpc(name, body, tries=4):
    for i in range(tries):
        try:
            return _rpc(name, body)
        except urllib.error.HTTPError as e:
            if e.code < 500 or i == tries - 1: raise
            time.sleep(10 * (i + 1))

def _rpc(name, body):
    req = urllib.request.Request(URL + name, data=json.dumps(body).encode(), method='POST',
        headers={'apikey': ANON, 'Authorization': 'Bearer ' + ANON, 'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=120) as r:
        t = r.read().decode()
        return json.loads(t) if t else None

def log(msg):
    line = f"{datetime.datetime.now():%Y-%m-%d %H:%M:%S} {msg}"
    print(line)
    with open(LOG, 'a', encoding='utf-8') as f: f.write(line + '\n')

def main():
    targets = rpc('price_targets', {'p_token': TOKEN})
    log(f"targets: {len(targets)}")
    ok = 0
    for t in targets:
        ch, st = t['chain'], t['store_id']
        try:
            raw = fetch_pricefull(ch, st)
            if not raw: log(f"{ch}:{st} no file"); continue
            items = parse_items(raw)
            slim = [{k: x[k] for k in ('code', 'name', 'price', 'unit_price', 'qty', 'unit')} for x in items]
            n = 0
            for i in range(0, len(slim), 2000):
                n += rpc('ingest_prices', {'p_token': TOKEN, 'p_chain': ch, 'p_store': st,
                                           'p_items': slim[i:i + 2000], 'p_reset': i == 0}) or 0
            log(f"{ch}:{st} {n} prices"); ok += 1
            try:
                praw = fetch_promofull(ch, st)
                if praw:
                    try: praw = unpack(praw)
                    except Exception: pass
                    promos = list(parse_promos(praw, {x['code']: x['price'] for x in items}).values())
                    # קריאה אחת: הפונקציה מאפסת את המבצעים של הסניף לפני העדכון
                    pn = rpc('ingest_promos', {'p_token': TOKEN, 'p_chain': ch, 'p_store': st, 'p_items': promos}) or 0
                    log(f"{ch}:{st} {pn} promos")
            except Exception as e:
                log(f"{ch}:{st} promo ERR {e!r}")
        except Exception as e:
            log(f"{ch}:{st} ERR {e!r}")
        time.sleep(1)
    rpc('refresh_catalog_chains', {'p_token': TOKEN})
    try:
        log(f"price alerts: {rpc('run_price_alerts', {'p_token': TOKEN})}")
    except Exception as e:
        log(f'alerts ERR {e!r}')
    log(f"done {ok}/{len(targets)}")

if __name__ == '__main__':
    try: main()
    except Exception: log("FATAL " + traceback.format_exc())
