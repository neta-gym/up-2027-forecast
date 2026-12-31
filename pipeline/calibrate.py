"""
Measures the model's assumptions against past UP results instead of guessing them.

  python3 pipeline/calibrate.py     -> prints a report, writes pipeline/sources/calibration.json

What it tests
  seat error      how far seats move from where a statewide swing would put them (2017->2022, 2022->2024)
  drift           how much a seat's lean fades by the next election, and what averaging two elections buys
  ally transfer   whether RLD / SBSP voters followed their parties from the SP side to the NDA
  personal vote   how much an MLA who switches sides brings along, and a strong independent or BSP candidate
  bypolls         how much by-elections flatter the ruling side
"""
import json, os, re, math, difflib
import numpy as np

SRC = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'sources')
load = lambda f: json.load(open(os.path.join(SRC, f), encoding='utf-8'))
AC = {int(k): v for k, v in load('acpages.json').items()}
R22 = {x['no']: x for x in load('r2022.json')}
LS = {x['no']: x for x in load('ls2024.json')}
FIX = load('context2026.json')['result_fixes']        # typing errors in the source pages
for f in FIX['2024']: LS[f['no']].update({k: v for k, v in f.items() if k in ('wp', 'rp', 'margin')})

def party(p):
    p = (p or '').lower()
    for k, v in (('bharatiya jan', 'BJP'), ('apna dal (k', 'AD(K)'), ('apna dal', 'AD(S)'), ('samajwadi party', 'SP'), ('bahujan samaj', 'BSP'),
                 ('indian national congress', 'INC'), ('rashtriya lok dal', 'RLD'), ('suheldev', 'SBSP'), ('nishad', 'NISHAD'), ('nirbal', 'NISHAD')):
        if p.startswith(k): return v
    return {'bjp': 'BJP', 'sp': 'SP', 'bsp': 'BSP', 'inc': 'INC'}.get(p, 'OTH')

def box(no, year):
    es = [e for e in AC.get(no, []) if e['year'] == year and not e['bypoll'] and e['cands']]
    return max(es, key=lambda e: len(e['cands']))['cands'] if es else None
for f in FIX['2022']:
    if 'v' in f: next(c for c in box(f['no'], 2022) if party(c['party']) == f['party'])['votes'] = f['v']

def shares(no, year):
    cs = box(no, year)
    tot = sum(c['votes'] or 0 for c in cs) if cs else 0
    if tot < 50000: return None
    d = {}
    for c in cs: d[party(c['party'])] = d.get(party(c['party']), 0) + 100 * (c['votes'] or 0) / tot
    return d, tot

g = lambda d, *k: sum(d.get(x, 0) for x in k)
def swing(X, S, T): return np.maximum(0.2, X + (T - S) * (0.5 + 0.5 * np.minimum(X / S, 3)))
west = {'Saharanpur', 'Shamli', 'Muzaffarnagar', 'Bijnor', 'Moradabad', 'Sambhal', 'Rampur', 'Amroha', 'Meerut', 'Baghpat', 'Ghaziabad', 'Hapur', 'Gautam Buddha Nagar', 'Bulandshahr'}
east = {'Pratapgarh', 'Kaushambi', 'Prayagraj', 'Siddharthnagar', 'Basti', 'Sant Kabir Nagar', 'Maharajganj', 'Gorakhpur', 'Kushinagar', 'Deoria', 'Azamgarh', 'Mau',
        'Ballia', 'Jaunpur', 'Ghazipur', 'Chandauli', 'Varanasi', 'Bhadohi', 'Mirzapur', 'Sonbhadra'}
braj = {'Aligarh', 'Hathras', 'Mathura', 'Agra', 'Firozabad', 'Kasganj', 'Etah', 'Mainpuri'}
out = {}

# ---------------------------------------------------------------- 1. seat error, 2017 -> 2022
rows = []
for no in range(1, 404):
    a, b = shares(no, 2017), shares(no, 2022)
    if not a or not b: continue
    (a, ta), (b, tb) = a, b
    x = (g(a, 'BJP', 'AD(S)', 'NISHAD') + .55 * g(a, 'SBSP'), g(a, 'SP', 'RLD', 'AD(K)') + .8 * g(a, 'INC') + .45 * g(a, 'SBSP'), g(a, 'BSP'))
    y = (g(b, 'BJP', 'AD(S)', 'NISHAD'), g(b, 'SP', 'RLD', 'SBSP', 'AD(K)'), g(b, 'BSP'))
    if min(x[0], x[1], y[0], y[1]) < 3: continue
    rows.append((no, ta, tb, x, y))
X = np.array([r[3] for r in rows]); Y = np.array([r[4] for r in rows]); wa = np.array([r[1] for r in rows]); wb = np.array([r[2] for r in rows])
Sx = (X * wa[:, None]).sum(0) / wa.sum(); Sy = (Y * wb[:, None]).sum(0) / wb.sum()
P = swing(X, Sx, Sy); mp = P[:, 0] - P[:, 1]; my = Y[:, 0] - Y[:, 1]
right = lambda p, y: round(100 * float(((p > 0) == (y > 0)).mean()), 1)
out['seat_2017_2022'] = dict(n=len(rows), sd=round(float((my - mp).std()), 1), right=right(mp, my))

