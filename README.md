# UP 2027 Forecast

Seat-by-seat forecast of the 2027 Uttar Pradesh Vidhan Sabha election: all 403 constituencies, the sitting MLAs, prospective candidates and win probabilities. It's a static site with no build step, so it can go on GitHub Pages the same way as the MP Transparency Tracker.

## Run locally

```bash
python3 -m http.server 8417
```

Open http://localhost:8417. Opening `index.html` straight from disk won't work, because the browser blocks the `fetch()` calls for the data files.

## Pages (hash routes)

| Route | What it shows |
|---|---|
| `#/` | Headline forecast, seat range, majority odds, what changed since the last update, leaders' home turf, map (forecast / 2022 / 2024 / MLA strength), what-if sliders with an SP–Congress split switch, regions, battlegrounds, MLAs at risk, polls and their track record |
| `#/seats` | Filterable, sortable table of all 403 seats (`?region=`, `?district=`, `?rating=`, `?party=`) |
| `#/seat/N` | One constituency: candidates with win % and how firm each name is (announced, reported, sitting MLA, last candidate), MLA report card, projected vote share, model inputs, results and winners since 2012, map |
| `#/mlas` | MLA leaderboard: Re-election Strength score, hold chance, criminal cases, assets, ticket risk |
| `#/method` | How the model works, how it did when tested on past elections, limits, corrections log, sources |

## Rebuild the forecast

```bash
python3 pipeline/calibrate.py
```

```bash
python3 pipeline/build_model.py
```

The first tests the method on past elections and writes `pipeline/sources/calibration.json`. You only need it again if the past results change. The second reads `pipeline/sources/` and writes `data/seats.json` and `data/summary.json`. Both take a second or two and need numpy.

| Source file | Contents | Origin |
|---|---|---|
| `context2026.json` | Hand-curated research with links: alliances, the SP's seat offer to Congress, polls, defections, vacancies, ministers, news, corrections | News reporting up to 31 Dec 2026 |
| `candidates2027.json` | Every 2027 name we could source, party in-charges included, with its status, date and link | Party lists and news reports |
| `acpages.json` | Full candidate results for 2012, 2017, 2022 and bypolls | Wikipedia constituency pages |
| `winners.json` | Every winner since 2012, bypolls included | Wikipedia lists, tables and constituency pages |
| `r2022.json` | Seat names, districts and turnout for all 403 seats, plus the 2022 top two | ECI via Wikipedia |
| `ls2024.json` | 2024 Lok Sabha result in each assembly segment | ECI Form-20 via Wikipedia |
| `myneta2022.json` | Criminal cases, assets, liabilities and education of 2022 winners | MyNeta / ADR |
| `calibration.json` | What the back-tests measured | `calibrate.py` |

`pipeline/scrapers/` holds the scripts that produced the scraped files.

### To update as the campaign moves

1. In `context2026.json`, add new polls, defections, vacancies, ministers and seat deals. When the SP and Congress agree on seats, replace `seat_offer` with the final split. Add `"skip": true` to a poll to list it without averaging it, and say why in `polls_left_out`. Move the current headline numbers into `previous`, change `as_of`, and rewrite `whats_new` and `next_dates`.
2. In `candidates2027.json`, add each new name with its party, status, date and link. The status is `announced` (the party named the person), `reported` (only the press has) or `incharge` (the party put the person in charge of the seat, so a likely candidate). Don't add a name without a source.
3. Run `build_model.py`. The poll average, projections and seat write-ups all regenerate.
4. In `assets/app.js`, change `DATA_V`; in `index.html`, bump the `?v=` numbers if the script or styles changed. This stops browsers mixing old and new files.
5. If you fixed something that was wrong on the live site, add it to `updates` in `context2026.json`. It appears in the corrections log on the Method page.

## Model, in one paragraph

Each seat gets two starting points: its 2022 assembly result, re-sorted into today's alliances, and its 2024 Lok Sabha result. Both are moved to the current poll average and blended 50/50, and each seat's lean is trimmed by a fifth because leans fade between elections. There are small adjustments for MLAs who switched sides, strong BSP or independent candidates who have since joined one of the main sides, seats where a national leader was on the 2024 ballot, three seats where a strong outsider is standing again, and bypolls. The model then runs 20,000 simulations with a statewide polling error (SD 8 points on the lead), a swing for each of 7 regions (SD 3) and a swing for every seat (SD 10 on the margin). Most of these numbers come from `calibrate.py`; the ones that are judgement calls are marked in `build_model.py`.

Full details are on the Method page.
