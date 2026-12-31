"""
UP 2027 seat-by-seat projection model.

Inputs (pipeline/sources/)
  r2022.json           2022 assembly results, winner + runner-up (ECI via Wikipedia)
  acpages.json         full candidate results 2012/2017/2022 + bypolls (Wikipedia constituency pages)
  ls2024.json          2024 Lok Sabha results by assembly segment (ECI Form-20 via Wikipedia)
  winners.json         every winner since 2012, by-elections included (Wikipedia, three pages cross-checked)
  myneta2022.json      2022 winners' affidavits: criminal cases, assets, education (MyNeta / ADR)
  candidates2027.json  candidates named by a party ("announced") or by the press ("reported"), and party in-charges ("incharge"), with sources
  context2026.json     polls, alliances, switches, vacancies, ministers, news - hand-kept, with sources
  calibration.json     written by calibrate.py: how wrong this kind of model has been before

Output (data/): seats.json, summary.json
Run:  python3 pipeline/calibrate.py && python3 pipeline/build_model.py
"""
import json, os, re, difflib, collections
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'pipeline', 'sources')
OUT = os.path.join(ROOT, 'data')
load = lambda f: json.load(open(os.path.join(SRC, f), encoding='utf-8'))

r2022 = {x['no']: x for x in load('r2022.json')}
for no in (106, 192): r2022[no]['name'] += ' (SC)'                # Jalesar and Kaimganj are reserved seats; the source list leaves the tag off
ls24 = {x['no']: x for x in load('ls2024.json')}
acp = {int(k): v for k, v in load('acpages.json').items()}
winners = {int(k): v for k, v in load('winners.json').items()}
ctx = load('context2026.json')
cal = load('calibration.json')

BLOCS = ['NDA', 'INDIA', 'BSP', 'SPM', 'OTH']

# ---------------------------------------------------------------- settings (each one measured in calibrate.py unless marked "judgement")
W22, W24 = 0.5, 0.5                # weight on the 2022 assembly and 2024 Lok Sabha votes (best fit: 0.45 / 0.55)
W22_STAR = 0.65                    # judgement: lean on 2022 where a national leader was on the 2024 ballot
W22_PERSONAL = 0.85                # judgement: seats where a strong independent or small-party candidate of 2022 is standing again
KEEP_LEAN = 0.8                    # a seat's lean relative to the state fades by about a fifth by the next election
KEEP_BSP = 0.75                    # the same for the BSP vote (0.65 from one election; two elections steady it)
ALLY_TRANSFER = sum(t['pct'] * t['seats'] for t in cal['transfer'].values()) / sum(t['seats'] for t in cal['transfer'].values()) / 100   # share of an RLD/SBSP candidate's 2022 vote that followed the party into the NDA
REGION_SHIFT = {'West UP': cal['region_shift']['west'], 'Purvanchal': cal['region_shift']['east']}   # points the RLD / SBSP switch was worth to the NDA across a region
SWITCHER = cal['switchers']['marginGain'] / 2        # points an MLA who changes sides brings along (half the margin gain)
FOLLOW = {p: m['follow'] for p, m in cal['movers'].items()}   # share of a strong BSP / other candidate's last vote that comes along when the NDA or the SP side takes them in
W_BYPOLL, BYPOLL_BIAS = 0.15, cal['bypolls']['bias'] # bypolls flatter the ruling side; take that off before using them
SD_STATE = 8.0                     # judgement: statewide polling miss on the NDA-INDIA lead; the last three averaged 11
SD_REG = 3.0
SD_SEAT = 10.0                     # with the regional swing this gives the 10.3-point seat error measured for a two-election base
SD_BSP_STATE, SD_BSP_SEAT = 2.5, 4.8
SD_SPM_STATE, SD_SPM_SEAT = 1.5, 3.0
SD_OTH_SEAT = 6.0
SPM_SHARE = 3.0                    # judgement: no poll reports the Azad-Owaisi front separately
SPLIT_COST = 2.3                   # points the SP-led side loses if Congress fights alone (SCORE: 39.3% together, 37.0% for the SP alone)
N_SIMS = 20000

# ---------------------------------------------------------------- parties and blocs
PMAP = {
    'bharatiya janata party': 'BJP', 'bjp': 'BJP', 'bharatiya janta party': 'BJP', 'samajwadi party': 'SP', 'sp': 'SP',
    'bahujan samaj party': 'BSP', 'bsp': 'BSP', 'indian national congress': 'INC', 'inc': 'INC', 'rashtriya lok dal': 'RLD', 'rld': 'RLD',
    'apna dal (sonelal)': 'AD(S)', 'ad(s)': 'AD(S)', 'apna dal (soneylal)': 'AD(S)', 'apna dal (kamerawadi)': 'AD(K)', 'ad(k)': 'AD(K)', 'apna dal': 'AD(S)',
    'suheldev bharatiya samaj party': 'SBSP', 'sbsp': 'SBSP', 'nishad party': 'NISHAD', 'nishad': 'NISHAD', 'nirbal indian shoshit hamara aam dal': 'NISHAD',
    'jansatta dal (loktantrik)': 'JD(L)', 'jd(l)': 'JD(L)', 'jsd(l)': 'JD(L)', 'all india majlis-e-ittehadul muslimeen': 'AIMIM', 'aimim': 'AIMIM',
    'azad samaj party (kanshi ram)': 'ASP(KR)', 'aazad samaj party (kanshi ram)': 'ASP(KR)', 'asp(kr)': 'ASP(KR)', 'jan adhikar party': 'JAP', 'jap': 'JAP',
    'nationalist congress party': 'NCP', 'aam aadmi party': 'AAP', 'vikassheel insaan party': 'VIP', 'none of the above': 'NOTA', 'nota': 'NOTA', 'independent': 'IND', 'independent politician': 'IND', 'ind': 'IND',
    'trinamool congress': 'AITC', 'all india trinamool congress': 'AITC', 'janata dal (united)': 'JD(U)', 'jd(u)': 'JD(U)', 'peace party of india': 'PECP', 'peace party (india)': 'PECP',
    'communist party of india (marxist)': 'CPI(M)', 'communist party of india': 'CPI',
}
def norm_party(p):
    k = (p or '').strip().lower().rstrip(' }"|')
    if k in PMAP: return PMAP[k]
    for kk, v in PMAP.items():
        if len(kk) > 5 and k.startswith(kk): return v
    return (p or '').strip() or 'OTH'

