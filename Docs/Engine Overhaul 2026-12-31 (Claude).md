# Engine, draft tool and builder overhaul, 2026-12-31

L.J.: "fix everything in the damn app - all of it", after the Laptop 5L draft. This is what was wrong, what changed, and
what each change was tested on. Figures are from the 42 exports in git unless said.

## 1. Card results (`src/lib/analytics/card-record.ts`)

**Wrong:** a card's results only counted in its own event, and thinly. The draft helper ignored them altogether.

**Now:** every card's play in every event is measured against its own price there. The event's own play counts in full,
other events at half, and a quarter of that across the 1946 line. A bat's record outweighs his ratings past 3,000 PA, an
arm's past 10,000 batters. `web/scripts/card-record.mts` writes `web/src/data/card-record.json`; File OOTP Exports now
runs it after the calibration (`pnpm model:record` by hand).

**Tests**
- Earlier play predicting later play, format by format (correlation): arms .562 on ratings alone, .508 on the old blend,
  .604 on the new record. Bats .701, .714, .760.
- Team results, own event left out: 0.4104 to 0.4119, better in 38 of 40 half-samples (the bar is 37).
- Still open: the full archive's verdict. L.J. reruns `Run Win Tests.command`.

## 2. Draft tool

**Wrong:** it dealt imaginary packs from the whole card pool instead of the way the game deals them (12 of each fielding
spot, 30 SP, 30 RP over a draft), scored a card on a small noisy simulation, and ignored results. That gave L.J. Trevor
May and Dooin over Rios in a 1920 deadball draft.

**Now:** each card is scored by how much better the finished 26 is with him, over 40 drafts dealt the game's way
(`src/lib/draft/engine.ts` `adviseDealt`), with his results in that event shown beside him.

**Tests:** identical packs, old tool against new. Laptop 5L +27.8 ± 5.7 runs a team (16 drafts), Put It in the Books
+31.5 ± 4.1 (15 drafts). That is by the app's own ratings, not real wins. `pnpm draft:study` on the Mac is the real check.

## 3. The roster builder (`src/lib/roster-exact.ts`)

**Wrong:** the builder improved a roster one or two cards at a time from a few starting points. It took 18 to 22 minutes
an event and stopped wherever no small swap helped, so nobody could say how far short it was. Separately, /build's Optimise
button handed its search cards with no catcher framing, range, Stuff or ground-ball rating, so it searched on different
scores from the ones the page shows.

**Now:** the whole build is one integer program (roster, both lineups, rotation, pen, bench, cap, tier slots, variants, one
card a player, backups, long men, position floors) solved by HiGHS, an open-source solver. It returns the best roster and
the bound that proves it, in 8 to 25 seconds. It is behind `env-roster.ts`, `current-rosters.ts`, `upgrade:confirm`,
Optimise and Search longer on /build, and the weekly board check. `--search climb` still runs the old search.

- Two steps make it quick. First it allows fractions of players, which takes a second or two and prices every card in every
  slot. Then it solves for whole players among the cards that could still matter. If the answer is within reach of the
  fractional bound, nothing left out can beat it.
- One term is a product (the staff's ground balls against the infielders' range), worth about a run. It is solved by
  repeated straight-line approximation, so "best" there means to within a fraction of a run.
- Where no owned card clears a position floor, it takes the best gloves there are and says so.
- Starters must clear the era's stamina floor inside the search, instead of a swap afterwards.

**Tests:** `roster-exact.test.ts` checks it against every legal roster written out by hand, over random pools: no cap, a
cap, tier slots, backups and long men, catcher rest, range. It agrees to 0.001 runs, or within 1 run where the range
product or a roster without a spare catcher is involved. "Best" always means best **at these prices**. It says nothing about
whether the prices are right; that is what the win tests are for.

**In the running app:** the production build was opened in a browser and Optimise pressed on two events. Daily Wide Open
took 6.5 s and Daily Diamond Cap 9 s. Both gave the same score as the script at the same staff shape (843.4 and 404.9).

## 4. The league roster (`web/scripts/league-exact.mts`, `src/lib/league-exact.ts`)

**Wrong:** league advice came from trying one or two swaps on the roster he has, so a change needing three or four men at
once was never seen.

