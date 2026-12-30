"""Builds src/hotel-list.json.gz.b64: where the hotels of some chains are and the address of each hotel's own page.
Data: All the Places (https://www.alltheplaces.xyz), released under CC0. No prices, no personal data.
Usage: python3 -I tools/build-hotel-list.py <folder with {spider}.geojson files> <date of the data, YYYY-MM-DD> <output file>
Only chains whose list held at least 90% of the hotels in our own sample are kept (checked 29 Dec 2026); the others only help to locate cities."""
import base64, collections, gzip, json, math, os, re, statistics, sys, unicodedata

# Left out on purpose: hyatt and radisson_hotels (collected against the site's robots.txt), ihg_hotels (through a proxy). Those hotels are found on Google.
# The city centres in the list of 29 Dec 2026 were still worked out with them.
SPIDERS = {'marriott_hotels': 'marriott', 'wyndham': 'wyndham', 'travelodge_gb': 'travelodge'}
CODE = {'wyndham'} # the hotel's code is not part of these page addresses
PLACES_ONLY = ['hilton', 'best_western', 'accor', 'louvre_hotels', 'barcelo', 'jumeirah', 'motel_one', 'choice_hotels']
NOT_OPEN = re.compile(r'\bopening\b|coming soon|\bnow closed\b|permanently closed', re.I)

def km(a, b):
    r = math.pi / 180; x = (b[1] - a[1]) * r * math.cos((a[0] + b[0]) / 2 * r); y = (b[0] - a[0]) * r
    return 6371 * math.hypot(x, y)
def plain(s): # like plain() in src/match.js
    s = ''.join(c for c in unicodedata.normalize('NFD', str(s).lower()) if not unicodedata.combining(c)).replace("'", '').replace('’', '')
    return ' '.join({'ft': 'fort', 'mt': 'mount'}.get(w, w) for w in re.sub(r'[^a-z0-9]+', ' ', s).split())

def rows(folder, spider):
    path = os.path.join(folder, spider + '.geojson')
    if not os.path.exists(path): return
    for f in json.load(open(path))['features']:
        p = f['properties']; g = f.get('geometry') or {}
        if g.get('type') != 'Point' or p.get('end_date'): continue
        lon, lat = g['coordinates']; name = p.get('name') or p.get('branch')
        if not name or not (-90 <= lat <= 90) or (lat == 0 and lon == 0): continue
        city = p.get('addr:city') or (re.split(r'\s*,\s*', p['address'])[0] if p.get('address') and spider in ('ihg_hotels', 'hilton', 'best_western') else None)
        if p.get('name') and p.get('branch') and p['branch'] not in name: name = f"{name} {p['branch']}" # "Travelodge" + "Inverness"
        yield {'code': p.get('ref'), 'name': re.sub(r'\s+', ' ', name).strip(), 'lat': round(lat, 4), 'lon': round(lon, 4), 'cc': (p.get('addr:country') or p.get('country') or '').lower(), 'city': city, 'url': re.sub(r'(?<!:)//+', '/', p.get('website') or '')}

folder, date, out = sys.argv[1:4]
chains = {}; cities = collections.defaultdict(list)
for spider in [*SPIDERS, *PLACES_ONLY]:
    seen = {}
    for r in rows(folder, spider):
        if r['city'] and r['cc'] and not re.search(r'\d', r['city']): cities[(plain(r['city']), r['cc'])].append((r['lat'], r['lon']))
        if spider in SPIDERS and r['url'].startswith('https://') and not NOT_OPEN.search(r['name']): seen.setdefault(r['url'], [r['name'], r['lat'], r['lon'], r['url'], *([r['code']] if spider in CODE and r['code'] else [])])
    if spider in SPIDERS:
        if len(seen) < 100: sys.exit(f'{spider}: only {len(seen)} hotels, that is not the whole list')
        base = os.path.commonprefix(list(seen)); chains[SPIDERS[spider]] = {'base': base, 'hotels': [[n, a, o, u[len(base):], *code] for n, a, o, u, *code in sorted(seen.values(), key=lambda x: x[3])]}

# City name -> groups of hotels near each other: [country, lat, lon, hotels]
places = collections.defaultdict(list)
for (city, cc), pts in cities.items():
    if len(city) < 2: continue
    groups = []
    for p in pts:
        g = next((g for g in groups if km(g[0], p) < 80), None)
        if g: g.append(p)
        else: groups.append([p])
    for g in groups:
        if len(g) >= 2: places[city].append([cc, round(statistics.median(x[0] for x in g), 3), round(statistics.median(x[1] for x in g), 3), len(g)])
data = {'source': 'All the Places, CC0', 'date': date, 'chains': chains, 'places': {k: sorted(v, key=lambda x: -x[3]) for k, v in sorted(places.items())}}
raw = json.dumps(data, ensure_ascii=False, separators=(',', ':')).encode()
open(out, 'wb').write(base64.b64encode(gzip.compress(raw, 9, mtime=0)))
print({k: len(v['hotels']) for k, v in chains.items()}, len(places), 'places,', len(raw), 'bytes,', os.path.getsize(out), 'packed')