BLOC_OF = {'BJP': 'NDA', 'RLD': 'NDA', 'AD(S)': 'NDA', 'SBSP': 'NDA', 'NISHAD': 'NDA', 'SP': 'INDIA', 'INC': 'INDIA', 'AITC': 'INDIA', 'AD(K)': 'INDIA', 'JAP': 'INDIA',
           'NCP': 'INDIA',   # stood once, for the SP-led side, in Anupshahr in 2022
           'BSP': 'BSP', 'ASP(KR)': 'SPM', 'AIMIM': 'SPM'}
bloc_of = lambda p: BLOC_OF.get(p, 'OTH')
key = lambda s: re.sub(r'[^a-z]', '', re.sub(r'\(s[ct]\)', '', (s or '').lower()))

REGION = {}
for rg, ds in {
    'West UP': 'Saharanpur, Shamli, Muzaffarnagar, Bijnor, Moradabad, Sambhal, Rampur, Amroha, Meerut, Baghpat, Ghaziabad, Hapur, Gautam Buddha Nagar, Bulandshahr',
    'Braj': 'Aligarh, Hathras, Mathura, Agra, Firozabad, Kasganj, Etah, Mainpuri',
    'Rohilkhand': 'Budaun, Bareilly, Pilibhit, Shahjahanpur',
    'Awadh': 'Lakhimpur Kheri, Sitapur, Hardoi, Unnao, Lucknow, Raebareli, Amethi, Sultanpur, Barabanki, Ayodhya, Ambedkar Nagar, Bahraich, Shrawasti, Balrampur, Gonda',
    'Kanpur–Doab': 'Farrukhabad, Kannauj, Etawah, Auraiya, Kanpur Dehat, Kanpur Nagar, Fatehpur',
    'Bundelkhand': 'Jalaun, Jhansi, Lalitpur, Hamirpur, Mahoba, Banda, Chitrakoot',
    'Purvanchal': 'Pratapgarh, Kaushambi, Prayagraj, Siddharthnagar, Basti, Sant Kabir Nagar, Maharajganj, Gorakhpur, Kushinagar, Deoria, Azamgarh, Mau, Ballia, Jaunpur, '
                  'Ghazipur, Chandauli, Varanasi, Bhadohi, Mirzapur, Sonbhadra'}.items():
    for d in ds.split(', '): REGION[d] = rg
REGIONS = list(dict.fromkeys(REGION.values()))

# ---------------------------------------------------------------- names
def tidy(n):
    n = re.sub(r'\s*\(.*$|\s*["“”].*$|,\s*politician.*$', '', (n or '').strip().lstrip('|')); n = re.sub(r'^(?:(?:Prof|Dr|Smt|Km|Shri|Ch|Th)\b\.?\s+)+', '', n)
    return ' '.join(w.capitalize() if w.islower() and len(w) > 2 else w for w in n.split())
def tokens(s): return re.findall(r'[a-z]{3,}', re.sub(r'\(.*?\)', ' ', (s or '').lower()))
COMMON = {'singh', 'kumar', 'devi', 'yadav', 'prasad', 'chandra', 'lal', 'ram', 'verma', 'sharma', 'chaudhary', 'choudhary', 'maurya', 'mohammad', 'mohammed', 'mohd', 'khan', 'ali', 'pratap', 'smt', 'shri'}
def same_person(a, b):
    """Strict enough not to confuse two Yadavs, loose enough for Gulab/Gulabo Devi."""
    ta, tb = tokens(a), tokens(b)
    if not ta or not tb: return False
    if ''.join(ta) == ''.join(tb): return True
    if difflib.SequenceMatcher(None, ''.join(ta), ''.join(tb)).ratio() >= 0.84: return True
    ra, rb = [t for t in ta if t not in COMMON], [t for t in tb if t not in COMMON]
    hit = lambda x, ys: any(x == y or (min(len(x), len(y)) >= 5 and difflib.SequenceMatcher(None, x, y).ratio() >= 0.8) for y in ys)
    if ra and rb:
        short, long_ = (ra, rb) if len(ra) <= len(rb) else (rb, ra)
        return all(hit(x, long_) for x in short)
    short, long_ = (ta, tb) if len(ta) <= len(tb) else (tb, ta)
    return len(short) >= 2 and all(hit(x, long_) for x in short)

def exact_person(a, b):
    """Same full name, allowing for spelling: used before striking a name off a list."""
    ta, tb = tokens(a), tokens(b); short, long_ = (ta, tb) if len(ta) <= len(tb) else (tb, ta)
    return bool(ta and tb) and (difflib.SequenceMatcher(None, ''.join(ta), ''.join(tb)).ratio() >= 0.92 or (len(short) >= 2 and set(short) <= set(long_)))

# ---------------------------------------------------------------- reading result boxes
def boxes(no, year, bypoll=False):
    return [e for e in acp.get(no, []) if e['year'] == year and e['cands'] and bool(e['bypoll']) == bypoll]

def cands_from_box(e):
    out = [dict(n=tidy(c['name']), p=norm_party(c['party']), v=c['votes'], pct=c['pct']) for c in e['cands'] if not re.match(r'remainder \d+', c['name'], re.I)]
    tot = sum(c['v'] or 0 for c in out)
    for c in out:
        if c['pct'] is None and c['v'] and tot: c['pct'] = round(100 * c['v'] / tot, 2)
    return sorted([c for c in out if c['pct'] is not None], key=lambda c: -c['pct'])