# ---------------------------------------------------------------- 2. seat error, 2022 assembly -> 2024 Lok Sabha segment
NDA24, IND24 = ('BJP', 'RLD', 'AD(S)', 'SBSP'), ('SP', 'INC', 'Trinamool Congress', 'AITC')
seg = []
for no in range(1, 404):
    b = shares(no, 2022)
    if not b: continue
    b = b[0]; l = LS[no]; d = {l['w']: l['wp'], l['r']: l['rp']}
    n24, i24 = g(d, *NDA24), g(d, *IND24)
    if n24 and i24: seg.append(dict(no=no, dist=R22[no]['district'], b=b, n24=n24, i24=i24, bjp=g(b, 'BJP', 'AD(S)', 'NISHAD'), sp=g(b, 'SP', 'INC', 'AD(K)'), ally=g(b, 'RLD', 'SBSP')))
A = np.array([[s['bjp'], s['sp'] + s['ally']] for s in seg]); Z = np.array([[s['n24'], s['i24']] for s in seg])
Q = swing(A, A.mean(0), Z.mean(0)); q = Q[:, 0] - Q[:, 1]; z = Z[:, 0] - Z[:, 1]
out['seat_2022_2024'] = dict(n=len(seg), sd=round(float((z - q).std()), 1), right=right(q, z))

# ---------------------------------------------------------------- 3. drift, and the error to expect when two elections are averaged
i17 = {r[0]: k for k, r in enumerate(rows)}; i24 = {s['no']: k for k, s in enumerate(seg)}; com = [n for n in i17 if n in i24]
v17 = np.array([X[i17[n], 0] - X[i17[n], 1] for n in com]); v22 = np.array([my[i17[n]] for n in com]); v24 = np.array([z[i24[n]] for n in com])
c = lambda a, b: float(np.corrcoef(a, b)[0, 1])
r5, r2, r7 = c(v17, v22), c(v22, v24), c(v17, v24)          # correlation of seat leans 5, 2 and 7 years apart
r3 = r2 - (r2 - r7) / 5                                       # 2024 -> 2027 is 3 years: interpolate
B = np.linalg.solve(np.array([[1, r2], [r2, 1]]), np.array([r5, r3])); R2 = float(B @ np.array([r5, r3])); sd = float(v22.std())
out['drift'] = dict(corr5y=round(r5, 2), corr2y=round(r2, 2), corr7y=round(r7, 2), keep=round(float(B.sum()), 2), seatError=round(sd * math.sqrt(1 - R2), 1), weight2022=round(float(B[0] / B.sum()), 2))

# ---------------------------------------------------------------- 4. did RLD / SBSP voters follow their parties into the NDA?
def transfer(test, ctrl):
    d = np.array([s['n24'] - s['bjp'] for s in test]) - np.mean([s['n24'] - s['bjp'] for s in ctrl]); a = np.mean([s['ally'] for s in test])
    return dict(seats=len(test), pct=round(100 * float(d.mean()) / a), se=round(100 * float(d.std(ddof=1)) / len(d) ** .5 / a))
out['transfer'] = dict(
    RLD=transfer([s for s in seg if g(s['b'], 'RLD') > 15], [s for s in seg if s['ally'] < 2 and s['dist'] in west | braj]),
    SBSP=transfer([s for s in seg if g(s['b'], 'SBSP') > 15], [s for s in seg if s['ally'] < 2 and s['dist'] in east]))
plain = [s for s in seg if s['ally'] < 2]; ch = lambda f: float(np.mean([s['n24'] - s['bjp'] for s in plain if f(s)]))
rest = ch(lambda s: s['dist'] not in west | east | braj)
out['region_shift'] = dict(west=round(ch(lambda s: s['dist'] in west) - rest, 1), east=round(ch(lambda s: s['dist'] in east) - rest, 1))

# ---------------------------------------------------------------- 5. what does an MLA who switches sides bring?
side17 = {'BJP': 'N', 'AD(S)': 'N', 'SBSP': 'N', 'SP': 'S', 'INC': 'S', 'RLD': 'R', 'BSP': 'B'}; side22 = {'BJP': 'N', 'AD(S)': 'N', 'NISHAD': 'N', 'SP': 'S', 'RLD': 'S', 'SBSP': 'S', 'AD(K)': 'S'}
clean = lambda s: re.sub(r'[^a-z]', '', re.sub(r'\b(dr|shri|smt|km|th|thakur|chaudhary|ch|mohd|mohammad|kumar|singh|devi|alias.*)\b\.?', '', (s or '').lower()))
def same(a, b):
    a, b = clean(a), clean(b)
    return min(len(a), len(b)) >= 4 and (difflib.SequenceMatcher(None, a, b).ratio() >= .86 or (min(len(a), len(b)) > 5 and (a in b or b in a)))
