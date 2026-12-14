# OOTP Perfect Team — Optimizer & Draft Assistant

Personal analytics webapp for OOTP 27 Perfect Team: lineup optimization by
tournament context, new-card modeling, tourney meta tracking, and a live
draft assistant. The Next.js app runs locally or hosted, with a password
login and a database for live card, roster and tournament data. Offline model
checks can use the tracked exports without signing in.

**Start with [RUNBOOK.md](RUNBOOK.md)** — the weekly flow as it actually runs
(the three `.command` files, the scripts they call, the defaults and the
validation scripts). The "weekly refresh runbook" section below predates it
and describes the Python `engine` path, which has not been on the weekly path
since 2026-09-07. `Docs/PLAN.md` is the original design; `Docs/PROGRESS.md`
and `Docs/HANDOFF - read me first.md` are history. Dated roster write-ups live
in `Docs/Rosters/`; finished trackers and one-off reports in `Docs/Archive/`.

**Current round:** [December projection and roster-builder handoff](Docs/Handoff%202026-12-13.md) covers setup, verification and next modeling steps.

## Quick start

```bash
# refresh all derived data from the exports in this repo (~9s)
.venv/bin/python -m engine build

# run the app
cd web && pnpm dev        # -> http://localhost:3000
```

## The weekly refresh runbook

1. **Collection changed** (bought/sold cards, new releases): in OOTP, export
   your collection view (ideally with `CID` and `Tier` columns visible) and
   replace `Roster Templates/KC Torrent Current Cards.csv`.
2. **League season ended**: export each league's stats (all/vL/vR) into
   `League Data/<YYYY-MM-DD>/` — one folder per week, named for the week the
   season covers — then load them:

   ```bash
   cd web && pnpm import:league "../League Data/2026-09-06"   # --dry first to eyeball
   ```

   League and split are read from the filename (`ld404_vL.csv` → LD404 / vL;
   OOTP's own `ld404vR_statistics_….csv` works too), and the date comes from
   the folder name. Re-running replaces that week's snapshot rather than
   stacking a duplicate. The `.venv` engine reads the same folders and applies
   the same newest-complete-per-league rule, so both stay in step.
3. **After every tourney**: either run the watcher while OOTP is open —

   ```bash
   .venv/bin/python -m engine watch --label diamondslotsdaily
   ```

   (first run creates `engine/config/watcher.json`; set `watchDir` to your
   OOTP save folder containing `online_data/`; the OOTP view must be saved as
   "Export") — or drop the export into `Tourney Stats/` named
   `<type>_<id>.csv` and run `.venv/bin/python -m engine ingest`.
4. **New tournaments announced**: add rows to
   `data-src/OOTP26 Historic Tourney_Draft List.xlsx`, then
   `.venv/bin/python -m engine config`. A tier **refresh post** goes into
   `Tourney Data/refresh-2026-09.json` (keyed by slot) and
   `web/scripts/slot-map.json`, then `cd web && pnpm import:refresh --dry`,
   `pnpm import:refresh`, `pnpm retire`, `pnpm coverage`.
5. **PTCS results**: paste the Your Tournaments rows into **/ptcs → Log
   results** (preview, then log), or from a terminal
   `pnpm results:log --as-of 2026-09-07 rows.txt` (`--dry` to preview,
   `--delete <eventId>` to undo one). Rows are keyed by the event id in
   parentheses, so re-pasting an overlapping screen is a no-op. A new period:
   `pnpm period:new "PTCS 8" <start> <end> --targets-from "PTCS 7"`. The
   PTCS6 Tracker.xlsx / Dashboard.html (in `Docs/Archive/PTCS6/`) are the
   frozen PTCS 6 record.
6. Run `.venv/bin/python -m engine build` and reload the app.

## Engine CLI

| command | does |
|---|---|
| `config` | xlsx → `engine/config/tournaments.json` + `web/public/data/contexts.json` (era RE baselines per context) |
| `ingest [files…]` | archive tourney exports → `tourneys.json` aggregates |
| `match` | resolve CIDs for the collection export (fingerprint matcher) |
| `curves` | refit empirical rating→outcome curves from league data |
| `projections` | rebuild `projections.json` + `team.json` from the merged pool |
| `calibrate` | fit projections vs observed; write `evidence` blends + calibration report |
| `watch --label L` | watch OOTP export folder; archive + ingest automatically |
| `build` | all of the above in order |

## How the numbers work (one paragraph, 2026-09-17)

Card ratings → component rates via **curves fitted on observed tournament
play** (`web/src/data/curves.json`, 51 series normalised to their own field,
`pnpm curve:refit`) → an era's rate profile and a park (`card-value.ts`,
`run-env.ts`) → runs per 700 PA on that environment's linear weights, read
per board (vL / vR ratings, the batter's side of the park) → **calibrated**
to what play returns (`pnpm model:calibrate`: within a field the curves
overstate the spread by half, so runs are scaled 0.51 / 0.48) → **blended**
with the card's own tournament play by precision (K = 5,000 PA;
`observed-blend.ts`) → the roster objective adds defence in runs at the slot
(`fielding.ts`), weights the two lineups by the field's measured pitcher
handedness (`series_meta`), and hill-climbs under every rule and the glove
floor (`roster-objective.ts`, `roster-optimize.ts`). `projections.ts` reads
the same model back as a wOBA / FIP line in the event's environment for
display. The Python `engine/` paragraph this replaces described the July
pipeline, which is no longer on the path.

## Repo map

| path | what |
|---|---|
| `engine/` | Python package (CLI above); config in `engine/config/` |
| `web/` | Next.js app (Explorer / Roster / Lineup / Draft / Tournaments / Card Lab) |
| `web/public/data/` | generated JSON artifacts the app reads |
| `data-src/` | source-of-truth inputs (tourney/draft rules xlsx) |
| `League Data/<YYYY-MM-DD>/` | league stats exports, one folder per week (calibration backbone). Readers resolve the newest COMPLETE export per league+split across weeks, so a league not exported this week keeps its last good one and a truncated export is skipped. `Most recent League Season/` still overrides it if you recreate that folder. |
| `Tourney Stats/`, `Tourney Stats examples/` | per-tourney exports archive |
| `Roster Templates/` | collection export + binary `.tr` templates (never parsed) |
| `data-store/` | generated intermediates (git-ignored) |
| `pnpm imports` | (web/) what the background importer did: every publish attempt with files, hash, rows and outcome; a failed batch never touched the live table |
| `reference/cwhit/` | cwhit's boards transcribed from screenshots, one set per date, read by `pnpm cwhit:compare` |
| `reference/r-watcher/` | original R watcher (replaced by `engine watch`) |
| `MLB Batting Year-by-Year Averages.xls` | RE source, 1871–2026 (**actually HTML** — `pd.read_html`) |
| `ballparks.csv` | 236-park factor DB |

## Environment

- Python: use the repo venv (`.venv/bin/python`) — system python is
  PEP-668-locked and lacks lxml. Recreate with
  `python3 -m venv .venv && .venv/bin/pip install pandas lxml openpyxl`.
- Web: `pnpm` (Next 16 — **read `web/AGENTS.md` before writing code there**).