NAME_FIX = {int(k): v for k, v in ctx['name_fixes'].items()}
def cands_2022(no):
    """Full candidate list from the seat's own page (these add up to the official party totals), with known typing errors corrected."""
    es = boxes(no, 2022); es.sort(key=lambda e: -len(e['cands']))
    if not es: raise SystemExit(f'no 2022 result for seat {no}')
    cs = cands_from_box(es[0])
    for f in ctx['result_fixes']['2022']:
        if f['no'] == no:
            c = next(c for c in cs if c['p'] == f['party'])
            for k in ('v', 'pct'):
                if k in f: c[k] = f[k]
    cs.sort(key=lambda c: -c['pct'])
    if no in NAME_FIX: cs[0] = dict(cs[0], n=NAME_FIX[no])
    return cs

def bypolls(no):
    return sorted([(e['year'], cands_from_box(e)) for y in (2022, 2023, 2024, 2025) for e in boxes(no, y, True)], key=lambda t: -t[0])

# ---------------------------------------------------------------- the two baselines, in today's alliances
def base_2022(cs, region):
    b = dict.fromkeys(BLOCS, 0.0)
    for c in cs:
        s = c['pct'] or 0
        if c['p'] in ('RLD', 'SBSP'): b['NDA'] += ALLY_TRANSFER * s; b['INDIA'] += (1 - ALLY_TRANSFER) * s   # SP allies in 2022, NDA now
        else: b[bloc_of(c['p'])] += s
    sh = min(REGION_SHIFT.get(region, 0), 0.1 * b['INDIA']); b['INDIA'] -= sh; b['NDA'] += sh
    return b

def base_2024(no, spm22):
    s = ls24[no]; b = dict.fromkeys(BLOCS, 0.0); got = set()
    for p, v in ((s['w'], s['wp']), (s['r'], s['rp'])): bl = bloc_of(norm_party(p)); b[bl] += v; got.add(bl)
    rem = max(0.0, 100 - s['wp'] - s['rp'])
    for bl in ('NDA', 'INDIA'):
        if bl not in got: b[bl] += rem * .7; rem *= .3
    if 'BSP' not in got: x = rem * (.6 if 'SPM' in got else .76); b['BSP'] += x; rem -= x     # only the top two are published; .76 matches the BSP's 9.4% statewide
    if 'SPM' not in got: x = min(spm22, rem * .6); b['SPM'] += x; rem -= x
    b['OTH'] += rem
    return b

for f in ctx['result_fixes']['2024']: ls24[f['no']].update({k: v for k, v in f.items() if k in ('wp', 'rp', 'margin')})

seats = []
for no in range(1, 404):
    w = r2022[no]; region = REGION[w['district']]; c22 = cands_2022(no); b22 = base_2022(c22, region)
    seats.append(dict(no=no, name=w['name'], k=key(w['name']), district=w['district'], region=region, pc=ls24[no]['pc'], c22=c22, b22=b22, b24=base_2024(no, b22['SPM']),
                      by=bypolls(no), v22=c22[0]['v'] / (c22[0]['pct'] / 100), v24=ls24[no]['wv'] / (ls24[no]['wp'] / 100)))
BYNO = {s['no']: s for s in seats}

def state_avg(f, wf):
    t = sum(s[wf] for s in seats); return {b: sum(s[f][b] * s[wf] for s in seats) / t for b in BLOCS}
S22, S24 = state_avg('b22', 'v22'), state_avg('b24', 'v24')

# ---------------------------------------------------------------- statewide target: average of the latest poll from each pollster
polls = [p for p in ctx['polls'] if p['vote'].get('NDA') and p['vote'].get('INDIA') and not p.get('skip')]  # skip: shown on the site, not averaged
mean = lambda xs: sum(xs) / len(xs)
POLL = dict(NDA=mean([p['vote']['NDA'] for p in polls]), INDIA=mean([p['vote']['INDIA'] for p in polls]), BSP=mean([p['vote']['BSP'] for p in polls if p['vote'].get('BSP')]))
OTH_T = (S22['OTH'] + S24['OTH']) / 2
spare = (100 - POLL['NDA'] - POLL['INDIA'] - POLL['BSP'] - SPM_SHARE - OTH_T) / 2         # undecided voters: split evenly, so the lead is untouched
TARGET = dict(NDA=POLL['NDA'] + spare, INDIA=POLL['INDIA'] + spare, BSP=POLL['BSP'], SPM=SPM_SHARE, OTH=OTH_T)
LEAD = TARGET['NDA'] - TARGET['INDIA']

def swing_to_target(base, S):
    """Half the change is the same everywhere, half is proportional to the party's strength in the seat."""
    o = {b: max(0.2, base[b] + (TARGET[b] - S[b]) * (0.5 + 0.5 * min(base[b] / S[b], 3))) for b in BLOCS}
    t = sum(o.values()); return {b: o[b] * 100 / t for b in BLOCS}

# ---------------------------------------------------------------- who holds each seat now
index = lambda rows: {key(d['ac']): d for d in rows}
defectors, rebels, vacant = index(ctx['defectors']), index(ctx['rebels_uncertain']), index(ctx['vacant'])
roles = {key(k): v for k, v in ctx['roles'].items()}; override = {key(k): v for k, v in ctx['mla_overrides'].items()}; seat_note = {key(k): v for k, v in ctx['seat_notes'].items()}
names = {s['k'] for s in seats}
for nm, coll in dict(defectors=defectors, rebels=rebels, vacant=vacant, roles=roles, override=override, seat_note=seat_note).items():
    bad = [k for k in coll if k not in names]
    if bad: raise SystemExit(f'context2026.json: no such seat in {nm}: {bad}')

BYPOLL_MLA = {139: ('Aman Giri', 'BJP'), 37: ('Akash Saxena', 'BJP'), 15: ('Madan Bhaiya', 'RLD'), 34: ('Shafeek Ahmed Ansari', 'AD(S)'), 395: ('Rinki Kol', 'AD(S)'),
              136: ('Arvind Kumar Singh', 'BJP'), 173: ('O. P. Srivastava', 'BJP'), 292: ('Rakesh Kumar Yadav', 'SP'), 16: ('Mithlesh Pal', 'RLD'), 29: ('Ramveer Singh', 'BJP'),
              56: ('Sanjeev Sharma', 'BJP'), 71: ('Surender Diler', 'BJP'), 110: ('Tej Pratap Singh Yadav', 'SP'), 213: ('Naseem Solanki', 'SP'), 256: ('Deepak Patel', 'BJP'),
              277: ('Dharmraj Nishad', 'BJP'), 397: ('Suchismita Maurya', 'BJP'), 273: ('Chandrabhanu Paswan', 'BJP'), 354: ('Sudhakar Singh', 'SP'), 403: ('Vijay Singh Gond', 'SP')}

