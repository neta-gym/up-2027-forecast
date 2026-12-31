/* UP 2027 Forecast — static single-page app. No build step, no dependencies. */
(function () {
  'use strict';

  // ------------------------------------------------------------------ constants
  const C = { NDA: '#D9711A', INDIA: '#13906F', BSP: '#2D55B5', SPM: '#C23B7A', OTH: '#8B9099' };
  const BL = { NDA: 'NDA', INDIA: 'INDIA', BSP: 'BSP', SPM: 'Azad–Owaisi', OTH: 'Others' };
  const BL_LONG = { NDA: 'NDA (BJP+)', INDIA: 'INDIA (SP+INC)', BSP: 'BSP', SPM: 'Azad–Owaisi front (ASP+AIMIM)', OTH: 'Others / independents' };
  const BLOCS = ['NDA', 'INDIA', 'BSP', 'SPM', 'OTH'];
  const PARTY_BLOC = { 'Apni Janata Party': 'INDIA', BJP: 'NDA', RLD: 'NDA', 'AD(S)': 'NDA', SBSP: 'NDA', NISHAD: 'NDA', SP: 'INDIA', INC: 'INDIA', AITC: 'INDIA', 'AD(K)': 'INDIA', JAP: 'INDIA', 'SP / INC': 'INDIA', BSP: 'BSP', 'ASP(KR)': 'SPM', AIMIM: 'SPM', 'ASP(KR) / AIMIM': 'SPM' };
  const P2022 = { BJP: 'NDA', 'AD(S)': 'NDA', NISHAD: 'NDA', SP: 'INDIA', RLD: 'INDIA', SBSP: 'INDIA' }; // 2022 alliances
  const RATING_ORDER = ['Safe NDA', 'Likely NDA', 'Lean NDA', 'Toss-up', 'Lean INDIA', 'Likely INDIA', 'Safe INDIA', 'Lean BSP', 'Likely BSP', 'Safe BSP', 'Lean Others', 'Likely Others', 'Safe Others', 'Lean SPM', 'Likely SPM', 'Safe SPM'];
  const MAJ = 202;
  const DATA_V = '20261231e'; // bump with every data rebuild so browsers don't mix old data with new code
  const BIG = [322, 175, 251, 281, 244, 358, 275, 41, 37, 18, 183, 246];

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nf = (n) => (n == null ? '—' : Number(n).toLocaleString('en-IN'));
  const pc = (p, d = 0) => (p == null ? '—' : d === 0 && p >= 0.995 ? '>99%' : d === 0 && p > 0 && p < 0.005 ? '<1%' : (p * 100).toFixed(d) + '%');
  const pct1 = (x) => (x == null ? '—' : Number(x).toFixed(1) + '%');
  const blocOf = (p) => PARTY_BLOC[p] || 'OTH';
  const day = (iso, o = { day: 'numeric', month: 'short', year: 'numeric' }) => new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', o);
  const DM = { day: 'numeric', month: 'short' };
  const when = (iso) => (iso.length > 7 ? day(iso) : day(iso + '-01', { month: 'short', year: 'numeric' })); // some dates are only known to the month
  const ext = (url, label) => (url ? `<a href="${esc(url)}" target="_blank" rel="noopener">${label}</a>` : label);
  const src = (url) => [].concat(url || []).map((u) => ` <a class="src" href="${esc(u)}" target="_blank" rel="noopener">Source</a>`).join('');   // one link or a list of them
  // how firm a 2027 name is: chip colour and label
  const ST = { announced: ['green', 'Announced'], reported: ['amber', 'Reported'], incharge: ['amber', 'In-charge'], mla: ['blue', 'Sitting MLA'], past: ['gray', 'Last candidate'], tba: ['gray', 'Not named'] };
  const candTag = { past: ', last candidate', incharge: ', in-charge' };
  const candText = (c) => (c.st === 'tba' ? `<span class="muted">${esc(c.party)} yet to name</span>` : `${esc(c.name)} <span class="muted">(${esc(c.party)}${candTag[c.st] || ''})</span>`);
  const rupees = (n) => {
    if (n == null) return 'See affidavit';
    if (n >= 1e7) return '₹' + (n / 1e7).toFixed(n >= 1e9 ? 0 : 1) + ' Cr';
    if (n >= 1e5) return '₹' + (n / 1e5).toFixed(1) + ' L';
    return '₹' + nf(n);
  };
  function mix(hex, t) { // blend hex with white; t=1 -> full colour
    const h = hex.replace('#', ''); const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
    const m = (c) => Math.round(255 + (c - 255) * t);
    return `rgb(${m(r)},${m(g)},${m(b)})`;
  }
  function ratingColor(rating, lead) {
    if (rating === 'Toss-up') return '#cfcbc0';
    const t = rating.startsWith('Safe') ? 1 : rating.startsWith('Likely') ? 0.68 : 0.4;
    return mix(C[lead], t);
  }
  const rateChip = (s) => `<span class="rate" style="background:${ratingColor(s.rating, s.lead)};color:${s.rating.startsWith('Safe') || s.rating.startsWith('Likely') ? '#fff' : 'var(--ink)'}">${esc(s.rating.replace('SPM', 'Azad–Owaisi'))}</span>`;
  const partyChip = (p) => `<span class="chip"><i style="background:${C[blocOf(p)]}"></i>${esc(p)}</span>`;
  const pbar = (prob) => `<div class="pbar" role="img" aria-label="${BLOCS.filter((b) => prob[b] >= 0.005).map((b) => BL[b] + ' ' + pc(prob[b])).join(', ')}">${BLOCS.filter((b) => prob[b] > 0.004).map((b) => `<span style="width:${prob[b] * 100}%;background:${C[b]}"></span>`).join('')}</div>`;
  const seatLink = (s) => `#/seat/${s.no}`;

  // tooltip
  const tip = $('#tip');
  function showTip(html, ev) {
    tip.innerHTML = html; tip.style.display = 'block';
    const w = tip.offsetWidth, h = tip.offsetHeight;
    let x = ev.clientX + 14, y = ev.clientY + 14;
    if (x + w > innerWidth - 8) x = ev.clientX - w - 14;
    if (y + h > innerHeight - 8) y = ev.clientY - h - 14;
    tip.style.left = Math.max(8, x) + 'px'; tip.style.top = Math.max(8, y) + 'px';
  }
  const hideTip = () => { tip.style.display = 'none'; };
  function seatTip(s, mode) {
    const top = BLOCS.filter((b) => s.prob[b] >= 0.01).sort((a, b) => s.prob[b] - s.prob[a]);
    let rows = top.map((b) => `<div class="row"><span><i style="background:${C[b]}"></i>${BL[b]}</span><b style="font-family:var(--mono);font-size:12px;display:inline">${pc(s.prob[b])}</b></div>`).join('');
    let extra = '';
    if (mode === '2022') extra = `<div class="small muted">2022: ${esc(s.r2022.cands[0].n)} (${esc(s.r2022.cands[0].p)}) by ${nf(s.r2022.margin)}</div>`;
    if (mode === '2024') extra = `<div class="small muted">2024 LS: ${esc(s.ls2024.w)} led by ${nf(s.ls2024.margin)}</div>`;
    return `<b>#${s.no} ${esc(s.name)}</b><div class="small muted">${esc(s.district)} · ${esc(s.rating.replace('SPM', 'Azad–Owaisi'))}</div>${rows}${extra}<div class="small" style="margin-top:4px">${s.mla.status === 'vacant' ? 'Vacant. Last MLA' : 'MLA'}: ${esc(s.mla.name)} (${esc(s.mla.partyNow)})</div>`;
  }

  // ------------------------------------------------------------------ data
  let SEATS = [], SUM = null, GEO = null, BYNO = {};
  async function load() {
    const get = (f) => fetch(`data/${f}?v=${DATA_V}`).then((r) => { if (!r.ok) throw new Error(`data/${f} returned ${r.status}`); return r.json(); });
    const [s, m] = await Promise.all([get('seats.json'), get('summary.json')]);
    SEATS = s; SUM = m; SEATS.forEach((x) => (BYNO[x.no] = x));
    $('#asof').textContent = day(SUM.asOf); $('#ver').textContent = 'v1.1 · ' + day(SUM.asOf);
  }
  async function loadGeo() { if (!GEO) GEO = await fetch('data/up_ac.geojson').then((r) => r.json()); return GEO; }

  // ------------------------------------------------------------------ search
  function searchIndex(q) {
    q = q.trim().toLowerCase(); if (q.length < 2) return [];
    const out = [];
    for (const s of SEATS) {
      let score = 0, why = '';
      const n = s.name.toLowerCase();
      if (n.startsWith(q)) score = 100; else if (n.includes(q)) score = 80;
      else if (String(s.no) === q) score = 90;
      else if (s.mla.name.toLowerCase().includes(q)) { score = 70; why = (s.mla.status === 'vacant' ? 'late MLA ' : 'MLA ') + s.mla.name; }
      else if (s.district.toLowerCase().includes(q)) { score = 50; why = s.district + ' district'; }
      else if (s.pc.toLowerCase().includes(q)) { score = 40; why = s.pc + ' Lok Sabha'; }
      else { const c = s.cands.find((c) => c.st !== 'tba' && c.name.toLowerCase().includes(q)); if (c) { score = c.st === 'past' ? 45 : 60; why = `${c.name} (${c.party}${candTag[c.st] || ''})`; } }
      if (score) out.push({ s, score, why });
    }
    return out.sort((a, b) => b.score - a.score || a.s.no - b.s.no).slice(0, 10);
  }
  function wireSearch(box) {
    const input = $('input', box), res = $('.results', box); let hl = -1, items = [];
    const draw = () => {
      items = searchIndex(input.value);
      res.innerHTML = items.length ? items.map((it, i) => `<a href="${seatLink(it.s)}" class="${i === hl ? 'hl' : ''}"><span><b>${esc(it.s.name)}</b>${it.why ? ' <span class="muted small">· ' + esc(it.why) + '</span>' : ''}</span><small>#${it.s.no} · ${esc(it.s.rating.replace('SPM', 'Azad–Owaisi'))}</small></a>`).join('') : (input.value.trim().length > 1 ? '<a><span class="muted">No match — try a district or MLA name</span></a>' : '');
      res.classList.toggle('on', !!res.innerHTML);
    };
    input.addEventListener('input', () => { hl = -1; draw(); });
    input.addEventListener('focus', draw);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { hl = Math.min(items.length - 1, hl + 1); draw(); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { hl = Math.max(0, hl - 1); draw(); e.preventDefault(); }
      else if (e.key === 'Enter') { const it = items[Math.max(0, hl)]; if (it) { location.hash = seatLink(it.s); input.value = ''; res.classList.remove('on'); input.blur(); } }
      else if (e.key === 'Escape') { res.classList.remove('on'); input.blur(); }
    });
    document.addEventListener('click', (e) => { if (!box.contains(e.target)) res.classList.remove('on'); });
    res.addEventListener('click', () => { input.value = ''; res.classList.remove('on'); });
  }

  // ------------------------------------------------------------------ charts
  function seatBar(counts, opts = {}) {
    const order = BLOCS.filter((b) => counts[b] > 0);
    const total = 403;
    return `<div class="seatbar"><div class="bar">${order.map((b) => `<div class="seg" style="flex:${counts[b]} 0 0;background:${C[b]}" title="${(b === 'OTH' && opts.rest) || BL_LONG[b]}: ${counts[b]}">${counts[b] >= 25 ? `${BL[b]} ${counts[b]}` : ''}</div>`).join('')}</div>
      <div class="maj" style="left:calc(${(MAJ / total) * 100}% )"><span>MAJORITY ${MAJ}</span></div></div>
      <div class="legend">${order.map((b) => `<span><i style="background:${C[b]}"></i>${(b === 'OTH' && opts.rest) || BL_LONG[b]} <b class="mono">${counts[b]}</b></span>`).join('')}${opts.note ? `<span class="muted">${opts.note}</span>` : ''}</div>`;
  }

  function histogram(el) {
    const O = SUM.outcomeByNDA, N = SUM.sims;
    const lo = 22, hi = 402, bw = 10; // 10-seat bins of NDA seat totals; 202 starts a bin
    const bins = []; for (let x = lo; x < hi; x += bw) {
      let a = 0, b = 0, h = 0; for (let k = x; k < x + bw; k++) { const o = O[k] || [0, 0, 0]; a += o[0]; b += o[1]; h += o[2]; }
      bins.push({ x, nda: a / N, india: b / N, hung: h / N });
    }
    const W = Math.max(330, Math.min(1000, el.clientWidth || 1000)), sm = W < 640, Ht = 300, m = { l: 38, r: 12, t: 26, b: 40 };
    const ymax = Math.max(...bins.map((d) => d.nda + d.india + d.hung)) * 1.15;
    const X = (v) => m.l + ((v - lo) / (hi - lo)) * (W - m.l - m.r);
    const Y = (v) => Ht - m.b - (v / ymax) * (Ht - m.t - m.b);
    const yt = []; for (let v = 0; v <= ymax; v += 0.01) yt.push(v);
    const xt = []; for (let v = 50; v <= 400; v += sm ? 100 : 50) xt.push(v);
    const bwpx = X(lo + bw) - X(lo) - 2;
    const bars = bins.map((b) => {
      let y0 = 0; const segs = [['india', C.INDIA], ['hung', '#a9a59a'], ['nda', C.NDA]].filter(([k]) => b[k] > 0).map(([k, col], i, arr) => {
        const y1 = y0 + b[k]; const top = Y(y1), hgt = Math.max(0, Y(y0) - Y(y1) - (i < arr.length - 1 ? 1.5 : 0)); y0 = y1;
        return `<rect x="${X(b.x) + 1}" y="${top}" width="${bwpx}" height="${hgt}" fill="${col}" ${i === arr.length - 1 ? 'rx="2"' : ''}/>`;
      });
      return segs.join('');
    }).join('');
    const pm = SUM.pMajority;
    el.innerHTML = `<svg viewBox="0 0 ${W} ${Ht}" role="img" aria-label="Distribution of NDA seat totals across simulations, coloured by which bloc wins a majority">
      <g class="grid">${yt.map((v) => `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}"/>`).join('')}</g>
      <g class="axis">${yt.map((v) => `<text x="${m.l - 8}" y="${Y(v) + 4}" text-anchor="end">${Math.round(v * 100)}%</text>`).join('')}
      ${xt.map((v) => `<text x="${X(v)}" y="${Ht - 20}" text-anchor="middle">${v}</text>`).join('')}</g>
      ${bars}
      <line x1="${X(MAJ)}" x2="${X(MAJ)}" y1="${m.t - 10}" y2="${Ht - m.b}" stroke="#14151a" stroke-width="2" stroke-dasharray="5 4"/>
      <text x="${X(MAJ) + 8}" y="${m.t}" style="fill:#14151a;font-weight:700">${sm ? `NDA ${pc(pm.NDA)} →` : `NDA MAJORITY → ${pc(pm.NDA)}`}</text>
      <text x="${X(MAJ) - 8}" y="${m.t}" text-anchor="end" style="fill:#14151a;font-weight:700">${sm ? `← INDIA ${pc(pm.INDIA)}` : `← INDIA MAJORITY ${pc(pm.INDIA)} · HUNG ${pc(pm.hung)}`}</text>
      <line class="xh" x1="0" x2="0" y1="${m.t}" y2="${Ht - m.b}" stroke="#14151a" stroke-width="1" style="display:none"/>
      <rect x="${m.l}" y="${m.t}" width="${W - m.l - m.r}" height="${Ht - m.t - m.b}" fill="transparent" class="hit"/>
      <text x="${W / 2}" y="${Ht - 2}" text-anchor="middle">NDA seats won (each bar covers 10 seats)</text>
    </svg>`;
    const svg = $('svg', el), xh = $('.xh', el);
    $('.hit', el).addEventListener('mousemove', (ev) => {
      const r = svg.getBoundingClientRect(); const vx = ((ev.clientX - r.left) / r.width) * W;
      const seat = lo + ((vx - m.l) / (W - m.l - m.r)) * (hi - lo); const b = bins[Math.max(0, Math.min(bins.length - 1, Math.floor((seat - lo) / bw)))];
      xh.setAttribute('x1', X(b.x + bw / 2)); xh.setAttribute('x2', X(b.x + bw / 2)); xh.style.display = '';
      showTip(`<b>NDA ${b.x}–${b.x + bw - 1} seats</b><div class="row"><span>Share of simulations</span><span class="mono">${pc(b.nda + b.india + b.hung, 1)}</span></div>${b.nda ? `<div class="row"><span><i style="background:${C.NDA}"></i>NDA majority</span><span class="mono">${pc(b.nda, 1)}</span></div>` : ''}${b.india ? `<div class="row"><span><i style="background:${C.INDIA}"></i>INDIA majority</span><span class="mono">${pc(b.india, 1)}</span></div>` : ''}${b.hung ? `<div class="row"><span><i style="background:#a9a59a"></i>Hung</span><span class="mono">${pc(b.hung, 1)}</span></div>` : ''}`, ev);
    });
    $('.hit', el).addEventListener('mouseleave', () => { xh.style.display = 'none'; hideTip(); });
  }

  function strip(el) {
    const grp = (s) => (s.lead === 'NDA' || s.lead === 'INDIA' || s.rating === 'Toss-up' ? 0 : 1);
    const order = [...SEATS].sort((a, b) => grp(a) - grp(b) || (b.prob.NDA - b.prob.INDIA) - (a.prob.NDA - a.prob.INDIA) || (b.proj.NDA - b.proj.INDIA) - (a.proj.NDA - a.proj.INDIA));
    const W = Math.max(330, Math.min(1100, el.clientWidth || 1000)), H = 64, w = W / 403;
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H + 22}" role="img" aria-label="All 403 seats ordered from safest NDA to safest INDIA">
      ${order.map((s, i) => `<rect data-no="${s.no}" x="${(i * w).toFixed(2)}" y="0" width="${(w + 0.15).toFixed(2)}" height="${H}" fill="${ratingColor(s.rating, s.lead)}"/>`).join('')}
      <line x1="${MAJ * w}" x2="${MAJ * w}" y1="-6" y2="${H + 6}" stroke="#14151a" stroke-width="2.5" stroke-dasharray="4 3"/>
      <text x="${MAJ * w}" y="${H + 20}" text-anchor="middle" style="fill:#14151a;font-weight:700">202nd seat</text>
      <text x="0" y="${H + 20}">◀ safest NDA</text><text x="${W}" y="${H + 20}" text-anchor="end">safest INDIA ▶</text>
    </svg>`;
    el.addEventListener('mousemove', (ev) => { const t = ev.target.closest('rect[data-no]'); if (t) showTip(seatTip(BYNO[t.dataset.no]), ev); else hideTip(); });
    el.addEventListener('mouseleave', hideTip);
    el.addEventListener('click', (ev) => { const t = ev.target.closest('rect[data-no]'); if (t) location.hash = '#/seat/' + t.dataset.no; });
  }

  async function drawMap(el, mode = 'forecast', highlight = null, compact = false) {
    const g = await loadGeo();
    let minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9;
    g.features.forEach((f) => f.geometry.coordinates.forEach((poly) => poly[0].forEach(([x, y]) => { if (x < minx) minx = x; if (x > maxx) maxx = x; if (y < miny) miny = y; if (y > maxy) maxy = y; })));
    const k = Math.cos(((miny + maxy) / 2) * Math.PI / 180);
    const W = 1000, sx = W / ((maxx - minx) * k), Hh = (maxy - miny) * sx;
    const P = ([x, y]) => `${((x - minx) * k * sx).toFixed(1)},${((maxy - y) * sx).toFixed(1)}`;
    const fill = (s) => {
      if (!s) return '#eee';
      if (mode === 'forecast') return ratingColor(s.rating, s.lead);
      if (mode === '2022') { const p = s.r2022.cands[0].p; const b = P2022[p] || (p === 'BSP' ? 'BSP' : p === 'INC' ? 'INC' : 'OTH'); return b === 'INC' ? '#62a7d9' : C[b] || C.OTH; }
      if (mode === '2024') return C[blocOf(s.ls2024.w)] || C.OTH;
      if (mode === 'mla') { const sc = s.mla.score; if (sc == null) return '#ddd'; return sc >= 70 ? '#1f7a4d' : sc >= 55 ? '#7fbf8f' : sc >= 40 ? '#f0c869' : '#d9534f'; }
    };
    const paths = g.features.map((f) => {
      const s = BYNO[f.properties.ac];
      const d = f.geometry.coordinates.map((poly) => poly.map((ring) => 'M' + ring.map(P).join('L') + 'Z').join('')).join('');
      const hl = highlight && f.properties.ac === highlight;
      return `<path data-no="${f.properties.ac}" d="${d}" fill="${fill(s)}" ${highlight && !hl ? 'fill-opacity=".45"' : ''} class="${hl ? 'hl' : ''}"/>`;
    });
    el.innerHTML = `<svg viewBox="-4 -4 ${W + 8} ${Hh + 8}" role="img" aria-label="Map of Uttar Pradesh assembly constituencies">${paths.join('')}</svg>`;
    if (highlight) { const p = $(`path[data-no="${highlight}"]`, el); if (p) p.parentNode.appendChild(p); }
    el.onmousemove = (ev) => { const t = ev.target.closest('path[data-no]'); if (t) showTip(seatTip(BYNO[t.dataset.no], mode), ev); else hideTip(); };
    el.onmouseleave = hideTip;
    el.onclick = (ev) => { const t = ev.target.closest('path[data-no]'); if (t) { hideTip(); location.hash = '#/seat/' + t.dataset.no; } };
  }

  function mapLegend(mode) {
    if (mode === 'forecast') {
      const rows = [['Safe', 1], ['Likely', 0.68], ['Lean', 0.4]];
      return `<div class="legend">${['NDA', 'INDIA'].map((b) => rows.map(([l, t]) => `<span><i style="background:${mix(C[b], t)}"></i>${l} ${BL[b]}</span>`).join('')).join('')}<span><i style="background:#cfcbc0"></i>Toss-up</span>${['OTH', 'BSP', 'SPM'].filter((b) => SEATS.some((s) => s.lead === b && s.rating !== 'Toss-up')).map((b) => `<span><i style="background:${mix(C[b], .68)}"></i>${BL[b]}</span>`).join('')}</div>`;
    }
    if (mode === '2022') return `<div class="legend"><span><i style="background:${C.NDA}"></i>BJP+ won (2022 alliance)</span><span><i style="background:${C.INDIA}"></i>SP+ won (incl. RLD, SBSP then)</span><span><i style="background:#62a7d9"></i>INC</span><span><i style="background:${C.BSP}"></i>BSP</span><span><i style="background:${C.OTH}"></i>Others (JD-L)</span></div>`;
    if (mode === '2024') return `<div class="legend"><span><i style="background:${C.NDA}"></i>NDA led segment</span><span><i style="background:${C.INDIA}"></i>INDIA led segment</span><span><i style="background:${C.SPM}"></i>ASP(KR) led</span></div>`;
    return `<div class="legend"><span><i style="background:#1f7a4d"></i>Strong (70+)</span><span><i style="background:#7fbf8f"></i>Solid (55–69)</span><span><i style="background:#f0c869"></i>Shaky (40–54)</span><span><i style="background:#d9534f"></i>Vulnerable (&lt;40)</span><span><i style="background:#ddd"></i>Vacant</span></div>`;
  }

  // what-if: a quick re-run of the main model in the browser, minus the statewide error (the slider is the statewide result)
  function whatIf(marginNDA, bsp, split = false, sims = 400) {
    const T = SUM.target, md = SUM.model, d = marginNDA - (T.NDA - T.INDIA), bscale = bsp / T.BSP;
    let seed = 20271; const rnd = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
    const regions = [...new Set(SEATS.map((s) => s.region))];
    const P = SEATS.map((s) => { const p = { ...s.proj }; const nb = p.BSP * bscale, db = nb - p.BSP; p.BSP = nb; p.NDA += d / 2 - db / 2; p.INDIA += -d / 2 - db / 2; if (split) { const c = Math.min(SUM.split.cost, Math.max(0, p.INDIA - 0.2)); p.INDIA -= c; p.OTH += c; } return p; });
    const tot = { NDA: 0, INDIA: 0, BSP: 0, SPM: 0, OTH: 0 }; let ndaMaj = 0, indiaMaj = 0;
    for (let k = 0; k < sims; k++) {
      const reg = {}; regions.forEach((r) => (reg[r] = gauss() * md.sdRegion));
      const c = { NDA: 0, INDIA: 0, BSP: 0, SPM: 0, OTH: 0 };
      SEATS.forEach((s, i) => {
        const p = P[i], ms = reg[s.region] + gauss() * md.sdSeat, bd = gauss() * md.sdBspSeat * Math.sqrt(p.BSP / T.BSP), sd = gauss() * md.sdSpmSeat * Math.sqrt(Math.max(p.SPM, 0.2) / md.spmShare), od = s.othCan ? gauss() * md.sdOthSeat : 0;
        const v = { NDA: p.NDA + ms / 2 - bd / 2 - sd * 0.3 - od / 2, INDIA: p.INDIA - ms / 2 - bd / 2 - sd * 0.7 - od / 2, BSP: p.BSP + bd, SPM: p.SPM + sd, OTH: (p.OTH + od) * (s.othCan ? 1 : 0.3) };
        let best = 'NDA'; for (const b of BLOCS) if (v[b] > v[best]) best = b; c[best]++;
      });
      BLOCS.forEach((b) => (tot[b] += c[b])); if (c.NDA >= MAJ) ndaMaj++; if (c.INDIA >= MAJ) indiaMaj++;
    }
    const out = {}; BLOCS.forEach((b) => (out[b] = Math.round(tot[b] / sims)));
    const diff = 403 - BLOCS.reduce((a, b) => a + out[b], 0); out.OTH += diff;
    out.pNDA = ndaMaj / sims; out.pINDIA = indiaMaj / sims;
    return out;
  }

  // ------------------------------------------------------------------ leaders
  // Portraits: openly licensed files from Wikimedia Commons, cropped and hosted in assets/img (credits in each entry).
  const IMG = 'assets/img/';
  const LEADERS = {
    yogi: { name: 'Yogi Adityanath', short: 'Yogi', bloc: 'NDA', party: 'BJP', kicker: 'NDA · BJP+', role: 'Chief Minister since 2017, seeking a third straight BJP term', img: IMG + 'yogi-adityanath.jpg', o: '50% 25%', z: 1,
      turf: { label: 'Gorakhpur division', districts: ['Gorakhpur', 'Maharajganj', 'Deoria', 'Kushinagar'] }, pins: [322], credit: ['Yogi Adityanath', 'Prime Minister’s Office', 'GODL-India', 'File:Yogi_Adityanath_2026.jpg'] },
    akhilesh: { name: 'Akhilesh Yadav', short: 'Akhilesh', bloc: 'INDIA', party: 'SP', kicker: 'INDIA · SP+INC', role: 'SP president, MP for Kannauj, Chief Minister 2012–17', img: IMG + 'akhilesh-yadav.jpg', o: '50% 30%', z: 1,
      turf: { label: 'the Yadav belt', districts: ['Etawah', 'Mainpuri', 'Kannauj', 'Firozabad', 'Auraiya'] }, pins: [110, 199], credit: ['Akhilesh Yadav', 'Harshv7777', 'CC0', 'File:Shri_Akhilesh_Yadav.png'] },
    rahul: { name: 'Rahul Gandhi', short: 'Rahul', bloc: 'INDIA', party: 'INC', kicker: 'INDIA · Congress', role: 'Leader of Opposition in the Lok Sabha, MP for Rae Bareli', img: IMG + 'rahul-gandhi.jpg', o: '50% 32%', z: 1.08,
      turf: { label: 'Rae Bareli & Amethi', districts: ['Raebareli', 'Amethi'] }, pins: [244, 315, 384], credit: ['Rahul Gandhi', 'Himanshu Arya Khowal', 'CC BY 4.0', 'File:Rahul_Gandhi.png'] },
    mayawati: { name: 'Mayawati', short: 'Mayawati', bloc: 'BSP', party: 'BSP', kicker: 'BSP · going solo', role: 'BSP president, four-time Chief Minister', img: IMG + 'mayawati.jpg', o: '50% 30%', z: 1.05,
      turf: { label: 'the BSP’s 25 strongest seats', top: 'BSP', n: 25 }, pins: [358], credit: ['Mayawati', 'Flickr: BSP Supremo Mayawati', 'CC BY-SA 2.0', 'File:Mayawati_in_2016_(cropped).jpg'] },
    azad: { name: 'Chandrashekhar Azad', short: 'Azad', bloc: 'SPM', party: 'ASP(KR)', kicker: 'Azad–Owaisi front', role: 'MP for Nagina, CM face of the ASP(KR)–AIMIM front', img: IMG + 'chandrashekhar-azad.jpg', o: '50% 35%', z: 1.1,
      turf: { label: 'the front’s 15 strongest seats', top: 'SPM', n: 15 }, pins: [18], credit: ['Chandrashekhar Azad', 'sansad.in', 'GODL-India', 'File:Chandrashekhar_Azad_(politician).jpg'] },
  };
  const initials = (n) => n.split(' ').map((w) => w[0]).slice(0, 2).join('');
  function photo(L, cls = '', badge = '', eager = false) {
    return `<div class="ph ${cls}" style="--c:${C[L.bloc]};--o:${L.o};--z:${L.z}"><img src="${L.img}" alt="${esc(L.name)}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} width="480" height="600" onerror="this.outerHTML='<div class=&quot;mono-fallback&quot;>${initials(L.name)}</div>'">${badge ? `<div class="badge">${badge}</div>` : ''}</div>`;
  }
  function turfSeats(L) {
    if (L.turf.districts) return SEATS.filter((s) => L.turf.districts.includes(s.district));
    return [...SEATS].sort((a, b) => b.proj[L.turf.top] - a.proj[L.turf.top]).slice(0, L.turf.n);
  }
  let GP = null;
  async function geoPaths() {
    if (GP) return GP;
    const g = await loadGeo();
    let minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9;
    g.features.forEach((f) => f.geometry.coordinates.forEach((poly) => poly[0].forEach(([x, y]) => { if (x < minx) minx = x; if (x > maxx) maxx = x; if (y < miny) miny = y; if (y > maxy) maxy = y; })));
    const k = Math.cos(((miny + maxy) / 2) * Math.PI / 180), W = 1000, sx = W / ((maxx - minx) * k);
    GP = { W, H: (maxy - miny) * sx, paths: g.features.map((f) => {
      const b = [1e9, 1e9, -1e9, -1e9];
      const P = ([x, y]) => { const px = (x - minx) * k * sx, py = (maxy - y) * sx; if (px < b[0]) b[0] = px; if (py < b[1]) b[1] = py; if (px > b[2]) b[2] = px; if (py > b[3]) b[3] = py; return `${px.toFixed(0)},${py.toFixed(0)}`; };
      return { no: f.properties.ac, d: f.geometry.coordinates.map((poly) => 'M' + poly[0].map(P).join('L') + 'Z').join(''), b };
    }) };
    return GP;
  }
  async function drawTurf(el, L) {
    const gp = await geoPaths(); const turf = turfSeats(L); const on = new Set(turf.map((s) => s.no));
    let vb = [-6, -6, gp.W + 12, gp.H + 12];
    if (L.turf.districts) { // zoom to the turf with some surrounding context
      const bb = [1e9, 1e9, -1e9, -1e9]; gp.paths.filter((p) => on.has(p.no)).forEach((p) => { bb[0] = Math.min(bb[0], p.b[0]); bb[1] = Math.min(bb[1], p.b[1]); bb[2] = Math.max(bb[2], p.b[2]); bb[3] = Math.max(bb[3], p.b[3]); });
      let w = bb[2] - bb[0], h = bb[3] - bb[1]; const pad = Math.max(w, h) * 0.45 + 30; let x = bb[0] - pad, y = bb[1] - pad; w += 2 * pad; h += 2 * pad;
      const ar = 1.45; if (w / h < ar) { const nw = h * ar; x -= (nw - w) / 2; w = nw; } else { const nh = w / ar; y -= (nh - h) / 2; h = nh; }
      vb = [x, y, w, h];
    }
    const inView = (p) => p.b[2] > vb[0] && p.b[0] < vb[0] + vb[2] && p.b[3] > vb[1] && p.b[1] < vb[1] + vb[3];
    const pins = new Set(L.pins.filter((n) => { const p = gp.paths.find((q) => q.no === n); return p && inView(p); }));
    const vals = turf.map((s) => s.proj[L.bloc]), lo = Math.min(...vals), hi = Math.max(...vals);
    const fill = (s) => (L.turf.top ? mix(C[L.bloc], 0.3 + 0.7 * ((s.proj[L.bloc] - lo) / Math.max(1, hi - lo))) : ratingColor(s.rating, s.lead));
    const body = gp.paths.filter(inView).map((p) => { const s = BYNO[p.no]; const hit = on.has(p.no) || pins.has(p.no);
      return { pin: pins.has(p.no), h: `<path data-no="${p.no}" d="${p.d}" class="${hit ? 'on' : ''}${pins.has(p.no) ? ' pin' : ''}" fill="${hit ? fill(s) : '#e6e3da'}"/>` }; })
      .sort((a, b) => a.pin - b.pin).map((x) => x.h);
    el.innerHTML = `<svg viewBox="${vb.map((v) => v.toFixed(0)).join(' ')}" role="img" aria-label="Map highlighting ${esc(L.name)}'s home turf">${body.join('')}</svg>`;
    const cap = el.parentNode.querySelector('.cap');
    if (cap) cap.textContent = `Highlighted: ${L.turf.label}${L.turf.top ? ' — darker = higher projected vote' : ' — shaded by 2027 rating'}${pins.size ? ' · outlined: key seats' : ''}`;
    el.onmousemove = (ev) => { const t = ev.target.closest('path.on'); if (t) showTip(seatTip(BYNO[t.dataset.no]), ev); else hideTip(); };
    el.onmouseleave = hideTip;
    el.onclick = (ev) => { const t = ev.target.closest('path.on'); if (t) { hideTip(); location.hash = '#/seat/' + t.dataset.no; } };
  }
  function gauge(pm) {
    const cx = 150, cy = 140, r = 112, sw = 30;
    const pt = (deg) => [cx + r * Math.cos((deg * Math.PI) / 180), cy - r * Math.sin((deg * Math.PI) / 180)];
    const arc = (a0, a1, col) => { const [x0, y0] = pt(a0), [x1, y1] = pt(a1); return `<path d="M${x0.toFixed(1)},${y0.toFixed(1)} A${r},${r} 0 0 1 ${x1.toFixed(1)},${y1.toFixed(1)}" fill="none" stroke="${col}" stroke-width="${sw}"/>`; };
    const gap = 1.2, aN = 180 - 180 * pm.NDA, aH = aN - 180 * pm.hung;
    return `<svg class="gauge" viewBox="0 0 300 168" width="100%" style="max-width:300px" role="img" aria-label="Chance of a majority: NDA ${pc(pm.NDA)}, INDIA ${pc(pm.INDIA)}, hung ${pc(pm.hung)}">
      ${arc(180, aN + gap, C.NDA)}${pm.hung > 0.004 ? arc(aN - gap, aH + gap, '#b9b5aa') : ''}${arc(aH - gap, 0, C.INDIA)}
      <text x="${cx - r}" y="${cy + 26}" text-anchor="middle" style="font-size:22px;font-weight:700;fill:#14151a;font-family:var(--display)">${pc(pm.NDA)}</text>
      <text x="${cx + r}" y="${cy + 26}" text-anchor="middle" style="font-size:22px;font-weight:700;fill:#14151a;font-family:var(--display)">${pc(pm.INDIA)}</text>
      <text x="${cx}" y="${cy - 34}" text-anchor="middle" style="font-size:10px;font-weight:700;fill:#6b6f7a;letter-spacing:1px">CHANCE OF</text>
      <text x="${cx}" y="${cy - 20}" text-anchor="middle" style="font-size:10px;font-weight:700;fill:#6b6f7a;letter-spacing:1px">MAJORITY</text>
      <text x="${cx}" y="${cy + 4}" text-anchor="middle" style="font-size:11px;fill:#6b6f7a">hung ${pc(pm.hung)}</text>
    </svg>`;
  }

  // ------------------------------------------------------------------ views
  function viewHome(app) {
    const S = SUM.seats, pm = SUM.pMajority, prev = SUM.previous, tipL = SUM.tip, sp = SUM.split, ms = SUM.mlaStats;
    const pollLead = SUM.poll.NDA - SUM.poll.INDIA;
    const top = pm.NDA >= pm.INDIA ? 'NDA' : 'INDIA', pt = pm[top];
    const callTxt = pt >= 0.8 ? `${top} strongly favoured` : pt >= 0.65 ? `${top} favoured` : pt >= 0.55 ? `Slight ${top} edge` : 'Too close to call';
    const verdict = pt >= 0.65 ? `The ${top} is favoured today.` : pt >= 0.55 ? `The ${top} has a slight edge today, and either side could still win.` : 'Neither side has a clear edge today.';
    const med = { NDA: S.NDA.median, INDIA: S.INDIA.median, BSP: S.BSP.median, SPM: S.SPM.median, OTH: S.OTH.median };
    med.OTH += 403 - BLOCS.reduce((a, b) => a + med[b], 0);
    const tc = {}; SEATS.forEach((s) => { tc[s.rating] = (tc[s.rating] || 0) + 1; });
    const toss = SEATS.filter((s) => s.rating === 'Toss-up').sort((a, b) => Math.abs(a.prob.NDA - a.prob.INDIA) - Math.abs(b.prob.NDA - b.prob.INDIA));
    const flips = (b) => SEATS.filter((s) => s.flip && s.flip.endsWith('→' + b)).length;
    const behind = SEATS.filter((s) => s.mla.status !== 'vacant').map((s) => ({ s, own: s.prob[s.mla.bloc] })).filter((x) => x.own < 0.5).sort((a, b) => a.own - b.own);
    const LY = LEADERS.yogi, LA = LEADERS.akhilesh, LR = LEADERS.rahul, LM = LEADERS.mayawati, LZ = LEADERS.azad;
    const turfCard = (key, L, note, stats) => `<article class="lcard" style="--c:${C[L.bloc]}">
        <div class="lhead">${photo(L)}<div><div class="kicker">${esc(L.kicker)}</div><h3>${esc(L.name)}</h3><div class="role">${esc(L.role)}</div></div></div>
        <div class="turf"><div class="map chart" id="turf-${key}"></div><div class="cap"></div></div>
        <div class="lstats">${stats.map(([b, t]) => `<div><b>${b}</b><span>${t}</span></div>`).join('')}</div>
        <p class="lnote">${note}</p>
        <a class="lcta" href="#/seats?set=${key}">Explore ${esc(L.short)}'s turf →</a></article>`;
    const tstat = (L) => { const l = turfSeats(L); return { n: l.length, exp: l.reduce((a, s) => a + s.prob[L.bloc], 0), w22: l.filter((s) => blocOf(s.r2022.cands[0].p) === L.bloc).length, l24: l.filter((s) => blocOf(s.ls2024.w) === L.bloc).length, avg: l.reduce((a, s) => a + s.proj[L.bloc], 0) / l.length }; };
    const pill = (no, b) => { const x = BYNO[no]; return `<a href="#/seat/${no}">${esc(x.name.replace(/ \(S[CT]\)$/, ''))}</a> (${pc(x.prob[b])} ${BL[b]})`; };
    const best = (b) => [...SEATS].sort((x, y) => y.prob[b] - x.prob[b])[0].no;
    const ty = tstat(LY), ta = tstat(LA), tr = tstat(LR), tm = tstat(LM), tz = tstat(LZ);
    const named = SUM.named['BSP:announced'];
    const ranges = (b) => `Half of runs: <b>${S[b].p25}–${S[b].p75}</b><br>9 in 10 runs: ${S[b].p05}–${S[b].p95}`;
    app.innerHTML = `
    <section class="duel">
      <div class="duel-top">
        <span class="tag">● ${SUM.sims.toLocaleString('en-IN')} simulated elections · updated ${day(SUM.asOf)}</span>
        <h1>THE BATTLE FOR <span class="grad">UTTAR PRADESH</span></h1>
        <p class="lede">403 seats, 202 for a majority. ${verdict}</p>
      </div>
      <div class="duel-grid">
        <a class="side" href="#/seat/322" style="--c:${C.NDA}">
          ${photo(LY, '', 'NDA', true)}
          <div class="info"><div class="kicker">${LY.kicker}</div><h2>Yogi Adityanath</h2><div class="role">${esc(LY.role)}</div>
            <div class="big">${S.NDA.median}</div><div class="big-l">projected seats</div><div class="rng">${ranges('NDA')}</div>
            <span class="poll">POLL AVERAGE ${SUM.poll.NDA.toFixed(1)}%</span></div>
        </a>
        <div class="center"><div class="vs">VS</div>${gauge(pm)}<div class="call">${callTxt}</div><div class="call-s">The NDA leads the poll average by ${pollLead.toFixed(1)} points. It needs a lead of about ${tipL.NDA.toFixed(1)} to reach 202 seats.</div></div>
        <a class="side right" href="#/seats?set=akhilesh" style="--c:${C.INDIA}">
          <div class="portrait-wrap">${photo(LA, '', 'INDIA', true)}<div class="rahul"><div class="inset" style="--o:${LR.o};--z:${LR.z}"><img src="${LR.img}" alt="Rahul Gandhi" width="480" height="600"></div><span class="inset-label">+ RAHUL GANDHI</span></div></div>
          <div class="info"><div class="kicker">${LA.kicker}</div><h2>Akhilesh Yadav</h2><div class="role">SP president, in seat talks with Rahul Gandhi's Congress</div>
            <div class="big">${S.INDIA.median}</div><div class="big-l">projected seats</div><div class="rng">${ranges('INDIA')}</div>
            <span class="poll">POLL AVERAGE ${SUM.poll.INDIA.toFixed(1)}%</span></div>
        </a>
      </div>
      ${seatBar(med, { note: 'median seats', rest: 'Everyone else' })}
      <div class="alert"><div><b>The SP and Congress have not announced a seat deal.</b> This forecast assumes they fight together. If they split, the NDA's chance of a majority rises from ${pc(pm.NDA)} to ${pc(sp.pMajority.NDA)}.</div><button type="button" id="trySplit">Try the split ↓</button></div>
      <div class="contenders">
        <a class="cont" href="#/seats?set=mayawati" style="--c:${C.BSP}">${photo(LM)}<div><b>Mayawati · BSP</b><div class="s">Going solo at about ${SUM.poll.BSP.toFixed(0)}% in the polls, with ${named} candidates named. Median: <strong>${S.BSP.median} seat${S.BSP.median === 1 ? '' : 's'}</strong> (9 in 10 runs: ${S.BSP.p05}–${S.BSP.p95}).</div></div></a>
        <a class="cont" href="#/seats?set=azad" style="--c:${C.SPM}">${photo(LZ)}<div><b>Chandrashekhar Azad</b><div class="s">The ASP–AIMIM front says it will fight all 403 seats. Median: <strong>${S.SPM.median} seat${S.SPM.median === 1 ? '' : 's'}</strong> (9 in 10 runs: ${S.SPM.p05}–${S.SPM.p95}).</div></div></a>
        <div class="find"><div class="k">Who wins your seat?</div><div class="big-search search" id="heroSearch"><input type="search" placeholder="Constituency, district or MLA…" aria-label="Search your constituency" autocomplete="off" style="padding:10px 12px;font-size:15px;box-shadow:3px 3px 0 var(--ink)"><div class="results"></div></div></div>
      </div>
    </section>

    <nav class="band" aria-label="Key numbers">
      <a href="#/seats?rating=Toss-up" style="--hl:#ffd66b"><div class="n"><em>${tc['Toss-up'] || 0}</em></div><div class="t">toss-up seats</div><div class="go">See them →</div></a>
      <a href="#/seats?flip=INDIA"><div class="n">${flips('INDIA')}</div><div class="t">seats projected to flip to INDIA</div><div class="go">Where →</div></a>
      <a href="#/mlas?sort=own"><div class="n">${behind.length}</div><div class="t">MLAs whose side now trails</div><div class="go">Who →</div></a>
      <a href="#/mlas?flag=def"><div class="n">${ms.defected}</div><div class="t">SP MLAs who crossed to the BJP</div><div class="go">Their odds →</div></a>
      <a href="#/mlas?flag=crim"><div class="n">${ms.withCases}</div><div class="t">MLAs with declared criminal cases</div><div class="go">Report cards →</div></a>
    </nav>

    <section class="card">
      <span class="tag acc">Latest</span>
      <h2>What's changed since ${day(prev.asOf, { day: 'numeric', month: 'long' })}</h2>
      <div class="news">
        <ul class="timeline">${SUM.whatsNew.map((w) => `<li><time datetime="${w.date}">${day(w.date, DM)}</time><div>${esc(w.text)}${src(w.url)}</div></li>`).join('')}</ul>
        <div>
          <h3>How the forecast moved</h3>
          <div class="tbl-wrap"><table><thead><tr><th></th><th class="num">${day(prev.asOf, DM)}</th><th class="num">${day(SUM.asOf, DM)}</th></tr></thead><tbody>
            <tr><td>NDA seats (median)</td><td class="num">${prev.seats.NDA}</td><td class="num"><b>${S.NDA.median}</b></td></tr>
            <tr><td>INDIA seats (median)</td><td class="num">${prev.seats.INDIA}</td><td class="num"><b>${S.INDIA.median}</b></td></tr>
            <tr><td>NDA majority chance</td><td class="num">${pc(prev.pMajority.NDA)}</td><td class="num"><b>${pc(pm.NDA)}</b></td></tr>
            <tr><td>INDIA majority chance</td><td class="num">${pc(prev.pMajority.INDIA)}</td><td class="num"><b>${pc(pm.INDIA)}</b></td></tr></tbody></table></div>
          <p class="small">${esc(prev.why)} <a href="#/method?to=updates">Corrections in this update →</a></p>
          <h3 style="margin-top:18px">Dates to watch</h3>
          <ul class="timeline tight">${SUM.nextDates.map((w) => `<li><time>${esc(w.date)}</time><div>${esc(w.text)}${src(w.url)}</div></li>`).join('')}</ul>
        </div>
      </div>
    </section>

    <section class="card">
      <span class="tag">Where the leaders stand</span>
      <h2>Every leader has a backyard to defend</h2>
      <p class="lede">Each map highlights one leader's home turf, shaded by how the seats lean for 2027. Hover over a seat for its odds, or tap it for the full page.</p>
      <div class="leaders">
        ${turfCard('yogi', LY, `Current seat: ${pill(322, 'NDA')}. The BJP has not said where he will stand in 2027. Its alliance won ${ty.w22} of these ${ty.n} seats in 2022, but led in only ${ty.l24} in the 2024 Lok Sabha vote.`,
          [[ty.exp.toFixed(0) + '/' + ty.n, 'NDA seats expected here'], [ty.w22, 'won in 2022'], [ty.l24, 'led in 2024']])}
        ${turfCard('akhilesh', LA, `He says he will not contest a seat himself. Family seats: ${pill(110, 'INDIA')}, held by nephew Tej Pratap Yadav, and ${pill(199, 'INDIA')}, held by uncle Shivpal Yadav.`,
          [[ta.exp.toFixed(0) + '/' + ta.n, 'INDIA seats expected here'], [ta.w22, 'SP won in 2022'], [ta.l24, 'led in 2024']])}
        ${turfCard('rahul', LR, `Congress holds two assembly seats: ${pill(244, 'INDIA')}, held by its new state chief Aradhana Misra, and ${pill(315, 'INDIA')}. On 30 December the SP offered it 44 seats. Its own list, a week earlier, had 73.`,
          [[tr.exp.toFixed(0) + '/' + tr.n, 'INDIA seats expected here'], [tr.w22, 'SP or Congress won in 2022'], [tr.l24, 'led in 2024']])}
        ${turfCard('mayawati', LM, `The BSP's only MLA, Umashankar Singh, died in August. The party has named his son for ${pill(358, 'BSP')}${best('BSP') === 358 ? ', its best chance' : ''}. Its vote fell from 22% in 2017 to 12.9% in 2022 and 9.4% in 2024.`,
          [[S.BSP.median, 'BSP seats projected (median)'], [tm.avg.toFixed(0) + '%', 'average BSP vote in these seats'], ['1', 'seat won in 2022']])}
        ${turfCard('azad', LZ, `The front's best chance is ${pill(best('SPM'), 'SPM')}, part of the Lok Sabha seat Azad won in 2024. It has put in-charges in ${SUM.named['SPM:incharge']} seats and named ${SUM.named['SPM:announced']} candidates.`,
          [[S.SPM.median, 'front seats projected (median)'], [tz.avg.toFixed(0) + '%', 'average front vote in these seats'], ['0', 'seats won in 2022']])}
      </div>
      <p class="credits">Photos via Wikimedia Commons: ${Object.values(LEADERS).map((L) => `${esc(L.credit[0])} — ${esc(L.credit[1])} (<a href="https://commons.wikimedia.org/wiki/${encodeURI(L.credit[3])}" target="_blank" rel="noopener">${esc(L.credit[2])}</a>)`).join(' · ')}.</p>
    </section>

    <section class="card">
      <span class="tag ink">Range of outcomes</span>
      <h2>${SUM.sims.toLocaleString('en-IN')} simulated assemblies</h2>
      <p class="lede">Each bar shows how often the NDA ends up with that many seats, coloured by who wins a majority. The spread is wide for a reason: UP polls got the lead wrong by more than 15 points in 2017 and again in 2024.</p>
      <div class="legend"><span><i style="background:${C.NDA}"></i>NDA majority</span><span><i style="background:${C.INDIA}"></i>INDIA majority</span><span><i style="background:#a9a59a"></i>Hung assembly</span></div>
      <div class="chart" id="hist"></div>
      <p class="small muted">If the two sides tied on votes, the INDIA bloc would win about ${tipL.atLevelVote.INDIA} seats to the NDA's ${tipL.atLevelVote.NDA}. More of the NDA's vote piles up in city seats it wins by large margins.</p>
    </section>

    <section class="card">
      <span class="tag ink">Every seat</span>
      <h2>The 403-seat map</h2>
      <div class="seg-toggle" id="mapMode"><button data-m="forecast" class="on">2027 forecast</button><button data-m="2022">2022 result</button><button data-m="2024">2024 Lok Sabha lead</button><button data-m="mla">MLA strength</button></div>
      <div class="mapwrap">
        <div><div id="mapLegend">${mapLegend('forecast')}</div><div class="map chart" id="map"><div class="loading">Drawing 403 constituencies…</div></div></div>
        <div>
          <h3>Seat ratings</h3>
          <div class="ratings">${RATING_ORDER.filter((r) => tc[r]).map((r) => { const lead = r.includes('NDA') ? 'NDA' : r.includes('INDIA') ? 'INDIA' : r.includes('BSP') ? 'BSP' : r.includes('SPM') ? 'SPM' : r.includes('Others') ? 'OTH' : 'NDA'; return `<a class="r" href="#/seats?rating=${encodeURIComponent(r)}" style="text-decoration:none;color:inherit"><i style="background:${ratingColor(r, lead)}"></i><span>${esc(r.replace('SPM', 'Azad–Owaisi'))}</span><b>${tc[r]}</b></a>`; }).join('')}</div>
          <p class="small muted" style="margin-top:12px">Safe: 95% or more. Likely: 80–95%. Lean: 60–80%. Toss-up: under 60%. Tap any seat for its full page.</p>
          <p class="small"><b>Projected flips since 2022:</b> ${flips('INDIA')} seats to INDIA, ${flips('NDA')} to the NDA. Seats the RLD and SBSP won in 2022 count as NDA, their alliance today.</p>
        </div>
      </div>
      <h3 style="margin-top:20px">All 403 seats, safest NDA to safest INDIA</h3>
      <div class="chart strip" id="strip"></div>
    </section>

    <section class="card" id="whatif">
      <span class="tag acc">What if?</span>
      <h2>Move the vote, watch the seats</h2>
      <div class="whatif">
        <div class="ctl">
          <label for="wiM">NDA lead over INDIA</label><div class="val" id="wiMv"></div>
          <input type="range" id="wiM" min="-16" max="16" step="0.1">
          <label for="wiB">BSP vote share</label><div class="val" id="wiBv"></div>
          <input type="range" id="wiB" min="3" max="18" step="0.1">
          <label>SP and Congress</label>
          <div class="seg-toggle" id="wiS" style="margin:4px 0 0"><button type="button" data-s="0" class="on">Together</button><button type="button" data-s="1">Apart</button></div>
          <button type="button" id="wiReset" style="display:block">Reset to today's forecast</button>
        </div>
        <div><div id="wiBar"></div><p class="small muted" id="wiNote"></p></div>
      </div>
    </section>

    <section class="card">
      <span class="tag ink">By region</span>
      <h2>Where it will be won</h2>
      <div class="tbl-wrap"><table><thead><tr><th>Region</th><th class="num hide-xs">Seats</th><th class="num">NDA won 2022*</th><th class="num hide-xs">NDA led 2024</th><th class="num hide-xs">INDIA led 2024</th><th class="num">NDA 2027</th><th class="num">INDIA 2027</th><th class="num hide-xs">Others 2027</th></tr></thead><tbody>
      ${Object.entries(SUM.regions).map(([r, d]) => `<tr><td><b><a href="#/seats?region=${encodeURIComponent(r)}" style="color:inherit">${esc(r)}</a></b><div class="only-xs small muted">${d.seats} seats</div></td><td class="num hide-xs">${d.seats}</td><td class="num">${d.won2022.NDA}</td><td class="num hide-xs">${d.led2024.NDA}</td><td class="num hide-xs">${d.led2024.INDIA}</td><td class="num"><b>${Math.round(d.exp.NDA)}</b></td><td class="num"><b>${Math.round(d.exp.INDIA)}</b></td><td class="num hide-xs">${Math.round(d.exp.BSP + d.exp.SPM + d.exp.OTH)}</td></tr>`).join('')}
      </tbody></table></div>
      <p class="small muted">*Seats won in 2022 by parties now in the NDA, including the RLD and SBSP, which fought that election alongside the SP. The 2027 columns are expected seats: the sum of the win chances.</p>
    </section>

    <section class="card">
      <span class="tag">Battlegrounds</span>
      <h2>The ${Math.min(12, toss.length)} closest seats</h2>
      <p class="lede">No side is above 60% in these. Candidate lists will move them most: the BJP is reported to be dropping 30–40% of its MLAs, and the SP and Congress have yet to announce who fights where.</p>
      <div class="grid3">${toss.slice(0, 12).map((x) => miniCard(x)).join('')}</div>
      <p><a href="#/seats?rating=Toss-up">See all ${toss.length} toss-ups →</a></p>
    </section>

    <section class="card">
      <span class="tag ink">Big names</span>
      <h2>Contests to watch</h2>
      <div class="grid3">${BIG.map((n) => BYNO[n]).filter(Boolean).map((x) => miniCard(x)).join('')}</div>
    </section>

    <section class="card">
      <span class="tag">MLAs on the edge</span>
      <h2>In ${behind.length} seats, the MLA's side now trails</h2>
      <p class="lede">Ranked by the chance that the MLA's current alliance keeps the seat, whoever it fields. The hardest seats come first.</p>
      <div class="grid3">${behind.slice(0, 8).map((x) => miniCard(x.s, x.own)).join('')}</div>
      <p><a href="#/mlas?sort=own">Full MLA ranking →</a></p>
    </section>

    <section class="card">
      <span class="tag ink">Accountability snapshot</span>
      <h2>Who holds the seats now</h2>
      <div class="tiles">
        <div class="tile"><div class="k">MLAs with criminal cases</div><div class="v">${ms.withCases}</div><div class="s">of ${ms.analysed} whose 2022 affidavits we have (${Math.round((ms.withCases / ms.analysed) * 100)}%). Pending cases, not convictions.</div></div>
        <div class="tile"><div class="k">Crorepati MLAs</div><div class="v">${ms.crorepati}</div><div class="s">declared ₹1 crore or more, of ${ms.assetsKnown} with a total on record</div></div>
        <div class="tile"><div class="k">Vacant seats</div><div class="v">${ms.vacant}</div><div class="s">the MLA has died and no bypoll was held</div></div>
        <div class="tile"><div class="k">BJP MLAs at high ticket risk</div><div class="v">${ms.highRisk}</div><div class="s">of ${ms.bjp}. Our own estimate, not a party list.</div></div>
      </div>
    </section>

    <section class="card">
      <span class="tag ink">Polls</span>
      <h2>What the surveys say</h2>
      <p class="lede">We average the latest vote shares from ${SUM.polls.filter((p) => p.vote.NDA && !p.skip).length} pollsters: <b>NDA ${SUM.poll.NDA.toFixed(1)}%</b>, <b>INDIA ${SUM.poll.INDIA.toFixed(1)}%</b>, <b>BSP ${SUM.poll.BSP.toFixed(1)}%</b>. Voters who named no one are then split evenly between the two main sides, which leaves the gap unchanged.</p>
      <div class="tbl-wrap"><table><thead><tr><th>Published</th><th>Pollster</th><th class="hide-sm">Fieldwork</th><th class="num hide-sm">Sample</th><th class="num">NDA</th><th class="num">INDIA</th><th class="num">BSP</th><th class="num">NDA seats</th><th class="num">INDIA seats</th></tr></thead><tbody>
      ${SUM.polls.map((p) => `<tr${p.skip ? ' class="skip"' : ''}><td class="mono" style="white-space:nowrap">${day(p.date, DM)}</td><td>${ext(p.url, esc(p.agency))}${p.note ? `<div class="small muted">${esc(p.note)}</div>` : ''}</td><td class="small hide-sm">${esc(p.fieldwork || '—')}</td><td class="num hide-sm">${p.n ? nf(p.n) : '—'}</td>${['NDA', 'INDIA', 'BSP'].map((b) => `<td class="num">${p.vote[b] != null ? p.vote[b].toFixed(1) + '%' : '—'}</td>`).join('')}<td class="num">${p.seats.NDA ?? '—'}</td><td class="num">${p.seats.INDIA ?? '—'}</td></tr>`).join('')}
      <tr class="sum"><td class="mono" style="white-space:nowrap">${day(SUM.asOf, DM)}</td><td><b>This forecast</b><div class="small muted">Median seats, undecided voters shared out.</div></td><td class="hide-sm"></td><td class="hide-sm"></td>${['NDA', 'INDIA', 'BSP'].map((b) => `<td class="num"><b>${SUM.target[b].toFixed(1)}%</b></td>`).join('')}<td class="num"><b>${S.NDA.median}</b></td><td class="num"><b>${S.INDIA.median}</b></td></tr>
      </tbody></table></div>
      <p class="small muted">${esc(SUM.pollsLeftOut)}</p>
      <h3 style="margin-top:22px">How far off have UP polls been?</h3>
      <div class="tbl-wrap"><table><thead><tr><th>Election</th><th>Polls had</th><th>Result</th><th class="num">Missed the lead by</th></tr></thead><tbody>
      ${SUM.pollRecord.map((r) => `<tr><td><b>${esc(r.election)}</b><div class="small muted">${esc(r.basis)}</div></td><td>${esc(r.polled)}</td><td>${esc(r.result)}</td><td class="num"><b>${r.miss.toFixed(1)}</b> pts</td></tr>`).join('')}
      </tbody></table></div>
      <p class="small muted">That record is why today's ${pollLead.toFixed(1)}-point lead gives the NDA only a ${pc(pm.NDA)} chance of a majority.</p>
    </section>

    <section class="card">
      <span class="tag ink">State of play</span>
      <h2>Alliances and facts</h2>
      <div class="ally">${['NDA', 'INDIA', 'BSP', 'SPM'].map((b) => { const a = SUM.alliances[b]; return `<div style="--c:${C[b]}"><h3>${esc(a.label)}</h3><div class="small mono muted">${esc(a.parties.join(', '))}</div><p class="small">${esc(a.note)}${src(a.source)}</p></div>`; }).join('')}</div>
      <ul class="facts">${SUM.keyFacts.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>
    </section>`;
    wireSearch($('#heroSearch'));
    histogram($('#hist'));
    Object.entries(LEADERS).forEach(([k, L]) => drawTurf($('#turf-' + k), L));
    drawMap($('#map'), 'forecast');
    strip($('#strip'));
    $$('#mapMode button').forEach((b) => b.addEventListener('click', () => {
      $$('#mapMode button').forEach((x) => x.classList.toggle('on', x === b));
      $('#mapLegend').innerHTML = mapLegend(b.dataset.m); drawMap($('#map'), b.dataset.m);
    }));
    // what-if
    const m0 = +(SUM.target.NDA - SUM.target.INDIA).toFixed(1), b0 = +SUM.target.BSP.toFixed(1);
    const M = $('#wiM'), B = $('#wiB');
    let raf = 0, apart = false;
    const upd = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(updNow); };
    const updNow = () => {
      const m = +M.value, b = +B.value; const c = whatIf(m, b, apart);
      $('#wiMv').textContent = m > 0 ? `NDA +${m.toFixed(1)} pts` : m < 0 ? `INDIA +${Math.abs(m).toFixed(1)} pts` : 'Level';
      $('#wiBv').textContent = b.toFixed(1) + '%';
      $('#wiBar').innerHTML = seatBar(c);
      const lead = c.NDA >= MAJ ? 'an NDA majority' : c.INDIA >= MAJ ? 'an INDIA majority' : 'a hung assembly';
      $('#wiNote').innerHTML = `<b>On average, ${lead}.</b> If the vote landed exactly here, the NDA would win a majority in ${pc(c.pNDA)} of quick re-runs and INDIA in ${pc(c.pINDIA)}; the rest are hung. Regional and local swings still vary.${apart ? ` With the two parties apart, ${SUM.split.cost} points of the SP-led vote go to Congress candidates who are unlikely to win.` : ''}`;
    };
    const setApart = (v) => { apart = v; $$('#wiS button').forEach((x) => x.classList.toggle('on', (x.dataset.s === '1') === v)); };
    M.value = m0; B.value = b0; updNow();
    M.addEventListener('input', upd); B.addEventListener('input', upd);
    $$('#wiS button').forEach((x) => x.addEventListener('click', () => { setApart(x.dataset.s === '1'); upd(); }));
    $('#wiReset').addEventListener('click', () => { M.value = m0; B.value = b0; setApart(false); upd(); });
    $('#trySplit').addEventListener('click', () => { setApart(true); updNow(); $('#whatif').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
  }

  function miniCard(s, own) {
    const top = BLOCS.filter((b) => s.prob[b] >= 0.01).sort((a, b) => s.prob[b] - s.prob[a]).slice(0, 2);
    const cands = top.map((b) => s.cands.find((c) => c.bloc === b)).filter(Boolean), m = s.mla;
    const line = own != null ? `<b>${esc(m.name)}</b> (${esc(m.partyNow)}): ${pc(own)} chance the ${BL[m.bloc] || m.bloc} side keeps it<br>` : m.role ? `<b>${esc(m.role)}</b><br>` : '';
    return `<a class="mini" href="${seatLink(s)}"><div class="t"><b>${esc(s.name)}</b><small>#${s.no} · ${esc(s.district)}</small></div>
      <div class="who">${line}${cands.map(candText).join(' vs ')}</div>
      ${pbar(s.prob)}<div class="pl">${top.map((b) => `<span style="color:${C[b] === C.OTH ? 'var(--ink-2)' : 'var(--ink)'}">${BL[b]} ${pc(s.prob[b])}</span>`).join('')}</div>
      <div style="margin-top:8px">${rateChip(s)}${s.flip ? ` <span class="flag amber">flip ${esc(s.flip.replace('SPM', 'Azad–Owaisi'))}</span>` : ''}${m.status === 'defected' ? ' <span class="flag red">MLA switched</span>' : ''}${m.status === 'vacant' ? ' <span class="flag gray">vacant</span>' : ''}</div></a>`;
  }

  // ---------------------------------------------------------------- all seats
  function viewSeats(app, params) {
    const regions = [...new Set(SEATS.map((s) => s.region))];
    const districts = [...new Set(SEATS.map((s) => s.district))].sort();
    const ratings = RATING_ORDER.filter((r) => SEATS.some((s) => s.rating === r));
    const parties = [...new Set(SEATS.map((s) => s.mla.partyNow))].sort();
    const st = { q: params.get('q') || '', region: params.get('region') || '', district: params.get('district') || '', rating: params.get('rating') || '', party: params.get('party') || '', sort: params.get('sort') || 'no', dir: 1 };
    const setKey = LEADERS[params.get('set')] ? params.get('set') : '', setNos = setKey ? new Set(turfSeats(LEADERS[setKey]).concat(LEADERS[setKey].pins.map((n) => BYNO[n])).map((x) => x.no)) : null;
    const flipTo = params.get('flip') || '';
    app.innerHTML = `<section class="card"><span class="tag ink">All constituencies</span><h2>403 seats, one table</h2>
      <p class="lede">Filter by region, district, rating or the MLA's party. Click a row for its candidates, MLA record, past results and how we got the number.</p>
      ${setKey ? `<div class="set-banner" style="border-color:${C[LEADERS[setKey].bloc]}"><b>${esc(LEADERS[setKey].name)}'s turf:</b> ${esc(LEADERS[setKey].turf.label)} + key seats <a href="#/seats">Clear ✕</a></div>` : ''}
      ${flipTo ? `<div class="set-banner"><b>Projected to flip to ${esc(BL[flipTo] || flipTo)}</b>, measured against the 2022 winner's alliance today <a href="#/seats">Clear ✕</a></div>` : ''}
      <div class="filters">
        <input id="fq" type="search" placeholder="Seat, MLA or candidate…" value="${esc(st.q)}">
        <select id="fr"><option value="">All regions</option>${regions.map((r) => `<option ${r === st.region ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select>
        <select id="fd"><option value="">All districts</option>${districts.map((r) => `<option ${r === st.district ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select>
        <select id="ft"><option value="">All ratings</option>${ratings.map((r) => `<option value="${esc(r)}" ${r === st.rating ? 'selected' : ''}>${esc(r.replace('SPM', 'Azad–Owaisi'))}</option>`).join('')}</select>
        <select id="fp"><option value="">MLA: any party</option>${parties.map((r) => `<option ${r === st.party ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select>
        <span class="count" id="fc"></span>
      </div>
      <div class="tbl-wrap"><table><thead><tr>
        <th class="sort num" data-k="no">#</th><th class="sort" data-k="name">Constituency</th><th class="hide-sm">District</th><th class="sort hide-xs" data-k="mla">MLA (party)</th>
        <th class="sort num hide-sm" data-k="m22">2022 margin</th><th class="hide-sm">2024 LS lead</th><th class="sort" data-k="nda">Win probability</th><th class="sort hide-xs" data-k="rating">Rating</th></tr></thead><tbody id="tb"></tbody></table></div></section>`;
    const tb = $('#tb');
    const keyf = { no: (s) => s.no, name: (s) => s.name, mla: (s) => s.mla.name, m22: (s) => s.r2022.marginPct, nda: (s) => s.prob.NDA - s.prob.INDIA, rating: (s) => RATING_ORDER.indexOf(s.rating) };
    const render = () => {
      const q = st.q.toLowerCase();
      let rows = SEATS.filter((s) => (!setNos || setNos.has(s.no)) && (!flipTo || (s.flip && s.flip.endsWith(flipTo))) && (!st.region || s.region === st.region) && (!st.district || s.district === st.district) && (!st.rating || s.rating === st.rating) && (!st.party || s.mla.partyNow === st.party)
        && (!q || s.name.toLowerCase().includes(q) || s.mla.name.toLowerCase().includes(q) || s.cands.some((c) => c.st !== 'tba' && c.name.toLowerCase().includes(q)) || String(s.no) === q));
      const kf = keyf[st.sort] || keyf.no;
      rows.sort((a, b) => { const x = kf(a), y = kf(b); return (x < y ? -1 : x > y ? 1 : 0) * st.dir; });
      $('#fc').textContent = rows.length + ' seats';
      tb.innerHTML = rows.map((s) => {
        const top = BLOCS.filter((b) => s.prob[b] >= 0.01).sort((a, b) => s.prob[b] - s.prob[a]).slice(0, 2);
        const mla = `${esc(s.mla.name)} ${partyChip(s.mla.partyNow)}${s.mla.status === 'vacant' ? ' <span class="flag gray">vacant</span>' : s.mla.status === 'defected' ? ' <span class="flag red">ex-SP</span>' : ''}`;
        return `<tr class="link" data-no="${s.no}"><td class="num mono">${s.no}</td><td><b>${esc(s.name)}</b><div class="only-xs small">${mla}</div></td><td class="hide-sm">${esc(s.district)}</td>
        <td class="hide-xs">${mla}</td>
        <td class="num hide-sm mono">${nf(s.r2022.margin)}<div class="small muted">${s.r2022.marginPct.toFixed(1)}%</div></td>
        <td class="hide-sm">${partyChip(s.ls2024.w)} <span class="small muted mono">+${s.ls2024.marginPct.toFixed(1)}</span></td>
        <td>${pbar(s.prob)}<div class="small mono">${top.map((b) => `${BL[b]} ${pc(s.prob[b])}`).join(' · ')}</div><div class="only-xs">${rateChip(s)}</div></td><td class="hide-xs">${rateChip(s)}</td></tr>`;
      }).join('') || '<tr><td colspan="8" class="muted">No seats match these filters.</td></tr>';
      const p = new URLSearchParams(); if (setKey) p.set('set', setKey); if (flipTo) p.set('flip', flipTo); ['q', 'region', 'district', 'rating', 'party'].forEach((k) => st[k] && p.set(k, st[k])); if (st.sort !== 'no') p.set('sort', st.sort);
      history.replaceState(null, '', '#/seats' + (p.toString() ? '?' + p : ''));
    };
    $('#fq').addEventListener('input', (e) => { st.q = e.target.value; render(); });
    [['#fr', 'region'], ['#fd', 'district'], ['#ft', 'rating'], ['#fp', 'party']].forEach(([id, k]) => $(id).addEventListener('change', (e) => { st[k] = e.target.value; render(); }));
    $$('th.sort').forEach((th) => th.addEventListener('click', () => { const k = th.dataset.k; st.dir = st.sort === k ? -st.dir : (k === 'nda' ? -1 : 1); st.sort = k; render(); }));
    tb.addEventListener('click', (e) => { const tr = e.target.closest('tr[data-no]'); if (tr) location.hash = '#/seat/' + tr.dataset.no; });
    render();
  }

  // ---------------------------------------------------------------- one seat
  function ring(score) {
    const r = 38, c = 2 * Math.PI * r, v = Math.max(0, Math.min(100, score || 0));
    const col = v >= 70 ? '#1f7a4d' : v >= 55 ? '#5fae74' : v >= 40 ? '#d9a21b' : '#c8352b';
    return `<svg class="ring" viewBox="0 0 92 92" role="img" aria-label="Re-election strength ${v} out of 100"><circle cx="46" cy="46" r="${r}" fill="none" stroke="#e7e5dd" stroke-width="9"/><circle cx="46" cy="46" r="${r}" fill="none" stroke="${col}" stroke-width="9" stroke-dasharray="${(c * v) / 100} ${c}" transform="rotate(-90 46 46)" stroke-linecap="round"/><text x="46" y="53" text-anchor="middle" style="font-family:var(--display);font-size:24px;fill:#14151a">${v}</text></svg>`;
  }
  function voteRows(sh, keys) {
    const mx = Math.max(...keys.map((k) => sh[k] || 0), 1);
    return keys.map((k) => `<div class="vs-row"><span>${esc(BL_LONG[k] || k)}</span><div class="track"><div class="fill" style="width:${((sh[k] || 0) / mx) * 100}%;background:${C[k] || C.OTH}"></div></div><span class="n">${pct1(sh[k])}</span></div>`).join('');
  }
  function resultTable(cands, opts = {}) {
    return `<div class="tbl-wrap"><table><thead><tr><th>Candidate</th><th>Party</th>${opts.votes !== false ? '<th class="num">Votes</th>' : ''}<th class="num">Share</th></tr></thead><tbody>${cands.map((c, i) => `<tr><td>${i === 0 ? '<b>' : ''}${esc(c.n || '—')}${i === 0 ? '</b> <span class="flag blue">won</span>' : ''}</td><td>${partyChip(c.p)}</td>${opts.votes !== false ? `<td class="num mono">${nf(c.v)}</td>` : ''}<td class="num mono">${pct1(c.pct)}</td></tr>`).join('')}</tbody></table></div>`;
  }

  function viewSeat(app, no) {
    const s = BYNO[no]; if (!s) { app.innerHTML = '<div class="card"><h2>Seat not found</h2><p><a href="#/seats">Back to all seats</a></p></div>'; return; }
    const top = s.lead, m = s.mla;
    const blocsShown = BLOCS.filter((b) => s.proj[b] >= 0.5 && (b !== 'OTH' || s.othCan || s.proj.OTH > 4));
    const sp = m.scoreParts;
    const flags = [];
    if (m.role) flags.push(`<span class="flag blue">${esc(m.role)}</span>`);
    if (m.status === 'defected') flags.push('<span class="flag red">Switched SP → BJP</span>');
    if (m.status === 'rebel') flags.push('<span class="flag amber">Cross-voted in 2024</span>');
    if (m.status === 'vacant') flags.push('<span class="flag gray">Seat vacant</span>');
    if (m.crim) flags.push(`<span class="flag red">${m.crim} declared criminal case${m.crim > 1 ? 's' : ''}</span>`);
    if (m.ticketRisk) flags.push(`<span class="flag ${m.ticketRisk === 'High' ? 'red' : m.ticketRisk === 'Medium' ? 'amber' : 'gray'}">Ticket risk: ${m.ticketRisk}</span>`);
    if (m.terms >= 2) flags.push(`<span class="flag gray">${m.terms} wins here since 2012</span>`);
    const prev = BYNO[no - 1], next = BYNO[no + 1];
    const reg = s.reserved ? ` · Reserved (${s.reserved})` : '';
    app.innerHTML = `
    <div class="crumbs"><a href="#/">Forecast</a> / <a href="#/seats?region=${encodeURIComponent(s.region)}">${esc(s.region)}</a> / <a href="#/seats?district=${encodeURIComponent(s.district)}">${esc(s.district)}</a> / #${s.no}</div>
    <section class="card shadow">
      <div class="seat-head">
        <div><span class="tag ink">Constituency #${s.no}</span><h1 style="margin-top:12px">${esc(s.name)}</h1>
          <div class="meta">${esc(s.district)} district · ${esc(s.region)} · ${esc(s.pc)} Lok Sabha${reg}</div></div>
        <div class="verdict"><div class="small mono muted">MOST LIKELY WINNER</div><div class="pc" style="color:${C[top] === C.OTH ? 'var(--ink)' : C[top]}">${pc(s.prob[top])}</div><div style="font-family:var(--display);text-transform:uppercase">${esc(BL_LONG[top])}</div><div style="margin-top:6px">${rateChip(s)}</div></div>
      </div>
      <div style="margin-top:18px">${pbar(s.prob)}</div>
      <p class="analysis" style="margin-top:18px">${esc(s.analysis)}</p>
    </section>

    <div class="cols">
      <div>
        <section class="card">
          <span class="tag">Prospective candidates</span><h2>Who's in the race</h2>
          <p class="small muted">The win chance belongs to the alliance, not the person. Where a party has not named anyone, we show its sitting MLA or whoever stood for it last time, as a guide only.</p>
          ${s.cands.map((c) => { const [col, lab] = ST[c.st]; return `<div class="cand ${c.st}"><div class="stripe" style="background:${C[c.bloc]}"></div><div><div class="nm">${esc(c.name)} <span class="flag ${col}">${lab}</span></div><div class="sub">${esc(c.party)}${c.bloc !== 'BSP' ? ' · ' + esc(BL_LONG[c.bloc]) : ''}</div><div class="sub2">${esc(c.date ? `${c.status}${c.st === 'incharge' ? ' since ' : ', '}${when(c.date)}` : c.status)}.${c.note ? ' ' + esc(c.note.replace(/\.?$/, '.')) : ''}${src(c.url)}</div></div><div class="p">${c.prob < 0.005 ? '&lt;1%' : pc(c.prob)}<small>win chance</small></div></div>`; }).join('')}
        </section>
        <section class="card">
          <span class="tag ink">Projected vote share</span><h2>2027 projection</h2>
          ${voteRows(s.proj, blocsShown)}
          <p class="small muted" style="margin-top:12px">This seat's 2022 assembly vote and 2024 Lok Sabha vote, each moved to today's poll average and then blended.</p>
          <details style="margin-top:8px"><summary class="small mono" style="cursor:pointer">Show model inputs</summary>
            <h3 style="margin-top:14px">From the 2022 assembly result</h3>${voteRows(s.base.a2022, blocsShown)}
            <h3 style="margin-top:14px">From the 2024 Lok Sabha segment</h3>${voteRows(s.base.ls2024, blocsShown)}
            ${s.adj.length ? `<h3 style="margin-top:14px">Adjustments</h3><ul class="small">${s.adj.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>` : ''}
          </details>
        </section>
      </div>
      <div>
        <section class="card">
          <span class="tag">${m.status === 'vacant' ? 'Last MLA' : 'Sitting MLA'}</span><h2>${esc(m.name)}</h2>
          <div>${partyChip(m.partyNow)} ${m.party2022 !== m.partyNow ? `<span class="small muted">elected for the ${esc(m.party2022)}</span>` : ''}</div>
          <div style="margin:10px 0">${flags.join('')}</div>
          ${m.note ? `<div class="note">${esc(m.note)}</div>` : ''}
          ${m.score != null ? `<div class="score">${ring(m.score)}<div><div style="font-family:var(--display);text-transform:uppercase">Re-election strength</div><div class="small muted">Out of 100: last winning margin (30%), the 2024 vote in this seat (25%), wins here since 2012 (15%) and our 2027 projection for the MLA's alliance (30%).</div></div></div>
          <div class="small">${[['Last margin', sp.margin2022], ['2024 vote', sp.segment2024], ['Past wins', sp.trackRecord], ['2027 projection', sp.projection]].map(([k, v]) => `<div class="vs-row" style="grid-template-columns:110px minmax(0,1fr) 40px"><span>${k}</span><div class="track"><div class="fill" style="width:${v}%;background:var(--ink-2)"></div></div><span class="n">${v}</span></div>`).join('')}</div>` : ''}
          <h3 style="margin-top:16px">From the 2022 affidavit</h3>
          ${m.crim != null ? `<div class="kv"><div><div class="k">Criminal cases</div><div class="v" style="color:${m.crim ? 'var(--red)' : 'inherit'}">${m.crim}</div></div><div><div class="k">Education</div><div class="v">${esc(m.edu)}</div></div><div><div class="k">Total assets</div><div class="v">${rupees(m.assets)}</div></div><div><div class="k">Liabilities</div><div class="v">${rupees(m.liab)}</div></div></div>
          <p class="small muted">Self-declared in the 2022 nomination affidavit (MyNeta / ADR). Cases are pending cases, not convictions. ${m.myneta ? `<a href="https://myneta.info/uttarpradesh2022/candidate.php?candidate_id=${m.myneta}" target="_blank" rel="noopener">View affidavit →</a>` : ''}</p>`
            : `<p class="small muted">${m.status === 'vacant' ? 'The seat is vacant.' : 'Elected in a bypoll, so there is no 2022 winner’s affidavit to show.'}</p>`}
        </section>
        <section class="card">
          <span class="tag ink">Track record</span><h2>Past results</h2>
          <div class="small mono muted">2024 LOK SABHA · ${esc(s.ls2024.pc)} segment</div>
          <p style="margin:4px 0 14px">${partyChip(s.ls2024.w)} ${pct1(s.ls2024.wp)} vs ${partyChip(s.ls2024.r)} ${pct1(s.ls2024.rp)}, margin <b>${nf(s.ls2024.margin)}</b> votes</p>
          ${s.bypoll ? `<div class="small mono muted">${s.bypoll.year} BYPOLL</div>${resultTable(s.bypoll.cands, { votes: false })}<div style="height:14px"></div>` : ''}
          <div class="small mono muted">2022 ASSEMBLY · turnout ${pct1(s.r2022.turnout)}</div>
          ${resultTable(s.r2022.cands.filter((c) => c.p !== 'NOTA').slice(0, 5))}
          <div style="height:14px"></div>
          <div class="small mono muted">WINNERS SINCE 2012</div>
          <div class="tbl-wrap"><table><tbody>${s.hist.map((h) => `<tr><td class="mono" style="white-space:nowrap">${h.y}${h.by ? ' <span class="muted">bypoll</span>' : ''}</td><td>${esc(h.n)}</td><td>${partyChip(h.p)}</td></tr>`).join('')}</tbody></table></div>
        </section>
      </div>
    </div>

    <section class="card"><span class="tag ink">Where it sits</span><h2>${esc(s.name)} on the map</h2><div class="map chart" id="smap" style="max-width:760px"></div></section>
    <div class="pager">${prev ? `<a href="#/seat/${prev.no}">← #${prev.no} ${esc(prev.name)}</a>` : '<span></span>'}${next ? `<a href="#/seat/${next.no}">#${next.no} ${esc(next.name)} →</a>` : ''}</div>`;
    drawMap($('#smap'), 'forecast', s.no);
  }

  // ---------------------------------------------------------------- MLA report cards
  function viewMlas(app, params) {
    const list = SEATS.filter((s) => s.mla.status !== 'vacant').map((s) => ({ s, own: s.prob[s.mla.bloc] }));
    const parties = [...new Set(list.map((x) => x.s.mla.partyNow))].sort();
    const st = { q: '', party: params.get('party') || '', sort: params.get('sort') || 'score', dir: params.get('sort') === 'own' ? 1 : -1, flag: params.get('flag') || '' };
    const strongest = [...list].sort((a, b) => b.s.mla.score - a.s.mla.score).slice(0, 5);
    const weakest = [...list].sort((a, b) => a.s.mla.score - b.s.mla.score).slice(0, 5);
    app.innerHTML = `<section class="card hero shadow" style="text-align:left">
      <span class="tag">● ${list.length} sitting MLAs scored</span>
      <h1 style="font-size:clamp(28px,5vw,46px)">MLA REPORT CARDS:<br><span class="grad">WILL YOUR MLA SURVIVE 2027?</span></h1>
      <p class="lede" style="margin-left:0">Each MLA gets a score out of 100, built from their last winning margin, how their alliance did here in the 2024 Lok Sabha vote, how often they have won the seat since 2012, and our 2027 projection. Criminal cases, assets and education come from their own sworn 2022 affidavits.</p>
      <div class="tiles">
        <div class="tile"><div class="k">Strongest</div>${strongest.map((x) => `<div class="small"><a href="${seatLink(x.s)}">${esc(x.s.mla.name)}</a> <span class="muted">${esc(x.s.name)}</span> <b class="mono">${x.s.mla.score}</b></div>`).join('')}</div>
        <div class="tile"><div class="k">Most vulnerable</div>${weakest.map((x) => `<div class="small"><a href="${seatLink(x.s)}">${esc(x.s.mla.name)}</a> <span class="muted">${esc(x.s.name)}</span> <b class="mono">${x.s.mla.score}</b></div>`).join('')}</div>
      </div>
    </section>
    <section class="card"><span class="tag ink">Leaderboard</span><h2>All sitting MLAs</h2>
      <div class="filters"><input id="mq" type="search" placeholder="MLA or seat…"><select id="mp"><option value="">All parties</option>${parties.map((p) => `<option ${p === st.party ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>
      <select id="mf"><option value="">All MLAs</option><option value="crim" ${st.flag === 'crim' ? 'selected' : ''}>With criminal cases</option><option value="risk" ${st.flag === 'risk' ? 'selected' : ''}>BJP: high ticket risk</option><option value="def" ${st.flag === 'def' ? 'selected' : ''}>Switched parties</option><option value="role" ${st.flag === 'role' ? 'selected' : ''}>Ministers & office-holders</option></select><span class="count" id="mc"></span></div>
      <div class="tbl-wrap"><table><thead><tr><th class="sort num" data-k="rank">#</th><th class="sort" data-k="name">MLA</th><th class="sort hide-xs" data-k="seat">Seat</th><th class="sort num" data-k="score">Strength</th><th class="sort num" data-k="own">Hold chance</th><th class="sort num hide-sm" data-k="crim">Cases</th><th class="sort num hide-sm" data-k="assets">Assets</th><th class="hide-sm">Education</th><th class="hide-xs">Flags</th></tr></thead><tbody id="mb"></tbody></table></div>
      <p class="small muted">Hold chance is the chance that the MLA's current alliance keeps the seat in 2027, whoever it fields. Ticket risk is our own estimate, not a party announcement. MLAs elected in bypolls have no 2022 winner's affidavit, so their cases and assets are blank.</p></section>`;
    const kf = { rank: (x) => x.s.mla.score, name: (x) => x.s.mla.name, seat: (x) => x.s.no, score: (x) => x.s.mla.score, own: (x) => x.own, crim: (x) => x.s.mla.crim ?? -1, assets: (x) => x.s.mla.assets ?? -1 };
    const render = () => {
      const q = st.q.toLowerCase();
      let rows = list.filter((x) => (!st.party || x.s.mla.partyNow === st.party) && (!q || x.s.mla.name.toLowerCase().includes(q) || x.s.name.toLowerCase().includes(q))
        && (!st.flag || (st.flag === 'crim' && x.s.mla.crim > 0) || (st.flag === 'risk' && x.s.mla.ticketRisk === 'High') || (st.flag === 'def' && x.s.mla.status === 'defected') || (st.flag === 'role' && x.s.mla.role)));
      const f = kf[st.sort] || kf.score;
      rows.sort((a, b) => { const p = f(a), q2 = f(b); return (p < q2 ? -1 : p > q2 ? 1 : 0) * st.dir; });
      $('#mc').textContent = rows.length + ' MLAs';
      $('#mb').innerHTML = rows.map((x, i) => { const s = x.s, m = s.mla;
        const flags = `${m.role ? `<span class="flag blue">${esc(m.role.split(' (')[0])}</span>` : ''}${m.status === 'defected' ? '<span class="flag red">ex-SP</span>' : ''}${m.status === 'rebel' ? '<span class="flag amber">cross-voted</span>' : ''}${m.ticketRisk === 'High' ? '<span class="flag red">ticket risk</span>' : ''}`;
        return `<tr class="link" data-no="${s.no}"><td class="num mono">${i + 1}</td><td><b>${esc(m.name)}</b> ${partyChip(m.partyNow)}<div class="only-xs small muted">${esc(s.name)}, ${esc(s.district)}</div>${flags ? `<div class="only-xs">${flags}</div>` : ''}</td><td class="hide-xs">${esc(s.name)}<div class="small muted">${esc(s.district)}</div></td>
        <td class="num"><b class="mono" style="color:${m.score >= 70 ? '#1f7a4d' : m.score >= 55 ? '#3c8a52' : m.score >= 40 ? '#9a6b00' : 'var(--red)'}">${m.score}</b></td><td class="num mono">${pc(x.own)}</td>
        <td class="num mono hide-sm" style="color:${m.crim ? 'var(--red)' : 'inherit'}">${m.crim ?? '—'}</td><td class="num mono hide-sm">${m.assets != null ? rupees(m.assets) : '—'}</td><td class="hide-sm small">${esc(m.edu || '—')}</td>
        <td class="hide-xs">${flags}</td></tr>`; }).join('');
      const p = new URLSearchParams(); if (st.party) p.set('party', st.party); if (st.flag) p.set('flag', st.flag); if (st.sort !== 'score') p.set('sort', st.sort);
      history.replaceState(null, '', '#/mlas' + (p.toString() ? '?' + p : ''));
    };
    $('#mq').addEventListener('input', (e) => { st.q = e.target.value; render(); });
    $('#mp').addEventListener('change', (e) => { st.party = e.target.value; render(); });
    $('#mf').addEventListener('change', (e) => { st.flag = e.target.value; render(); });
    $$('th.sort').forEach((th) => th.addEventListener('click', () => { const k = th.dataset.k; st.dir = st.sort === k ? -st.dir : (['name', 'seat'].includes(k) ? 1 : -1); st.sort = k; render(); }));
    $('#mb').addEventListener('click', (e) => { const tr = e.target.closest('tr[data-no]'); if (tr) location.hash = '#/seat/' + tr.dataset.no; });
    render();
  }

  // ---------------------------------------------------------------- method
  function viewMethod(app) {
    const md = SUM.model, b22 = SUM.baseline.S2022, b24 = SUM.baseline.S2024, t = SUM.target, pl = SUM.poll, k = SUM.calibration, H = k.honesty;
    const row = (label, d, spm) => `<tr><td>${label}</td>${['NDA', 'INDIA', 'BSP'].map((b) => `<td class="num">${d[b].toFixed(1)}%</td>`).join('')}<td class="num">${spm}</td></tr>`;
    const list = (a) => `<ul>${a.map((x) => `<li>${x}</li>`).join('')}</ul>`;
    app.innerHTML = `<section class="card prose"><span class="tag ink">Method</span><h2>How the forecast works</h2>
      <p>For each of the 403 seats, the model asks one question: given how this seat has voted and where the state stands now, how likely is each side to win it? It then plays the whole election out ${SUM.sims.toLocaleString('en-IN')} times and counts.</p>

      <h3>1. Start from two real votes</h3>
      <p><b>The 2022 assembly election</b>, with every candidate's votes sorted into today's alliances. The RLD and SBSP fought 2022 alongside the SP and have since joined the NDA. Their voters mostly stayed behind: in 2024 about ${k.transfer.RLD.pct}% of the RLD's vote and ${k.transfer.SBSP.pct}% of the SBSP's followed. What did shift was the wider region, by ${md.regionShift['West UP']} points in West UP and ${md.regionShift.Purvanchal} in Purvanchal. The model uses those measured figures.</p>
      <p><b>The 2024 Lok Sabha election</b>, counted assembly seat by assembly seat. Only the top two parties in each are published, so the BSP's share is estimated from what is left.</p>
      <div class="tbl-wrap"><table><thead><tr><th>Statewide vote</th><th class="num">NDA</th><th class="num">INDIA</th><th class="num">BSP</th><th class="num">Azad–Owaisi</th></tr></thead><tbody>
        ${row('2022, in today’s alliances', b22, '—')}${row('2024 Lok Sabha', b24, '—')}${row('Poll average now', pl, '—')}${row('<b>Starting point for 2027</b>', t, t.SPM.toFixed(1) + '%')}
      </tbody></table></div>

      <h3>2. Move both to today's polls</h3>
      <p>Each vote is shifted to the poll average. Half of the change is the same in every seat; the other half is larger where a party is stronger. The two results are averaged. Seats also drift back toward the typical seat between elections, so each seat's lean is cut by about a fifth.</p>

      <h3>3. Adjust for what is special about a seat</h3>
      ${list([
        `<b>MLAs who switched.</b> The ${k.switchers.n} MLAs who changed sides before 2022 improved their new side's margin by ${k.switchers.marginGain.toFixed(0)} points on average. The four SP MLAs who joined the BJP and may stand again bring it ${md.switcher.toFixed(1)} points of vote.`,
        `<b>National leaders.</b> In Rae Bareli, Varanasi, Kannauj, Lucknow and Nagina a national leader was on the 2024 ballot, so that vote counts for 35% instead of 50%.`,
        `<b>Candidates who changed sides.</b> Where a strong BSP or independent candidate of 2022 has joined one of the two main sides, part of their vote moves too: ${Math.round(k.movers.BSP.follow * 100)}% for the BSP's and ${Math.round(k.movers.OTH.follow * 100)}% for independents, the averages in ${k.movers.BSP.n + k.movers.OTH.n} past cases. This applies in ${esc(md.moved.map((n) => n.replace(/ \(S[CT]\)$/, '')).join(', ').replace(/, ([^,]+)$/, ' and $1'))}.`,
        `<b>Strong outsiders standing again.</b> The Jansatta Dal in Kunda and Babaganj, and Dhananjay Singh in Malhani, have a personal vote that a Lok Sabha election does not show. The 2022 result counts for ${md.wPersonal * 100}% there.`,
        `<b>Bypolls since 2023</b> count for ${md.wBypoll * 100}%, after taking off the ${md.bypollBias} points by which they have favoured the ruling side. Kundarki's 2024 bypoll is left out: it was about 85 points away from the seat's other recent votes.`,
        `<b>No bonus for sitting MLAs.</b> We tested one. In 2022, BJP MLAs who stood again did no better than new BJP faces (${k.incumbents.diff > 0 ? '+' : '−'}${Math.abs(k.incumbents.diff)} points).`])}

      <h3>4. Play it out ${SUM.sims.toLocaleString('en-IN')} times</h3>
      <p>Each run draws a polling miss for the whole state, a swing for each of the seven regions and a swing for every seat, plus separate swings for the BSP, the Azad–Owaisi front and strong independents. Whoever leads in a seat wins it. A seat's win chance is the share of runs that side wins.</p>
      <p class="small muted">Standard deviations: ${md.sdState} points on the statewide lead, ${md.sdRegion} per region, ${md.sdSeat} per seat. The last three UP elections missed the lead by ${(SUM.pollRecord.reduce((a, r) => a + r.miss, 0) / SUM.pollRecord.length).toFixed(0)} points on average.</p>

      <h3>5. Does it work?</h3>
      <p>We gave the method only the 2017 results and the true statewide swing, and asked it to call ${k.seat_2017_2022.n} seats in 2022. It got ${k.seat_2017_2022.right}% right. The harder test is whether its percentages were honest. The version published in November was too sure of itself, so we widened the seat-level error.</p>
      <div class="tbl-wrap"><table><thead><tr><th>When it said</th><th class="num">November version: right</th><th class="num">Now: right</th><th class="num">Seats now in this band</th></tr></thead><tbody>
        ${H.new.map((b) => { const o = H.old.find((x) => x.band === b.band); return `<tr><td>${esc(b.band)}</td><td class="num">${o ? o.got + '%' : '—'}</td><td class="num"><b>${b.got}%</b></td><td class="num">${b.n}</td></tr>`; }).join('')}
      </tbody></table></div>
      <p class="small muted">This checks a forecast made from one past election. The live model averages two, so its seat-level error (${k.drift.seatError} points) is estimated from how well seats hold their lean over time, not tested directly.</p>

      <h3>6. The MLA score</h3>
      <p>Out of 100: 30% last winning margin (25 points or more earns full marks), 25% how the MLA's alliance did here in 2024, 15% wins here since 2012, 30% our 2027 projection. <b>Ticket risk</b> applies to BJP MLAs and counts three warning signs: the NDA trailed here in 2024, the last margin was under 8 points, or the NDA is now below a 50% chance. Two or more is “High”.</p>

      <h3>7. Where the names come from</h3>
      <p>“Announced” means the party has named the person. “Reported” means the press has, and the party has not. “In-charge” means the party has put that person in charge of the seat: the SP in ${SUM.named['INDIA:incharge']} seats, the Azad Samaj Party in ${SUM.named['SPM:incharge']}. The press sees most of them as likely candidates, but neither party has confirmed them. All three link to the source. The BSP calls its ${SUM.named['BSP:announced']} names “in-charge or candidate”; we show them as announced. Where there is no name yet, we show the sitting MLA, or whoever stood for that side last time, marked as such. “SP / INC” means neither has named anyone in a seat the two may still trade: one the SP has offered to Congress, or one in the 17 Lok Sabha constituencies Congress fought in 2024.</p>

      <h3>8. What the model cannot see</h3>
      ${list(['Final candidate lists, rebels and local pacts. These are the biggest source of error in any one seat.',
        'Whether the SP and Congress fight together. The main forecast assumes they do; the what-if on the front page shows the alternative.',
        `The Azad–Owaisi front's real strength. No poll reports it separately, so its ${md.spmShare}% is our assumption.`,
        'The revised voter roll. About 2.04 crore names were removed statewide this year, and the seat-by-seat effect is not in the model.',
        'Caste arithmetic inside a seat, turnout drives and anything that happens after the date at the top of this page.'])}

      <h3 id="updates">Updates and corrections</h3>
      ${SUM.updates.map((u) => `<p><b>${day(u.date)} · ${esc(u.title)}</b></p>${list(u.items.map(esc))}`).join('')}

      <h3>Sources</h3>
      ${list(['<b>Results:</b> Election Commission of India figures for the 2012, 2017 and 2022 assembly elections, bypolls, and the 2024 Lok Sabha vote by assembly segment, collected from Wikipedia. The 2022 votes for the BJP and SP add up exactly to their official totals. The 2024 segment votes add up to the Lok Sabha result in 74 of the 77 constituencies we could check; Ghosi, Badaun and Pilibhit are off by 1.5% of the vote or less.',
        '<b>Past winners:</b> Wikipedia’s assembly member lists, results tables and constituency pages, checked against each other. The party totals match the official 2012 and 2017 results.',
        '<b>Affidavits:</b> MyNeta / Association for Democratic Reforms, 2022 winners.',
        `<b>Polls:</b> ${SUM.polls.map((x) => ext(x.url, esc(x.agency))).join(', ')}.`,
        `<b>News:</b> reports up to ${day(SUM.asOf)}, linked where they are used.`,
        '<b>Boundaries:</b> datta07/INDIAN-SHAPEFILES, simplified.'])}
      <p class="small muted">To rebuild: <span class="mono">python3 pipeline/calibrate.py && python3 pipeline/build_model.py</span>. Inputs are in <span class="mono">pipeline/sources/</span>.</p></section>`;
  }

  // ------------------------------------------------------------------ router
  function route() {
    hideTip();
    const app = $('#app');
    const h = location.hash.replace(/^#\/?/, '');
    const [path, qs] = h.split('?');
    const params = new URLSearchParams(qs || '');
    const parts = path.split('/').filter(Boolean);
    const r = parts[0] || 'home';
    $$('nav.main a').forEach((a) => a.classList.toggle('on', a.dataset.r === (r === 'seat' ? 'seats' : r)));
    if (r === 'seat') viewSeat(app, +parts[1]);
    else if (r === 'seats') viewSeats(app, params);
    else if (r === 'mlas') viewMlas(app, params);
    else if (r === 'method') viewMethod(app);
    else viewHome(app);
    const s = r === 'seat' && BYNO[+parts[1]];
    document.title = s ? `${s.name} 2027: ${BL[s.lead]} ${pc(s.prob[s.lead])} — UP 2027 Forecast` : 'UP 2027 Forecast — Seat-by-seat prediction for all 403 constituencies';
    if (!history.state || history.state.r !== h) window.scrollTo(0, 0);
    const to = params.get('to') && document.getElementById(params.get('to')); if (to) to.scrollIntoView();
  }

  load().then(() => { wireSearch($('#topSearch')); window.addEventListener('hashchange', route); route(); })
    .catch((e) => { $('#app').innerHTML = `<div class="card"><h2>Couldn't load data</h2><p class="muted">${esc(e.message)}. If you opened index.html directly from disk, serve the folder instead (e.g. <span class="mono">python3 -m http.server</span>).</p></div>`; });
})();
