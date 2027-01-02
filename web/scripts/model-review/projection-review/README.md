Scripts behind `Docs/Projection Review 2027-01-02.md`. One-off analysis, read-only on the database; not part of the app.

Order, from one working folder: `panel.mts panel.jsonl` (every card form in every series, actual and priced; about 300 MB, don't commit it),
`load.py`, `a1.py`, then any of the rest (`b` or `a` as the argument where it takes a side). `lg.py` / `lgc.py` read
`league.csv`, written by `scripts/league-panel.ts league.csv`. Needs numpy, pandas, pyarrow (`ml.py` also lightgbm).