# affidavits are matched by constituency only - never by name - so nobody is shown another MLA's record
AFF_ALIAS = {'dholana': 'dhaulana', 'agracantt': 'agracantonment', 'bangermau': 'bangarmau', 'lucknowcantt': 'lucknowcantonment', 'kanpurcantt': 'kanpurcantonment',
             'madhaugarh': 'madhogarh', 'paniyra': 'paniyara', 'ghazipur': 'ghazipursadar'}
aff = {}
for m in load('myneta2022.json'):
    k = AFF_ALIAS.get(key(m['ac']), key(m['ac'])); aff[k] = m
loose = {k: s for k, s in ((s['k'], s) for s in seats) if k not in aff}
left = [k for k in aff if k not in names]
for k in list(left):                                              # remaining spelling differences, closest match only
    best = difflib.get_close_matches(k, loose, n=1, cutoff=0.72)
    if best: aff[best[0]] = aff.pop(k); loose.pop(best[0])
unmatched = [k for k in aff if k not in names]
if unmatched or loose: print('AFFIDAVITS NOT MATCHED', unmatched, list(loose))

for s in seats:
    no, k, w = s['no'], s['k'], r2022[s['no']]
    s['mla'], s['mla_party'] = BYPOLL_MLA.get(no, (NAME_FIX.get(no, w['winner']), norm_party(w['w_party'])))
    s['mla'] = tidy(s['mla'])
    s['vac'], s['def'], s['reb'] = vacant.get(k), defectors.get(k), rebels.get(k)
    s['party_now'] = 'BJP' if s['def'] else s['mla_party']
    s['bloc'] = override.get(k, {}).get('bloc') or bloc_of(s['party_now'])

cands27 = collections.defaultdict(dict)
for c in load('candidates2027.json'): cands27[c['no']][c['bloc']] = c
def now_with(no, name, was):
    """The 2027 entry of someone who stood in this seat for one side in 2022 and is now named here by another."""
    return next((c for b, c in cands27[no].items() if b != was and exact_person(name, c['name'])), None)
label = lambda p: 'as an independent' if p == 'IND' else 'for the ' + p
def strong_other(s):
    """An independent or small-party candidate who took 20% or more in 2022 and has not joined one of the main sides since."""
    c = next((c for c in s['c22'] if bloc_of(c['p']) == 'OTH' and c['p'] != 'NOTA' and c['pct'] >= 20), None)
    return None if c and now_with(s['no'], c['n'], 'OTH') else c

# ---------------------------------------------------------------- project each seat
STAR_PCS = {'Rae Bareli', 'Varanasi', 'Kannauj', 'Lucknow', 'Nagina'}   # Rahul Gandhi, Narendra Modi, Akhilesh Yadav, Rajnath Singh, Chandrashekhar Azad
def blend(s):
    p22, p24 = swing_to_target(s['b22'], S22), swing_to_target(s['b24'], S24); adj = []; no = s['no']
    big = strong_other(s); standing = cands27[no].get('OTH')
    if big and standing and not (standing['party'] == big['p'] or exact_person(big['n'], standing['name'])): standing = None
    if big and standing: w22 = W22_PERSONAL; p24['OTH'] = p22['OTH']; adj.append(f"{big['n']} took {big['pct']:.0f}% here in 2022 {label(big['p'])} and is standing again: that election counts for {round(100*w22)}%, not {round(100*W22)}%")
    elif s['pc'] in STAR_PCS: w22 = W22_STAR; adj.append(f'A national leader was on the 2024 ballot in {s["pc"]}: that vote counts for 35%, not 50%')
    else: w22 = W22
    return {b: w22 * p22[b] + (1 - w22) * p24[b] for b in BLOCS}, p22, p24, adj, big, standing
# leans fade toward the typical seat, not the average one: the NDA's average is flattered by huge urban margins.
# Checked on past results: this gives 175 NDA seats for 2024 (real 170) and 250 for 2022 (real 247).
typical = float(np.median([q['NDA'] - q['INDIA'] for q in (blend(s)[0] for s in seats)]))
moved = []
for s in seats:
    no = s['no']; q, p22, p24, adj, big, standing = blend(s); s['oth_can_win'] = bool(big)
    both = q['NDA'] + q['INDIA']; raw = q['NDA'] - q['INDIA']; lead = raw if big and standing else typical + KEEP_LEAN * (raw - typical)
    bsp = TARGET['BSP'] + KEEP_BSP * (q['BSP'] - TARGET['BSP']); both += q['BSP'] - bsp
    q.update(NDA=(both + lead) / 2, INDIA=(both - lead) / 2, BSP=bsp)
    recent = next(((y, cs) for y, cs in s['by'] if y >= 2023), None)
    if no == 29: adj.append("The 2024 bypoll is left out: the result was about 85 points away from this seat's other recent votes")
    if recent and no != 29:                                        # Kundarki's 2024 bypoll was 85 points off its usual vote: ignored
        t = collections.defaultdict(float)
        for c in recent[1]: t['NDA' if no == 136 and c is recent[1][0] else bloc_of(c['p'])] += c['pct']
        by_lead = t['NDA'] - t['INDIA'] - BYPOLL_BIAS; cur = q['NDA'] - q['INDIA']; d = W_BYPOLL * (by_lead - cur) / 2
        q['NDA'] += d; q['INDIA'] -= d; adj.append(f'{recent[0]} bypoll: counts for {round(100*W_BYPOLL)}%, after taking off the usual ruling-side advantage')
    if s['def'] and s['def']['carries']:
        q['NDA'] += SWITCHER; q['INDIA'] -= SWITCHER; adj.append(f'Sitting MLA moved from the SP to the BJP: {SWITCHER:.1f} points move with them, the average for past switchers')
    for c in s['c22']:                                             # a strong BSP or independent candidate of 2022 who is now with one of the two main sides
        was = bloc_of(c['p']); now = now_with(no, c['n'], was) if was in ('BSP', 'SPM', 'OTH') and c['p'] != 'NOTA' and c['pct'] >= 10 else None
        if now and now['bloc'] in ('NDA', 'INDIA'):
            f = FOLLOW['BSP' if was == 'BSP' else 'OTH']; q[now['bloc']] += f * c['pct']; q[was] -= f * c['pct']; moved.append(s['name'])
            adj.append(f"{now['name']} took {c['pct']:.0f}% here in 2022 {label(c['p'])} and is now with the {now['party']}: {100*f:.0f}% of that vote moves too, the average in past cases")
    q = {b: max(0.2, v) for b, v in q.items()}; t = sum(q.values())
    s['proj'] = {b: q[b] * 100 / t for b in BLOCS}; s['p22'], s['p24'], s['adj'] = p22, p24, adj

