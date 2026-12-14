# Tournament projection backtest: what to capture

## Already on hand (2026-12-13 Central)

- The Mac's completed export archive has 1,054 CSVs across 108 filename series.
  Names identify 64 Cap and 207 Slots candidates. These are inventory counts,
  not validated cohorts: some names omit constraints, slots can be reused,
  and the Dec. 7 refresh moved runs between formats.
- Screening the 18 local tournament dumps against slot/run candidates dated
  938 exports uniquely, but none of those matches date from Dec. 7 onward.
  The newest on-disk competitive dump is dated Dec. 7. The next dump is the
  easiest way to link newer files to actual run dates. A date match alone
  does not prove correct rules: slot renames and reused IDs still need review.
- Sample completed exports include CID, card value, variant, split ratings,
  PA/BF, and pitcher wins. Retain the full-field CSV and match the event ID to
  its start and bracket results; do not use file creation time as event time.
- The Mac also has dated roster builds. A saved recommendation is useful as
  a baseline, but it is not proof of the roster that actually entered.
- The repo's 36 Cap export fixtures are useful as smoke-test data, not a
  substitute for unseen rules-verified Cap and Slots samples.

## The missing pieces, in priority order

1. **One copy of the exact rules for each changed event format.** Capture the
   rule screen or text for one frequently played Cap and one Slots tournament,
   with the full event ID and the first run when those rules applied if known.
   Keep the cap or tier quotas, era, park, DH, team count, and roster/refinement
   restrictions. Copy again only when the format changes. Verify suspected
   Dec. 7 boundaries against the exact slot/run and date; disputed exports are
   not valid holdouts.
2. **One pre-entry collection snapshot and the entered roster sheet.** Export
   CID, base/variant, values, split ratings and position ratings before the
   event. Keep the same dated collection snapshot for events until the pool
   changes. Record the actual vL/vR lineups and staff if different from the
   recommendation. This lets us test whether a different recommendation was
   feasible, not just score the cards that happened to play.
3. **After each event, keep the normal full-field export and finish/results.**
   The filing workflow already saves these. No need to re-export old events
   or share credentials. Collect a few consecutive runs in each format, not
   just the good finishes. More repeated events across weeks matter more than
   more cards in a single tournament.

## How to interpret the tests

- **Scoring parity:** confirm the archive harness applies the same Cap rule as
  the builder. Verify a high-rated hitter in capped vs uncapped fixtures and
  ensure a Slots-only event is not automatically treated as a Cap event.
- **Retrospective fit:** if a team score weights by actual PA/BF, label it
  retrospective. Those opportunities were unknown before each event.
- **Forward projection:** freeze rules, candidate pool, chosen roster, and
  observed stats before first pitch. Keep whole events together, train only on
  earlier starts, and report Cap and Slots separately. Compare projected runs
  with observed runs on like-for-like exposures where available and report
  win/finish association separately. Do not treat optimizer points or
  unplayed hypothetical lineups as actual wins.

### Verification commands

Without connecting to the production database, from `web/`:

```sh
node --import tsx --test src/lib/analytics/archive-event-format.test.ts
python3 scripts/model-review/test-wins-ab.py
pnpm typecheck
```

These verify scoring parity and pairing/exclusion logic, not the actual
outcome lift on the archive. The full existing `Run Win Tests.command`
also needs the configured catalogue and card data. Its output is explicitly
retrospective until pre-event inputs are reconstructed.
