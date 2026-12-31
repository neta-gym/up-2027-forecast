"""
Every winner since 2012, by-elections included -> pipeline/sources/winners.json

  python3 -I pipeline/scrapers/parse_winners.py LISTS PAGES

LISTS  folder with two raw wikitext files saved from Wikipedia (?action=raw):
         16th_Uttar_Pradesh_Assembly.txt                          member list, elected 2012
         2017_Uttar_Pradesh_Legislative_Assembly_election.txt     results table, 2017
PAGES  folder with the raw wikitext of each constituency page, 1.txt ... 403.txt

Three sources are merged: those lists, the member table on each constituency page and the
result boxes in acpages.json. The 2012 member list sometimes names whoever won a later
by-election, so the constituency page's own table wins when it has one.
"""
import difflib, json, os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__)); SRC = os.path.join(os.path.dirname(HERE), 'sources')
P = {'bharatiya janata party': 'BJP', 'bjp': 'BJP', 'samajwadi party': 'SP', 'sp': 'SP', 'bahujan samaj party': 'BSP', 'bsp': 'BSP', 'indian national congress': 'INC', 'inc': 'INC',
     'rashtriya lok dal': 'RLD', 'rld': 'RLD', 'apna dal (sonelal)': 'AD(S)', 'apna dal (soneylal)': 'AD(S)', 'apna dal': 'AD', 'ad': 'AD', 'suheldev bharatiya samaj party': 'SBSP', 'sbsp': 'SBSP',
     'nishad party': 'NISHAD', 'nirbal indian shoshit hamara aam dal': 'NISHAD', 'independent politician': 'IND', 'independent (politician)': 'IND', 'independent': 'IND', 'ind': 'IND',
     'peace party of india': 'PECP', 'peace party': 'PECP', 'pecp': 'PECP', 'quami ekta dal': 'QED', 'qed': 'QED', 'nationalist congress party': 'NCP', 'ncp': 'NCP',
     'ittehad-e-millat council': 'IEMC', 'ittehad-e-millait council': 'IEMC', 'iemc': 'IEMC', 'all india trinamool congress': 'AITC', 'trinamool congress': 'AITC', 'aitc': 'AITC'}
KNOWN = set(P.values())
# by-elections the pages mention only in passing, and one the page dates a year early (polled 13 February 2016)
EXTRA = [(82, 2012, 'Shyam Sunder Sharma', 'AITC'), (138, 2014, 'Krishna Gopal Patel', 'SP'), (231, 2014, 'Kaptan Singh', 'SP'), (231, 2015, 'Urmila Rajput', 'SP'), (376, 2016, 'Kismatiya', 'SP')]
YEAR_FIX = {(14, 2015): 2016}
FIX_2012 = {231: ('Uma Bharti', 'BJP')}          # the member list has the 2015 by-election winner and the page has no table

def text(c):
    c = re.sub(r'<ref[^>]*/>|<ref.*?</ref>|<!--.*?-->', '', c, flags=re.S)
    m = re.search(r'\{\{(?:full )?party name with colou?r\|([^}|]+)', c, re.I)
    if m: return m.group(1).strip()
    c = re.sub(r'\[\[(?:[^\]|]*\|)?([^\]]*)\]\]', r'\1', c); c = re.sub(r'\{\{[^{}]*\}\}', '', c); c = re.sub(r"'''?|<[^>]+>", ' ', c)
    return re.sub(r'\s+', ' ', c.split('|')[-1]).strip(' "')
party = lambda t: P.get(re.sub(r'\s+', ' ', t or '').strip().lower(), t)
bare = lambda s: re.sub(r'[^a-z]', '', re.sub(r'\b(dr|shri|smt|ch|chaudhary|th|thakur|prof|mohd|mohammad|mohammed|politician)\b\.?', '', (s or '').lower()))
def alike(a, b):
    a, b = bare(a), bare(b); return bool(a and b) and (difflib.SequenceMatcher(None, a, b).ratio() >= .7 or (min(len(a), len(b)) > 4 and (a in b or b in a)))

def lists(folder):
    out = {2012: {}, 2017: {}}
    raw = open(os.path.join(folder, '16th_Uttar_Pradesh_Assembly.txt'), encoding='utf-8').read()
    for row in re.split(r'\n\|-+[^\n]*', raw):
        cells = [text(x) for x in re.split(r'\|\|', row.replace('\n||', '||').replace('\n|', '||').strip().lstrip('|'))]
        if len(cells) < 8: continue
        no = next((int(c) for c in cells[4:] if re.fullmatch(r'\d{1,3}', c) and 1 <= int(c) <= 403), None)
        prt = next((party(c) for c in cells[3:7] if c and party(c) in KNOWN), None)
        if no and prt: out[2012].setdefault(no, (cells[2], prt))
    raw = open(os.path.join(folder, '2017_Uttar_Pradesh_Legislative_Assembly_election.txt'), encoding='utf-8').read()
    raw = raw[raw.index('[[Behat Assembly constituency|Behat]]') - 200:]
    for row in re.split(r'\n\|-+[^\n]*', raw):
        cells = [text(re.sub(r'^\|\s*(?:(?:style|bgcolor|rowspan|colspan|align)=[^|]*\|)?', '', l)) for l in row.strip().split('\n') if l.startswith('|')]
        while cells and not re.fullmatch(r'\d{1,3}', cells[0]): cells = cells[1:]
        if len(cells) >= 4 and party(cells[3]) in KNOWN: out[2017].setdefault(int(cells[0]), (cells[2], party(cells[3])))
    return out

