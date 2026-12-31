# Builder and engine review, started 2026-12-30 (L.J.: "we need a comprehensive review", "engine as well")

"Engine" here is the run model: card ratings to runs, team weights, track record, gloves. Status: first pass. Figures come from the 42 exports in git unless said.

## Findings so far

1. **Challenger V5 has never been shown to beat the model it replaced.** Default since 12-18 (commit a5565a1); its data was private and the last win test on the archive is 11-22. V5 off against on, 3,580 teams in 42 events, within-event correlation (200 event resamples, 95% range):
   - run differential, production weights: 0.4525 off, 0.4524 on (−0.0030 to +0.0022). No gain.
   - relievers against runs allowed: 0.3816 off, 0.3757 on (−0.0121 to −0.0013). Worse.
   - bats against runs scored: 0.3454 off, 0.3424 on (−0.0058 to −0.0002). Slightly worse.
   - Not covered: its track-record blend (`fieldHistory`), its glove range premium and its pen fatigue cost, which are hand-set constants. The older curves were partly tuned on these same exports, which favours "off". Needs the archive.
2. **The official win test can't run in the cloud.** `wins-ab.py` leaves out all 42 exports as "unresolved/legacy" format, so it compares nothing.
3. **Bench seats: the 12-30 fix was not enough.** Real Iron Cap build from the Partridge roster under the new rule: −15.8 (the saved 3055 scores −19.9 there) and Partridge is still on it, with Del Rice, Gore, Lanier and Neale. The model puts almost no value on the last seats, so it fills them with 40s. Diamond Cap and 100 Cap builds still running.
4. **`current-rosters --changes` only looks for new cards.** A rule or model change leaves every saved roster as "current" (it skipped all three caps after the bench change). Daily Iron Cap sat at −73.5 against an available −19.4 for nine days.
5. **Fixed 12-30:** bench bats were priced against right-handers only, and bench gloves not at all.

## Still to check

Search quality (seeded against from scratch, repeat runs), team weights and the pen (reliever slope reads 4.2 in one-variable tests, against a weight of 1.21–1.85), track-record blend, LHP share by event, gloves, park and era, saved rosters against event rules, predicted against actual finishes, app against scripts, drafts.