**Now:** which 14 hitters, and both lineups, are solved together from everything owned; the 12 arms by the existing staff
solver. `pnpm league:exact --add <cards bought since the upload> --try <cards he might buy>`. Writes nothing. Checked
against every legal set by hand in `league-exact.test.ts`.

- On /league-card, "Scan my collection" now also shows **Best team you own** with one button to use it (1.4 s in the running
  app). Locked men stay. The one-card lists are still there underneath.
- An arm under 60 Stamina only relieves, everywhere the league staff is worked out. The line was 25. In 38,000 PEL and HD arm
  lines no regular starter is under 60, and the first run of this tool had Grant Taylor (49) as the number two starter.
- On the 12-30 collection plus Speaker and Marte: hitters 102.8 to 112.9 runs a season (+10.1), arms 18.2 to 22.8 (+4.5).
  Most of it is within the model's noise one man at a time.

## 5. Buying advice

The one-card upgrade scan credits a card with what it adds to a roster that is otherwise fixed, and it did not know about
cards bought since the last upload. It put Pete Crow-Armstrong 105 at about 147 runs over the events checked. Rebuilding
each event with and without him, with Speaker and Marte owned, gives about +58 for him and +69 for Adrian Beltre 104 at
about a third of the price. In the league: +9.5 and +7.9. Any buy over about 100k should be priced by a full rebuild
(`pnpm upgrade:confirm --events … --owned … --have …`), now that a rebuild takes seconds.

## 6. What an independent check found (12-31), and the fixes

A second reader rebuilt the evidence for the five biggest gains and swept all 74. All 74 rosters are legal and owned. Four faults:

1. **The gains were overstated.** Six saved rosters have a different staff shape from the rebuild, and `env-roster` refilled them before
   scoring, so the "saved" score was the refill's. Negro Leagues Slots showed +89.0 where the truth is +22.5; 100 Cap +71.0 where it is
   +25.4. Fixed: the saved roster is now scored exactly as saved, and every rebuild prints a `saved:` and a `gain:` line.
2. **Part of a gain can be order alone.** The same 26 in their best order is now its own number. Saturday Diamond Variety's +35 is +28.6
   order and +6.5 new players; Low Gold Only's +56.6 is +33.1 and +23.5.
3. **Nightmare Cap (569) kept "No LE" from its old format.** 50 Limited Edition cards have played there since 12-11. Lifted in the catalogue
   with `catalogue:set --le-ok`. `pnpm rules:check` now compares every event's rules with the cards teams really fielded; File OOTP Exports runs it
   and prints any stale rule. 569 was the only one.
4. **"The best roster there is" was wrong for Negro Leagues Slots,** by up to 5 runs. With no DH, a two-way starter's days off his
   position were not in the solver's program. They are now, checked against every legal roster by hand, and a board that scores short of the
   program is no longer called proven.

## 7. Every live roster, rebuilt

All 74 current events were rebuilt on the final code with Speaker and Marte owned. All 74 are legal and proven. Against the saved rosters,
scored exactly as saved: +4 to +83 runs, median +23. From new players alone the median is +19; the rest is the same men in a better order.
Largest from new players: Nightmare Cap +80, Low Gold Cap +44, Star-Spangled Negro Leagues +43, Silver and Gold Cap +39, Bronze Rookie
All-Stars +38. Under 5, so ties: Tuesday Live, Live Iron, Low Bronze Only, Rookie Hardware, Live Silver.

These are the app's own runs, part of them from the new prices, and not results. Nightmare Cap is the warning: its 12-17 rebuild also claimed
about +86 and then went out early on 12-18. L.J. had the 69 above 5 runs from new players saved on 12-31; the five ties were left.

## Still open

- The archive's own verdict on the record change and on V5: L.J. reruns `Run Win Tests.command` on the Mac.
- `pnpm draft:study` on the Mac for the draft tool's real percentile.
- 1,027 of 1,233 archive exports are skipped in the win tests because their event has no cap or tier rules on file (about
  53 dated and 14 undated series). They need the rules filled in from the event pages. `wins-ab.py --any-rules`,
  which Run Win Tests runs, scores them without rules in the meantime.
- Pen fatigue was checked and left alone. It is already priced (`challenger-v4.ts` `penPlan`: series length and pitches a day against each
  reliever's Stamina), and the pen's Stamina showed no further effect over 3,779 team-events (`roster-objective.ts` `staminaTerm`).
