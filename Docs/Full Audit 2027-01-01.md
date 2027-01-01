# Full audit: projections, model, builder, results (2027-01-01)

L.J.: "conduct a full analysis of our projections, model, etc. I want to start dominating", then "check all folders and files that are OOTP". Analysis only: no code, roster, database or model change.

**Short answer.** The projections are close to as good as the data allows. What has separated L.J. from the top players is the strength of the rosters he fields and which events he enters, not the card prices. The 12-31 exact builder closes most of the roster gap. Event choice is a smaller gain, and free.

## 1. Where he stands

Opponent-adjusted strength from the community dumps (14,962 tournaments, 9,684 drafts, 3/13 to 12/28). P(win a round) = logistic(his strength − mean strength of everyone still in).

| | Strength | Rank among regulars (300+ series) |
|---|---|---|
| Tournaments, season | +0.60 ± .03 | 121 of 1,417 |
| Tournaments since 10-05 | +0.80 ± .05 | 48 of 913 with 100+ entries (80% range 37 to 71) |
| Tournaments since 11-16 | +0.71 ± .07 | |
| Top 10 players | +1.0 to +1.26 | |
| Drafts, season | +0.25 ± .04 | 208 of 1,375 |

The model was checked independently (checker, 01-01): trained before 11-16 and tested after, the calibration slope is 0.96 to 1.05 for tournaments. For drafts it is only 0.6 to 0.8, so read draft strengths as overstated.

- He went from +0.31 (Aug) to +0.82 (Oct) and has been flat since (+0.70 to +0.84, inside the noise).
- Drafts are mostly luck: the spread between regulars is 0.17, against 0.41 in tournaments.

What strength buys, simulated against the actual fields he enters:

| Strength | Points an entry | Title odds an entry |
|---|---|---|
| +0.50 | 2.57 | 1.6% |
| +0.71 (since 11-16) | 3.30 | 2.7% |
| +0.77 | 3.55 | 3.2% |
| +1.00 | 4.70 | 5.6% |
| +1.25 | 6.13 | 9.2% |

He actually scored 3.22 ± .27 an entry over 405 since 11-16, with 9 titles. That fits +0.71.

## 2. Projections: near the ceiling