res = (my - mp) - np.median(my - mp); gain = []; again = []; fresh = []
for k, r in enumerate(rows):
    w = max(box(r[0], 2017), key=lambda c: c['votes'] or 0); s0 = side17.get(party(w['party']))
    me = [c for c in box(r[0], 2022) if c['votes'] and same(c['name'], w['name'])]
    s1 = side22.get(party(me[0]['party'])) if me else None
    if s1 and s1 != s0: gain.append(res[k] if s1 == 'N' else -res[k])
    elif s0 == 'N': (again if s1 == 'N' else fresh).append(res[k])
gain = np.array(gain)
out['switchers'] = dict(n=len(gain), marginGain=round(float(gain.mean()), 1), se=round(float(gain.std(ddof=1)) / len(gain) ** .5, 1))
out['incumbents'] = dict(stoodAgain=len(again), newFace=len(fresh), diff=round(float(np.mean(again) - np.mean(fresh)), 1))

# ---------------------------------------------------------------- 5b. and a strong independent or BSP candidate who joins the NDA or the SP side?
# their last vote (10% or more) against how much better the new side did here than a statewide swing would have it
camps = {2017: {'BJP': 'N', 'AD(S)': 'N', 'SBSP': 'N', 'SP': 'S', 'INC': 'S'}, 2022: side22}; had = {'BSP': [], 'OTH': []}
for t0, t1 in ((2012, 2017), (2017, 2022)):
    camp = camps[t1]; lead = lambda d: sum(v * {'N': 1, 'S': -1}.get(camp.get(p), 0) for p, v in d.items())
    pairs = [(no, a, b) for no in range(1, 404) for a, b in [(shares(no, t0), shares(no, t1))] if a and b]
    l0, l1 = np.array([lead(a[0]) for _, a, _ in pairs]), np.array([lead(b[0]) for _, _, b in pairs]); slope, const = np.polyfit(l0, l1, 1)
    for (no, a, b), extra in zip(pairs, l1 - slope * l0 - const):
        for old in box(no, t0):
            s0, p = 100 * (old['votes'] or 0) / a[1], party(old['party'])
            if s0 < 10 or p not in had: continue
            for now in box(no, t1):
                s1 = camp.get(party(now['party']))
                if s1 and (now['votes'] or 0) / b[1] > .05 and same(old['name'], now['name']): had[p].append((s0, extra if s1 == 'N' else -extra, no, t1, old['name'], now['name'], now['party']))
def follow(v):
    s, e = np.array([r[0] for r in v]), np.array([r[1] for r in v]); r = float((s * e).sum() / (s * s).sum())
    return dict(n=len(v), follow=round(r, 2), se=round(float(np.sqrt(((e - r * s) ** 2).sum() / (len(v) - 1) / (s * s).sum())), 2))
out['movers'] = {p: follow(v) for p, v in had.items()}

# ---------------------------------------------------------------- 6. bypolls v the average of the 2022 and 2024 votes in the same seat
gap = []
for no, els in AC.items():
    for e in els:
        if e['bypoll'] and (e['year'] or 0) >= 2023 and no in i24 and no != 29:     # Kundarki 2024 (+85 points) is an outlier
            t = {}
            for cd in e['cands']: t[party(cd['party'])] = t.get(party(cd['party']), 0) + (cd['pct'] or 0)
            m = g(t, 'BJP', 'RLD', 'AD(S)', 'NISHAD') - g(t, 'SP', 'INC')
            if no == 136: m = 48 - 40.39                                              # Dadraul: winner's party label missing on the page
            s = seg[i24[no]]; gap.append(m - ((s['bjp'] - s['sp'] - s['ally']) + (s['n24'] - s['i24'])) / 2)
gap = np.array(gap); out['bypolls'] = dict(n=len(gap), bias=round(float(gap.mean()), 1), sd=round(float(gap.std(ddof=1)), 1))

# ---------------------------------------------------------------- 7. BSP vote
sl, ic = np.polyfit(P[:, 2], Y[:, 2], 1); out['bsp'] = dict(keep=round(float(sl), 2), sd=round(float((Y[:, 2] - ic - sl * P[:, 2]).std()), 1), mean=round(float(Y[:, 2].mean()), 1))

# ---------------------------------------------------------------- 8. are the probabilities honest at the settings the model uses?
phi = np.vectorize(lambda t: 0.5 * (1 + math.erf(t / math.sqrt(2))))
def table(m, y, sd):
    p = phi(m / sd); cf = np.where(p > .5, p, 1 - p); ok = (p > .5) == (y > 0)
    return [dict(band=f'{int(lo*100)}–{int(min(hi,1)*100)}%', n=int(k.sum()), said=round(100 * float(cf[k].mean())), got=round(100 * float(ok[k].mean()))) for lo, hi in ((.5, .6), (.6, .8), (.8, .95), (.95, 1.01)) for k in [(cf >= lo) & (cf < hi)] if k.sum()]
mm = mp.mean(); out['honesty'] = dict(old=table(mp, my, 6.7), new=table(mm + .8 * (mp - mm), my, 14))

json.dump(out, open(os.path.join(SRC, 'calibration.json'), 'w'), ensure_ascii=False, indent=1)
for k, v in out.items(): print(k, v)
