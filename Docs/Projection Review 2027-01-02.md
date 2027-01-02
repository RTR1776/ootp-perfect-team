# Projection review, 2027-01-02

L.J.: "I want a overall review of our projections and want you to see if any areas to improve the projection engine."

**Verdict.** The projections are good and near the limit of what ratings plus results can say. Three real errors turned up, all small, and all three are now built (see "Built" below). A fourth finding was wrong: the six files under old event names were copies of files already counted.

Data: every line on file through 12-31, 158 series, 53M PA and 54M BF. Each test holds out the event being predicted; "x/40" is how many of 40 half-samples of events got better (house bar 37). Scripts: `web/scripts/model-review/projection-review/`.

## How good it is now

Lines of 300+ PA or BF, compared within each event. The record leaves the event itself out. "Most possible" is the correlation a perfect engine would reach given the luck in the lines.

| | Ratings only | With record | Most possible | Share reached |
|---|---|---|---|---|
| Bats, wOBA | .772 | **.796** | .841 | 95% |
| Arms, runs allowed | .593 | **.602** | .660 | 91% |

- Spread is right: slope 1.01 bats, .97 arms (1.00 is perfect).
- Typical miss once luck is out: about 4 runs per 700 for a bat, 3.4 for an arm.
- **The misses don't follow a card around.** With the record on, a card's miss in one event says nothing about its miss in another (r -.03 bats, -.04 arms), so there is no class of cards it keeps getting wrong.
- A card with little record is priced less well: bats .710, arms .485.

## Three real errors, and one that was not

| | What is wrong | Size | Full engine, held out |
|---|---|---|---|
| 1. Live cards' record | `card-record.mts` compares old results with today's ratings, not the ratings he had then | Live bats: the record now makes them worse (r .497 to .489); fixed, .502. Live arms .419 to .425 | bats and arms 40/40 |
| 2. Variants | The calibration shrinks the boost too much. Same card, same event: bats gain 7.9 and are priced at 6.7; arms 5.4 and 4.5 | +1.2 bats, +0.9 arms | bats 38/40, arms 40/40 |
| 3. Left-side bats | Every bat is priced against the same average arm, but right-handers' Control is 90 against left-side bats and 101 against right-side (Stuff 93 and 102). So they walk about 9% more than priced | vs RHP: +1.8 lefty, +2.0 switch. vs LHP: -1.6, -1.1 | 36/40 (ratings only, 40/40) |
| 4. ~~Six files under an old event name~~ | **Wrong.** The first version said 297,000 PA never reached the record. The import log's file hashes show every one is byte for byte a file already counted under the event's own name. Joining them would have counted that play twice | none | |

1 to 3 together: bats .7958 to .7971, arms .6015 to .6042, both 40/40.

Notes:
- **3** uses the sizes already in the league model (`LEAGUE_PLATOON`, 2026-10-14). It was kept out of the tournament model then because platooning could have explained it. It doesn't: switch hitters with no split show it too (+1.3), it is in the league's split exports (walks +9 to +10% vs RHP, nothing vs LHP), and the arms' split ratings give the cause.
- **4**: the dates misled me. Those files carry a fallback date, so they looked like separate days. The same hashes show four more old names (`openheart`, `ashhslots`, `c4q5`, three runs of `silverandfriends`) and Time Travelers #118, a copy of #117. The last two are counted twice in the record today.

## Built, 2027-01-02

| | State | Where |
|---|---|---|
| 1. Live cards' record | **On.** `card-record.json` rebuilt, with play through 1-2 | `scripts/card-record.mts` |
| 2. Variant term | Built, **off** until the Mac win test | `card-terms.ts`, `NEXT_PUBLIC_OOTP_VARIANT_TERM=1` to try it |
| 3. Hand term | Built, **off** until the Mac win test | `card-terms.ts`, `NEXT_PUBLIC_OOTP_HAND_TERM=1` to try it |
| 4. Files filed twice | The importer now reads one copy. Takes effect at the next full import on the Mac, which also clears the rows under old names | `scripts/import-observed.ts`, `ingest/duplicate-exports.ts` |

Switching 2 or 3 on for good means changing its default and rerunning `pnpm model:record`; a test fails until both are done, because a record measured without the term would pay for it twice. `Run Win Tests.command` now makes those two builds and compares them (tests 5 and 6).

**Second read (`checker`, 2027-01-02).** With both terms off, 290,112 prices came out identical to the old code. It also found:
- **Two old formats priced in the wrong year**, now fixed in the record: Nightmare Cap before 12-11 (1971, was read as 2010) and Sunday Open Slots before 12-13 (1969, was read as 1987; already wrong in the 12-31 record). A later correction to the event's rules had been saved over its old format in the catalogue. `card-record.mts` now holds those formats itself and leaves out any other series in that state. The gap between price and results fell in both (7.41 to 7.35, and 7.18 to 6.92 runs). The catalogue rows are still wrong.
- Old capped formats were read as uncapped in the record. Fixed.
- A one-series import could have left a copied run under neither name. It now reads both series. Checked on made-up cases only.

## What it does to rosters

Rebuilt on the finished code, nothing saved. "Worth" is the new pick less the old pick, both on the new prices.

| Event | Fix 1: cards changed | Worth | 2 and 3 on: cards changed | Worth |
|---|---|---|---|---|
| Tuesday Live 545 | 3 | **+4.5** | not run | |
| Daily Live Iron 518 | 0 | 0 | not run | |
| Daily Iron Cap 517 | 0 | 0 | 3 | +0.9 |
| Daily Low Diamond Only | 0 | 0 | 1 | +0.2 |
| Daily Silver Slots 521 | 0 | 0 | 1 | 0.0 |
| Daily Early Silver 522 | 0 | 0 | 1 | +0.1 |
| Daily Low Gold Only | 0 | 0 | 0 | 0 |
| Diamond Jumble Slots 531 | 0 | 0 | 0 | +0.1 (order) |

The first version of this table came from a trial patch that read some base copies as variants (the builder gives a card's other copy a negative id). These numbers replace it.

**Team wins**, on the exports in git: on the 11 with known rules neither change helps (hand 17/40, variants 6/40). On all 42, rules known or not, variants 40/40 (+.0014) and hand 28/40 (+.0001). 785 team-events is too few to settle it, and teams with many variants may simply be better run. `Run Win Tests.command` on the Mac has the full archive and should decide 2 and 3.

## Tried, no gain

- **Record weights.** K, the across-1946 share, weighting by similar era, a two-level model: 20+ settings. Best bats +.0007, arms none.
- **Own event counted more.** Bats: no. Arms: 1.5 to 3 times is 40/40 but +.002, and only on FIP, which flatters high-pBABIP arms. Left alone.
- **Machine learning on every rating.** On top of the full engine, bats .7958 to .7987, arms .6015 to .6028. That is the most the ratings have left, for a model nobody could read.
- **Arm ratings refitted:** worse, 0/40. Lefty arms, GB, role, stamina: nothing with the record on. Hold (+0.15 per 10 points) and a wide pHR split (+0.2 per 10) are 40/40 but add .0003 and .0005.
- **Catchers' bats** -1.4 and **speed up to 1945** +0.6 per 10 points: both 39/40 but +.0003 or less. Worth another look only if the bats up to 1945 are reopened (V5's bats failed the win test there, 0 of 40).

## Limits

- Managers choose who plays and against whom, so small gaps between kinds of card can be usage.
- "Most possible" rests on a noise estimate from the lines themselves (292 per root PA for bats, 313 for arms).
- Roster effect checked on eight events.
- The importer change was tested on made-up cases and one dry case, not a full import: the archive is on the Mac.