# ---------------------------------------------------------------- simulate
P = np.array([[s['proj'][b] for b in BLOCS] for s in seats]); reg = np.array([REGIONS.index(s['region']) for s in seats]); oth = np.array([float(s['oth_can_win']) for s in seats])
def simulate(P, seed=2027, n_total=N_SIMS, chunk=2000):
    rng = np.random.default_rng(seed); wins = np.zeros((403, 5)); tot = np.zeros((n_total, 5), dtype=int)
    for a in range(0, n_total, chunk):
        n = min(chunk, n_total - a); size = (n, 403)
        m = rng.normal(0, SD_STATE, (n, 1)) + rng.normal(0, SD_REG, (n, len(REGIONS)))[:, reg] + rng.normal(0, SD_SEAT, size)
        bsp = P[:, 2] * rng.normal(0, SD_BSP_STATE, (n, 1)) / TARGET['BSP'] + rng.normal(0, SD_BSP_SEAT, size) * np.sqrt(P[:, 2] / TARGET['BSP'])
        spm = P[:, 3] * rng.normal(0, SD_SPM_STATE, (n, 1)) / SPM_SHARE + rng.normal(0, SD_SPM_SEAT, size) * np.sqrt(P[:, 3] / SPM_SHARE)
        ot = rng.normal(0, SD_OTH_SEAT, size) * oth
        X = np.stack([P[:, 0] + m / 2 - bsp / 2 - .3 * spm - ot / 2, P[:, 1] - m / 2 - bsp / 2 - .7 * spm - ot / 2, P[:, 2] + bsp, P[:, 3] + spm,
                      np.where(oth > 0, P[:, 4] + ot, P[:, 4] * .3)], axis=2)      # scattered "others" cannot win as a group
        win = X.argmax(axis=2)
        for b in range(5): h = win == b; wins[:, b] += h.sum(0); tot[a:a + n, b] = h.sum(1)
    return wins / n_total, tot
prob, tot = simulate(P)

def dist(x): q = lambda p: int(np.percentile(x, p)); return dict(mean=round(float(x.mean()), 1), median=int(np.median(x)), p05=q(5), p95=q(95), p25=q(25), p75=q(75))
def majority(t): a, b = t[:, 0] >= 202, t[:, 1] >= 202; return dict(NDA=round(float(a.mean()), 4), INDIA=round(float(b.mean()), 4), hung=round(float((~a & ~b).mean()), 4))

# how big a statewide lead does each side need? (same seats, no polling error)
def simulate_at(lead, n=600):
    global SD_STATE
    keep, SD_STATE = SD_STATE, 0.0; Q = P.copy(); Q[:, 0] += (lead - LEAD) / 2; Q[:, 1] -= (lead - LEAD) / 2
    t = simulate(Q, seed=2029, n_total=n, chunk=n)[1]; SD_STATE = keep; return t[:, 0].mean(), t[:, 1].mean()
grid = np.arange(-6, 9, 1.0); curve = np.array([simulate_at(x) for x in grid])
cross = lambda y: float(np.interp(0, y, grid))
TIP = dict(level=round(cross(curve[:, 0] - curve[:, 1]), 1), NDA=round(cross(curve[:, 0] - 202), 1), INDIA=round(-cross(202 - curve[:, 1]), 1), atLevelVote={b: round(float(np.interp(0, grid, curve[:, j]))) for j, b in enumerate(('NDA', 'INDIA'))})

# if the SP and Congress fight separately
Ps = P.copy(); Ps[:, 1] = np.maximum(.2, Ps[:, 1] - SPLIT_COST); Ps[:, 4] += P[:, 1] - Ps[:, 1]
_, tot_split = simulate(Ps, seed=2028)

# ---------------------------------------------------------------- candidates
def rating(p, b):
    if p < .6: return 'Toss-up'
    return ('Safe ' if p >= .95 else 'Likely ' if p >= .8 else 'Lean ') + {'OTH': 'Others'}.get(b, b)

INC_PCS = {'Saharanpur', 'Amroha', 'Fatehpur Sikri', 'Ghaziabad', 'Mathura', 'Bulandshahr', 'Sitapur', 'Rae Bareli', 'Amethi', 'Kanpur', 'Jhansi', 'Bansgaon', 'Deoria', 'Barabanki', 'Allahabad', 'Maharajganj', 'Varanasi'}
FIELD = {'NDA': {'BJP', 'AD(S)', 'NISHAD', 'RLD', 'SBSP'}, 'INDIA': {'SP'}, 'BSP': {'BSP'}, 'SPM': {'ASP(KR)', 'AIMIM'}}
gone = {int(k): v for k, v in ctx['not_available'].items()}

