# Builder and engine review, started 2026-12-30 (L.J.: "we need a comprehensive review", "engine as well")

"Engine" here is the run model: card ratings to runs, team weights, track record, gloves. Status: first pass. Figures come from the 42 exports in git unless said.

## Findings so far

0. **The archive's answer, 12-30 22:13 (`Tourney Data/Win Tests/win-tests-2026-12-30.txt`; 206 exports with known rules, 16,872 team-events). It overrides the V5 readings in 1 and 2.**
   - V5's card prices **pass: better in 39 of 40** (0.3630 off, 0.3645 on). Ahead in every era and format group, by 0.0008 to 0.0049; on caps 36 of 40. Up to 1945 the gain is all pitching: its bats alone are worse there, 0 of 40. V5 stays on.
   - Arms by throwing hand: 40 of 40 (+0.0006). No-cap, no-slots events alone 7 of 40.
   - Curved bats: 37 of 40 (+0.0012), exactly the bar; it was 40 of 40 on 950 exports on 11-22.
   - Two limits. 1,027 of 1,233 exports were left out because their rules are not on file for the day they ran. And V5's curves were learned from tournament results before 12-18, so some of the 206 are not a blind test. `wins-ab.py --since=2026-12-18` and `--any-rules` answer both; `Run Win Tests.command` runs them (test 3's date rows, test 4).
1. **Challenger V5 had never been shown to beat the model it replaced** (first read, 42 exports in git; superseded by 0). Default since 12-18 (commit a5565a1); its data was private and the last win test on the archive is 11-22. V5 off against on, 3,580 teams in 42 events, within-event correlation (200 event resamples, 95% range):
   - run differential, production weights: 0.4525 off, 0.4524 on (−0.0030 to +0.0022). No gain.
   - relievers against runs allowed: 0.3816 off, 0.3757 on (−0.0121 to −0.0013). Worse.
   - bats against runs scored: 0.3454 off, 0.3424 on (−0.0058 to −0.0002). Slightly worse.
   - Not covered: its track-record blend (`fieldHistory`), its glove range premium and its pen fatigue cost, which are hand-set constants. The older curves were partly tuned on these same exports, which favours "off". Needs the archive.
2. **The official win test had been broken since 12-13; fixed 12-31 (ea5a763).** `teams.mts` worked out each export's rule label (commit 9b8ad34) but never wrote it to `teams.json`, so `wins-ab.py` left out every export, on the Mac as well. Fixed, and V5 added to `Run Win Tests.command` as test 3. On the 13 cloud exports whose rules are known (975 teams, all caps) V5's card prices are better in **8 of 40** splits, 0.4245 off against 0.4234 on. The bar for adopting a change is 37 of 40. Small and caps only: the archive decides.
3. **Bench seats: the 12-30 fix was not enough; second fix 12-31 (0c19131).** Under the bench rule alone the real cap builds still carried Partridge on all three caps, with Rice, Gore, Lanier and Neale on Iron Cap. The seats are worth under a run each, so which filler lands there is chance. `benchTidy` now gives up at most 1 run over the whole bench for men worth most as a starter: Iron Cap swaps Rice, Neale and Lanier for Walton, Wine and Walls at −15.8 both ways. **Partridge stays**, because the model rates him the best 40-point bat; his record is only 200 PA (.258 wOBA against a .325 field, level with Wine's .257). L.J.'s call whether to ban him (`--ban`); it costs under a run.
4. **`current-rosters --changes` only looked for new cards; it now names rosters older than the builder** and `--stale` rebuilds them (0c19131). Daily Iron Cap had sat at −73.5 against an available −19.4 for nine days. On 12-31 the check also found 30 of 74 live events where an owned card adds 3+ runs: it had not been run across the board since about 12-20.
5. **Fixed 12-30:** bench bats were priced against right-handers only, and bench gloves not at all.
6. **Checked and sound:**
   - Rules: the newest saved roster of all 90 catalogue events keeps its cap, value window, card years, variant cap and size. All have two catchers, a backup at 2B/3B/SS/CF, 4+ starters and 4+ relievers.
   - Card prices against results: over 3,580 teams the predicted and actual run edge agree in every tenth of the field (top tenth +0.78 / +0.78, bottom −1.47 / −1.32).
   - Team weights: a joint fit on the 42 exports gives bats 1.1, gloves 1.4 [0.7, 2.1], starters 0.9 [0.7, 1.1], pen 3.2 [2.6, 3.8], against 1 / 2 / 1.5 / 1.75 in use. The pen figure has the known leak (losing teams use more of their pen; Pen Weight vs Leverage 2026-12-17) and its weight is L.J.'s call. Starters at 1.5 look a little high here; the archive decides.
7. **Our own teams in those 42 exports (37 teams, 537 games):** on paper top 39% of the field on average, and top 39% in results. On paper we were +0.13 runs a game, in results +0.41. So the old cap rosters were middling on paper, not unlucky.

## Running

Every live event (74) scored as saved, then climbed from there on today's cards and rules: how far behind the saved rosters are. Results go to scratch only.

## Still to check

Search quality (seeded against from scratch, repeat runs), V5's track-record blend, range premium and pen fatigue, LHP share by event, park and era, /build's search against the scripts, the draft tool's bench (still bat only).