def table(txt):
    """Rows of the member table: (year, name, party, by-election?), following rowspans."""
    m = re.search(r'!\s*(?:Member|Name|MLA|Winner)[^\n]*', txt)
    if not m: return []
    s, e = txt.rfind('{|', 0, m.start()), txt.find('\n|}', m.start()); body = re.sub(r'<ref[^>]*/>|<ref.*?</ref>', '', txt[s:e], flags=re.S)
    out, span = [], {}
    for r in re.split(r'\n\|-[^\n]*', body)[1:]:
        cells = []
        for l in r.split('\n'):
            if l.startswith('|') and not l.startswith(('|}', '|+')): cells += l[1:].split('||')
            elif cells and l.strip(): cells[-1] += ' ' + l
        got = []
        for c in cells:
            rs = re.search(r'rowspan\s*=\s*"?\s*(\d+)', c)
            got.append((int(rs.group(1)) if rs else 1, re.sub(r'^\s*(?:(?:rowspan|colspan|style|align|bgcolor|class|width)\s*=\s*(?:"[^"]*"|\'[^\']*\'|[^\s|]+)\s*)+\|?', '', c)))
        cur, k = {}, 0
        for col in (0, 1):
            if span.get(col, (0,))[0] > 0: n, v = span[col]; span[col] = (n - 1, v); cur[col] = v
            elif k < len(got): n, v = got[k]; k += 1; cur[col] = v; span[col] = (n - 1, v)
            if col == 0 and k < len(got) and re.fullmatch(r'\d+(?:st|nd|rd|th) (?:Assembly|Vidhan Sabha)', text(got[k][1])): k += 1   # some tables number the assembly in a second column
        if span.get(2, (0,))[0] > 0: n, v = span[2]; span[2] = (n - 1, v); cur[2] = v
        else:
            v, n = next(((text(b), nn) for nn, b in got[k:] if party(text(b)) in KNOWN), ('', 1)); n = max([n] + [nn for nn, b in got[k:] if v]); cur[2] = v; span[2] = (n - 1, v)
        y = re.search(r'\b(20[12]\d)\b', text(cur.get(0) or ''))
        if y and text(cur.get(1) or ''): out.append((int(y.group(1)), text(cur[1]), party(cur[2]), bool(re.search(r'\^|by-?\s?election|bye|bypoll|\*|efn', cur[0], re.I))))
    return out

def build(folder, pages):
    L = lists(folder); A = {int(k): v for k, v in json.load(open(os.path.join(SRC, 'acpages.json'), encoding='utf-8')).items()}; W = {}
    for no in range(1, 404):
        f = os.path.join(pages, f'{no}.txt'); T = table(open(f, encoding='utf-8').read()) if os.path.exists(f) else []; W[no] = []
        box = {(e['year'], bool(e['bypoll'])): (e['cands'][0]['name'], party(e['cands'][0]['party'])) for e in A.get(no, []) if e['cands'] and e['year']}
        for y in (2012, 2017):
            src = [x for x in (next(((n, p) for yy, n, p, by in T if yy == y and not by), None), L[y].get(no), box.get((y, False))) if x]
            if y == 2017: src = [x for x in (L[y].get(no),) if x] + src
            if y == 2012 and no in FIX_2012: src = [FIX_2012[no]]
            if not src: continue
            n, p = src[0]; same = [x for x in src if alike(x[0], n)]; p = next((x[1] for x in ([L[y].get(no)] if L[y].get(no) and alike(L[y][no][0], n) else []) + same if x[1] in KNOWN), p)
            W[no].append(dict(y=y, n=n, p=p, by=False, aka=sorted({x[0] for x in same} - {n})))
        by = {}
        for y, n, p in [(y, *v) for (y, b), v in box.items() if b] + [(y, n, p) for y, n, p, b in T if b or y not in (2012, 2017, 2022, 2027)] + [(y, n, p) for s, y, n, p in EXTRA if s == no]:
            y = YEAR_FIX.get((no, y), y)
            if 2012 <= y <= 2021: by.setdefault(y, (n, p))
        W[no] += [dict(y=y, n=n, p=p, by=True, aka=[]) for y, (n, p) in by.items()]; W[no].sort(key=lambda w: (w['y'], w['by']))
    return W

if __name__ == '__main__':
    W = build(sys.argv[1], sys.argv[2])
    for y in (2012, 2017): print(y, 'missing', [n for n in W if not any(w['y'] == y and not w['by'] for w in W[n])], 'odd party', [(n, w) for n in W for w in W[n] if w['y'] == y and not w['by'] and w['p'] not in KNOWN])
    print('by-elections 2012-2021:', sum(w['by'] for v in W.values() for w in v))
    tally = {y: {} for y in (2012, 2017)}
    for v in W.values():
        for w in v:
            if not w['by']: tally[w['y']][w['p']] = tally[w['y']].get(w['p'], 0) + 1
    print(tally)
    json.dump(W, open(os.path.join(SRC, 'winners.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