OFFER = ctx['seat_offer']; offered, sp_pick = set(OFFER['seats']), set(OFFER['sp_candidate'])
if len(offered) != OFFER['total'] or not sp_pick <= offered: raise SystemExit('context2026.json: seat_offer does not add up')
def with_offer(no, c):
    """The INDIA row in a seat the SP has offered to Congress says so, and links the list."""
    if no not in offered: return c
    line = f"On the SP's {OFFER['when']} list of {len(offered)} seats for Congress" + (", with a candidate the SP would pick" if no in sp_pick else '') + '. No deal has been announced.'
    return dict(c, note=' '.join(x for x in (c.get('note'), line) if x), url=[u for u in (c.get('url'), OFFER['source']) if u])

def candidate(s, b):
    """Best available name for a bloc in a seat, and how firm it is."""
    no = s['no']; c = cands27[no].get(b)
    if c and c['status'] == 'incharge':                               # put in charge of the seat by the party: a likely candidate, not a confirmed one
        two = ' and ' in c['name']; sitting = b == s['bloc'] and not s['vac'] and c['name'] == s['mla']
        note = ('Likely candidates' if two else 'A likely candidate') + ', but the party has not confirmed ' + ('either.' if two else 'it.')
        if b == 'INDIA' and s['pc'] in INC_PCS and no not in offered: note += ' The SP and Congress have not yet divided the seats here.'
        if c.get('note'): note += ' ' + c['note']
        return dict(name=c['name'], party=c['party'], st='incharge', status=('Sitting MLA, and the ' if sitting else 'The ') + f"{c['party']}'s {'joint in-charges' if two else 'in-charge'} here", note=note, url=c['source'], date=c['date'])
    if c: return dict(name=c['name'], party=c['party'], st=c['status'], status={'announced': 'Announced', 'reported': 'Reported, not official'}[c['status']], note=c.get('note'), url=c.get('source'), date=c.get('date'))
    if b == s['bloc'] and not s['vac'] and not (s['def'] and not s['def']['carries']) and s['k'] not in override and not (no == 377):
        return dict(name=s['mla'], party=s['party_now'], st='mla', status='Sitting MLA, ticket not announced')
    default = {'NDA': s['party_now'] if s['bloc'] == 'NDA' else 'BJP', 'INDIA': 'SP / INC' if s['pc'] in INC_PCS or no in offered else 'SP', 'BSP': 'BSP', 'SPM': 'ASP(KR) / AIMIM'}[b]
    tba = dict(name='To be announced', party=default, st='tba', status='No name yet')
    if b in gone.get(no, {}): return dict(tba, note=gone[no][b])
    if s['vac'] and s['bloc'] == b: return tba
    for y, cs in [(y, cs) for y, cs in s['by']] + [(2022, s['c22'])]:   # most recent time this side stood here
        for c in cs:
            if c['n'] and c['p'] in FIELD[b] and not (b == 'NDA' and y == 2022 and c['p'] in ('RLD', 'SBSP')):
                if exact_person(c['n'], s['vac']['last_mla'] if s['vac'] else s['mla']): return tba       # has died, or is the sitting MLA and now on the other side
                if no in (34, 37) and 'azam' in c['n'].lower(): break
                m = now_with(no, c['n'], b)
                if m: return dict(tba, note=f"{y} candidate {c['n']} is now the {m['party']}'s {'in-charge' if m['status'] == 'incharge' else 'candidate'} here")
                return dict(name=c['n'], party=c['p'], st='past', status=f"Stood here in {y}{' bypoll' if cs is not s['c22'] else ''}; no one named for 2027 yet")
    return tba