- **Forward test** (record frozen at 10/15, 11/8, 11/30; scored on later play only). Bats r 0.720 on ratings alone, 0.750 with the card record. Arms on FIP 0.718 and 0.765. The top 9 delivered what was promised (bats +20.1 promised, +20.9 delivered).
- **Ceiling.** That is 85-90% of the true card-to-card talent in later play. The typical miss left is 4-5 runs per 700 PA for bats and 3 for arms.
- **No meaningful bias** by price, tier, position, era, cap or draft. Small leftovers: variants under-priced (+1.0 bats, +0.5 arms), December arms +1.8 ± .3.
- **September predictions graded** for the first time (`reference/tourney-tests`, snapshots of 9/26 against play since). The blend /build ranks on beat ratings alone for arms in 5 of 6 events (FIP) and for bats in 3 of 6. Only two events have a real sample, and the blend won both on bats and on arms by FIP: Bronze OOTP Era (bats r 0.83 against 0.75, arms 0.49 against 0.35) and Live Plus (0.85 / 0.84, 0.71 / 0.61). Live Diamond has no new export.
- **Limits:** arms were tested on FIP (dated runs allowed aren't stored). The ratings prices are today's model, so only the record part is strictly forward. The record's effect on wins still needs `Run Win Tests.command` on the Mac.

## 3. Do elite players know something the model doesn't?

Mostly no. Over 3,056 team-events, our score for a roster and its owner's season strength correlate at 0.81. Adding who the owner is to the roster score barely improves the prediction (r 0.399 to 0.401). Good players have better rosters by our own numbers.

## 4. Rosters: most of the gap, and the 12-31 rebuild closes most of it

Paper edge = our model's runs a game above the field (bats ×1, starters ×1.5, pen ×2, gloves ×1.5).

| | Paper edge |
|---|---|
| His fielded rosters, Jun-Jul | +0.33 |
| October | +0.53 |
| Early November (best) | +0.69 |
| Since 12-18 | +0.58 |
| Elite players (+0.9 strength and up), Jul-Oct cap exports | about +0.7 to +0.77 |

- **The exact builder:** the 12-31 rebuild gained a median +23 weighted runs on the saved rosters, about **+0.14 a game**. That puts him near +0.7. By the results so far that is worth about +0.1 of strength. There are no results on these rosters yet, and the elite figure comes from older cap exports, so "level with the elite" is an estimate.
- **What is left is cards, not building.** Twelve events rebuilt three ways with the exact search:

| Pool | Median gain | Where |
|---|---|---|
| Every base card in the game | +24 runs (+0.15 a game) | Main Event +91, Wide Open +83 (Perfects); Dank +37; Iron Warriors +18, Late Iron +13; Gold Rush and Goldfather +3 |
| Every base card and every variant | +53 runs (+0.34 a game) | spread across every tier |

- He owns 4,466 of 5,141 cards and 475 variants. In the open Gold events there are almost no base cards left worth buying. Some of the Dank and Iron cards have no ask at all. **Variants are the long-term PP target.**
- **Cheap variants, confirmed by full rebuilds:** Jeff Kent 47 (#86299), Chad Bradford 74 (#86341), Eric O'Flaherty 77 (#86776), Mark Fidrych 84 (#84267) and Hank Blalock 68 (#86433), about 15k PP together on last-10 variant sales. They add 55 runs over 12 events: Low Gold Only +12.8, Dank +6.5, Danksville +6.3, the rest under 6. Small, so no rush.
- J.D. Martinez 44 VAR (23k) adds 29.5 over 11 events. The one-swap scan said 54; on these six cards it ran 1.3 to 1.8 times high, so confirm any buy with a full rebuild.

## 5. Event choice: a small free gain

- **No evidence he is better or worse in particular events** (Live apart). The spread in his per-event results is what luck gives (p = 0.92 since 10-05). Low Silver Only and Nightmare Cap have not been shown to be bad for him. A real spread up to about 0.2 can't be ruled out.
- So among single-category events, the softer field is the better entry. Expected points and title odds at +0.71:

| Enter more | Points | Title | Entered since 11-16 | Instead of | Points | Title | Entered |
|---|---|---|---|---|---|---|---|
| Early Bronze | 4.56 | 4.4% | 4 of 43 | Bronze OOTP Era | 3.47 | 2.0% | 11 |
| Late Bronze | 4.09 | 6.2% | 0 of 43 | Bronze Heart | 3.49 | 2.5% | 17 |
| Diamonds are Forever | 4.18 | 5.6% | 3 of 43 | Low Silver Only | 3.33 | 3.9% | 13 |
| Daily Diamond | 4.00 | 5.6% | 4 of 42 | Silver Snapshots | 3.49 | 2.3% | 23 |
| Iron Dreamland | 4.07 | 5.7% | 0 of 43 | Goldfather II | 3.67 | 2.5% | 17 |
| Iron Lunch | 4.04 | 3.8% | 6 of 42 | | | | |
| Wide Open | 4.05 | 5.6% | 0 of 43 | | | | |

The two sides are lists, not matched pairs: swap within a category he needs.

- **Size:** players of his strength really scored 3.70 ± .09 in the left-hand group against 3.34 ± .07 in his most-played eight, with titles at 4.0% against 2.4%. Call it 10 to 20% more points and about 1.5 times the titles. The order inside the left-hand group is a tie. Category need comes first.
- **Live is not easy points.** The Live fields look weakest, and a first pass of this audit priced them at 4.7 to 4.9 a go. Wrong: players of his strength scored 2.82 ± .24 there, not the 4.64 the model predicted, and he is weaker in Live himself (+0.29 ± .17 against +0.61). A Live daily does score in two categories, so it is worth about 2 × 2.4 to 2.8, and only if he needs both.

## 6. Team weights: leave them, watch the pen

- Fitted on rounds won by 2,510 mapped teams in 36 cap exports and 6 championships, starters come out near 1.5 bat runs. That matches production (1.5).
- The pen first read 2.4 to 3.3 bat runs. **That is inflated.** Losing teams use more pen, and winners use their better arms more. Scored as built, which the result can't change, a pen run is worth about 1.0 to 1.2 bat runs. The checker's range is 1.0 to 1.8. Production uses 1.75 (1.21 for 1977-93), the top of that range.
- L.J.'s own events since June point the same way: within an event, his pen runs haven't paid (−0.50 ± .46 of strength per weighted run) and his glove runs have (1.31 ± .43). Small sample.
- **It doesn't matter for tournament rosters.** Eight events built with the pen at 1.75 and at 1.2: the same 26 cards in six of them (Late Iron, Silver Slots, Wide Open, Iron Warriors, Main Event, Diamond). Open Slots changes 2 cards and Nightmare Cap 6, and the wrong weight costs 1.1 runs at most. Drafts weren't tested; a pick there does trade a reliever against a bat.
- The 12-17 archive study (1977-93 and 1994-2009) probably has the same second leak (inferred, not tested). The archive is on the Mac.

## 7. PTCS 10, last weekend (ends Sunday 1-3)

Lines are from the 12-28 dump and points from day 25, so both may have moved.

| Berth | Needs | Odds |
|---|---|---|
| Iron | 3 to be safe (106, safe at 109) | 84% with Iron Lunch, Late Iron and Iron Dreamland; 96% adding Iron Warriors and Danksville |
| PD Weekly | 11 to the line, 20 to be safe (79, 90 / 99) | 9 more weekly drafts: 72-75% and 39-43%. 7: 55-59% and 25-28%. 4: 27-29% and 9-10% |
| PD Daily | 37 to the line | out of reach |

## 8. What I read, and what I didn't

- **Opened or parsed:** the handoffs, model and engine write-ups, the community dumps, the database, every filed export's record of his own team (1,269), 42 exports in full, the 12-30 win tests, `reference/tourney-tests` and the strategy study.
- **Listed by name, not opened file by file:** most of `Docs/Rosters`, the `Inbox/rosters` load files, `League Data`, the PTCS result screens (already in the database), the pitching-fatigue screenshots, `engine/`, `reference/clubhouse`, the cwhit boards.
- **Not reachable:** `Archive/Completed` (1,233 exports), which is on the Mac.
- League play was not audited.

## 9. Next, in order

1. Play the 12-31 and 01-01 rosters and grade them: strength against +0.71. Six weeks at his pace (about 1,000 series) gives ± .07, so a +0.1 gain will only just show. A few weeks of results will not settle it.
2. Shift spare single-category entries to section 5's left-hand list.
3. On the Mac: `Run Win Tests.command` with the card record on and off, which is its open question on wins. Scoring the pen as built is worth a run only for drafts. A pricing change still needs 37 of 40.
4. PP goes to variants that start in many events. Confirm each with a full rebuild.