out = []
for i, s in enumerate(seats):
    no, w, l = s['no'], r2022[s['no']], ls24[s['no']]; pr = {b: round(float(prob[i, j]), 4) for j, b in enumerate(BLOCS)}; top = max(pr, key=pr.get)
    cs = [dict(bloc=b, prob=pr[b], **(with_offer(no, candidate(s, b)) if b == 'INDIA' else candidate(s, b))) for b in ('NDA', 'INDIA', 'BSP', 'SPM')]
    o = cands27[no].get('OTH'); big = strong_other(s)
    if o: cs.append(dict(bloc='OTH', prob=pr['OTH'], name=o['name'], party=o['party'], st='announced', status='Announced', note=o.get('note'), url=o['source'], date=o.get('date')))
    elif big: cs.append(dict(bloc='OTH', prob=pr['OTH'], name=big['n'], party=big['p'], st='past', status='Stood here in 2022; no word yet on 2027'))
    cs = [{k: v for k, v in c.items() if v not in (None, '')} for c in sorted(cs, key=lambda c: -c['prob'])]

    # past winners at this seat, by-elections included
    hist = [(h['y'], tidy(h['n']), h['p'], h['by'], h['aka']) for h in winners[no]] + [(2022, s['c22'][0]['n'], s['c22'][0]['p'], False, [])]
    hist += [(y, c[0]['n'] if no != 136 else 'Arvind Kumar Singh', 'BJP' if no == 136 else c[0]['p'], True, []) for y, c in s['by']]
    hist.sort(key=lambda h: (h[0], h[3]))

    margin = s['c22'][0]['v'] - s['c22'][1]['v']; pct22 = 100 * margin / s['v22']; won = None
    if no in BYPOLL_MLA and s['by']:
        y, c = next((y, c) for y, c in s['by'] if same_person(c[0]['n'], s['mla']) or no in (15, 136, 173)); won = dict(year=y, bypoll=True, pct=round(c[0]['pct'] - c[1]['pct'], 1), votes=(c[0]['v'] - c[1]['v']) if c[0]['v'] and c[1]['v'] else None)
    else: won = dict(year=2022, bypoll=False, pct=round(pct22, 1), votes=margin)
    # which of those elections did the current (or late) MLA win? the one that seated them, plus any other under the same name
    not_same, is_same = ctx['different_people'].get(str(no), []), ctx['same_people'].get(str(no), [])
    mine = [(h[0], h[3]) == (won['year'], won['bypoll']) or (h[1] not in not_same and (h[1] in is_same or any(same_person(n, s['mla']) for n in [h[1]] + h[4]))) for h in hist]
    terms = sum(mine); hist = [(h[0], s['mla'] if k else h[1], h[2], h[3]) for h, k in zip(hist, mine)]
    if not won['bypoll']: s['c22'][0]['n'] = s['mla']
    seg_bloc = bloc_of(norm_party(l['w'])); seg_pct = 100 * l['margin'] / s['v24'] * (1 if seg_bloc == s['bloc'] else -1)
    score = parts = risk = None
    if not s['vac']:
        parts = dict(margin2022=max(0, min(100, won['pct'] * 4)), segment2024=max(0, min(100, 50 + seg_pct * 2.5)) if s['bloc'] in ('NDA', 'INDIA') else 50,
                     trackRecord={1: 40, 2: 70}.get(terms, 100), projection=pr[s['bloc']] * 100)
        score = round(.30 * parts['margin2022'] + .25 * parts['segment2024'] + .15 * parts['trackRecord'] + .30 * parts['projection']); parts = {k: round(v) for k, v in parts.items()}
        if s['party_now'] == 'BJP' and not s['def']:
            r = (seg_bloc != 'NDA') + (won['pct'] < 8) + (pr['NDA'] < .5); risk = 'High' if r >= 2 else 'Medium' if r == 1 else 'Low'
    m = None if no in BYPOLL_MLA or s['vac'] else aff.get(s['k'])
    side22 = override.get(s['k'], {}).get('bloc') or bloc_of(norm_party(w['w_party']))
    note = s['vac']['note'] if s['vac'] else (s['def'] or s['reb'] or override.get(s['k']) or {}).get('note')
    out.append(dict(
        no=no, name=s['name'], district=s['district'], region=s['region'], pc=s['pc'], reserved='SC' if '(SC)' in s['name'] else 'ST' if '(ST)' in s['name'] else '',
        mla=dict(name=s['vac']['last_mla'] if s['vac'] else s['mla'], party2022=s['mla_party'], partyNow=s['party_now'], bloc=s['bloc'],
                 status='vacant' if s['vac'] else 'defected' if s['def'] else 'rebel' if s['reb'] else 'sitting', note=note, role=roles.get(s['k']), terms=terms, won=won,
                 crim=m and m['crim'], edu=m and m['edu'], assets=m and m['assets'], liab=m and m['liab'], myneta=m and m['cid'], score=score, scoreParts=parts, ticketRisk=risk),
        seatNote=seat_note.get(s['k']),
        r2022=dict(turnout=w['turnout'], total=round(s['v22']), margin=margin, marginPct=round(pct22, 2), cands=[dict(n=c['n'], p=c['p'], v=c['v'], pct=c['pct']) for c in s['c22'][:6]]),
        hist=[dict(y=h[0], n=h[1], p=h[2], by=h[3]) for h in hist],
        ls2024=dict(pc=l['pc'], w=norm_party(l['w']), wp=l['wp'], r=norm_party(l['r']), rp=l['rp'], margin=l['margin'], marginPct=round(100 * l['margin'] / s['v24'], 2)),
        bypoll=dict(year=s['by'][0][0], cands=[dict(n=c['n'], p='BJP' if no == 136 and c is s['by'][0][1][0] else c['p'], pct=c['pct']) for c in s['by'][0][1] if c['p'] != 'NOTA'][:4]) if s['by'] else None,
        base=dict(a2022={b: round(v, 1) for b, v in s['p22'].items()}, ls2024={b: round(v, 1) for b, v in s['p24'].items()}),
        proj={b: round(v, 1) for b, v in s['proj'].items()}, prob=pr, lead=top, rating=rating(pr[top], top), flip=None if top == side22 else f'{side22}→{top}', side2022=side22,
        adj=s['adj'], othCan=s['oth_can_win'], cands=cs))

# ---------------------------------------------------------------- one paragraph per seat
NAME = {'NDA': 'the NDA', 'INDIA': 'the INDIA bloc', 'BSP': 'the BSP', 'SPM': 'the Azad–Owaisi front', 'OTH': 'independents and others'}
FULL = {'JD(L)': 'the Jansatta Dal'}; ORD = {2: 'second', 3: 'third', 4: 'fourth', 5: 'fifth'}
num = lambda n: str(n) if n < 1000 else re.sub(r'(?<=\d)(?=(\d\d)+\d$)', ',', str(n))
cap = lambda t: t[0].upper() + t[1:]
pct = lambda x: 'more than 99%' if x >= .995 else 'less than 1%' if x < .005 else f'{round(100 * x)}%'
who = lambda s, b: NAME[b] if b != 'OTH' else next((FULL.get(c['party'], c['name']) for c in s['cands'] if c['bloc'] == 'OTH'), NAME[b])
ROLE = {'Chief Minister': 'the Chief Minister', 'Deputy Chief Minister': 'the Deputy Chief Minister', 'Speaker of the Assembly': 'the Speaker', 'Leader of the Opposition': 'the Leader of the Opposition',
        'State Congress president': 'the state Congress president', 'Cabinet Minister': 'a cabinet minister', 'Cabinet Minister, SBSP chief': 'a cabinet minister and the SBSP chief'}
for s in out:
    m, l, w, t = s['mla'], s['ls2024'], s['mla']['won'], []
    ally = ', then an SP ally,' if m['party2022'] in ('RLD', 'SBSP') and w['year'] == 2022 else ''
    size = f"by {num(w['votes'])} votes ({w['pct']:.1f} points)" if w['votes'] else f"by {w['pct']:.1f} points"
    when = f"the {w['year']} bypoll" if w['bypoll'] else 'in 2022'
    if m['status'] == 'vacant': t.append(f"This seat is vacant. {m['note']} The {m['party2022']} had won {when if w['bypoll'] else 'it in 2022'} {size}.")
    else:
        role = f", {ROLE.get(m['role'], 'a minister of state')}," if m['role'] else ''; again = f", a {ORD[m['terms']]} win here since 2012" if m['terms'] >= 2 else ''
        t.append(f"{m['name']}{role} won {when} for the {m['party2022']}{ally} {size}{again}.")
        if m['note']: t.append(m['note'])
    if s['seatNote']: t.append(s['seatNote'])
    lb = bloc_of(l['w']); lead = f"In the 2024 Lok Sabha vote the {l['w']} led here by {num(l['margin'])} votes"
    if m['status'] == 'vacant' or m['bloc'] not in ('NDA', 'INDIA'): t.append(lead + '.')
    else: t.append(f"{lead}, so {NAME[m['bloc']]} {'stayed ahead' if lb == m['bloc'] else 'trailed'}.")
    if s['name'] in ctx['ls_notes']: t.append(ctx['ls_notes'][s['name']])
    p, q = s['proj'], s['prob']; order = sorted((x for x in BLOCS if x != 'OTH' or s['othCan']), key=lambda x: -q[x]); a, b, c = order[:3]
    if q[c] >= .1: t.append(f"This is a three-way fight. We give {who(s, a)} a {pct(q[a])} chance, {who(s, b)} {pct(q[b])} and {who(s, c)} {pct(q[c])}.")
    elif s['rating'] == 'Toss-up': t.append(f"We project {p[a]:.0f}% of the vote for {who(s, a)} and {p[b]:.0f}% for {who(s, b)}. That is close to a coin-flip: {pct(q[a])} to {pct(q[b])}.")
    else: t.append(f"We project {p[a]:.0f}% of the vote for {who(s, a)} and {p[b]:.0f}% for {who(s, b)}, which gives {who(s, a)} {'an' if str(round(100 * q[a]))[0] == '8' else 'a'} {pct(q[a])} chance of winning.".replace('gives independents and others', 'gives them'))
    s['analysis'] = ' '.join(t)
unused = set(ctx['ls_notes']) - {s['name'] for s in out}
if unused: raise SystemExit(f'context2026.json: no such seat in ls_notes: {unused}')

# ---------------------------------------------------------------- summary
a, b = tot[:, 0] >= 202, tot[:, 1] >= 202
outcome = [[int(((tot[:, 0] == k) & a).sum()), int(((tot[:, 0] == k) & b).sum()), int(((tot[:, 0] == k) & ~a & ~b).sum())] for k in range(404)]
r1 = lambda d, n=2: {k: round(v, n) for k, v in d.items()}
sit = [s['mla'] for s in out if s['mla']['status'] != 'vacant']; crim = [m['crim'] for m in sit if m['crim'] is not None]
summary = dict(
    asOf=ctx['as_of'], previous=ctx['previous'], updates=ctx['updates'], sims=N_SIMS, majority=202, poll=r1(POLL), target=r1(TARGET), polls=ctx['polls'], pollsLeftOut=ctx['polls_left_out'], pollRecord=ctx['poll_record'],
    alliances=ctx['alliances'], keyFacts=ctx['key_facts'], whatsNew=ctx['whats_new'], nextDates=ctx['next_dates'],
    seats={x: dist(tot[:, j]) for j, x in enumerate(BLOCS)}, pMajority=majority(tot), outcomeByNDA=outcome,
    split=dict(cost=SPLIT_COST, pMajority=majority(tot_split), seats={x: dist(tot_split[:, j]) for j, x in enumerate(BLOCS)}),
    baseline=dict(S2022=r1(S22), S2024=r1(S24)), calibration=cal, tip=TIP,
    model=dict(w2022=W22, w2024=W24, wStar=W22_STAR, wPersonal=W22_PERSONAL, wBypoll=W_BYPOLL, keepLean=KEEP_LEAN, keepBsp=KEEP_BSP, transfer=ALLY_TRANSFER, regionShift=REGION_SHIFT, switcher=SWITCHER, follow=FOLLOW, moved=moved,
               sdState=SD_STATE, sdRegion=SD_REG, sdSeat=SD_SEAT, sdBspSeat=SD_BSP_SEAT, sdSpmSeat=SD_SPM_SEAT, sdOthSeat=SD_OTH_SEAT, spmShare=SPM_SHARE, bypollBias=BYPOLL_BIAS, typical=round(typical, 2)),
    ratings=collections.Counter(s['rating'] for s in out), leads=collections.Counter(s['lead'] for s in out), expected={x: round(sum(s['prob'][x] for s in out), 1) for x in BLOCS},
    regions={rg: dict(seats=len(q), exp={x: round(sum(s['prob'][x] for s in q), 1) for x in BLOCS}, won2022={x: sum(s['side2022'] == x for s in q) for x in BLOCS},
                      led2024={x: sum(bloc_of(s['ls2024']['w']) == x for s in q) for x in BLOCS}) for rg in REGIONS for q in [[s for s in out if s['region'] == rg]]},
    named=collections.Counter(c['bloc'] + ':' + c['status'] for v in cands27.values() for c in v.values()),
    mlaStats=dict(sitting=len(sit), withCases=sum(c > 0 for c in crim), analysed=len(crim), crorepati=sum((m['assets'] or 0) >= 1e7 for m in sit), assetsKnown=sum(m['assets'] is not None for m in sit),
                  defected=sum(m['status'] == 'defected' for m in sit), vacant=403 - len(sit), highRisk=sum(m['ticketRisk'] == 'High' for m in sit), bjp=sum(m['ticketRisk'] is not None for m in sit)))
os.makedirs(OUT, exist_ok=True)
json.dump(out, open(os.path.join(OUT, 'seats.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
json.dump(summary, open(os.path.join(OUT, 'summary.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
print('polls', r1(POLL), 'target', r1(TARGET), 'lead %.2f' % LEAD); print('S22', r1(S22), 'S24', r1(S24))
print('median', {b: summary['seats'][b]['median'] for b in BLOCS}, 'expected', summary['expected']); print('half of sims NDA', summary['seats']['NDA']['p25'], '-', summary['seats']['NDA']['p75'], '| 9 in 10', summary['seats']['NDA']['p05'], '-', summary['seats']['NDA']['p95'])
print('majority', summary['pMajority'], '| if SP and INC split', summary['split']['pMajority'], {b: summary['split']['seats'][b]['median'] for b in BLOCS})
print('tipping point', TIP, 'typical seat lead %.2f' % typical); print('ratings', dict(summary['ratings'])); print('leads', dict(summary['leads'])); print('mla', summary['mlaStats']); print('named', dict(summary['named']))
