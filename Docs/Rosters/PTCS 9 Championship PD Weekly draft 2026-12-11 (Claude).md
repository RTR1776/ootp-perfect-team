# PTCS 9 Championship – PD Weekly (9090010): L.J.'s draft, 2026-12-11 (Claude)

Modified Perfectly Gold, Best of 9, 2018 RE, DH on, LE on, 2026 Angel Stadium of Anaheim (AVG .986/1.006, HR 1.068/1.036).
L.J. sent his depth chart screenshots on 12-11 and asked for rotation, pen and lineups. Not saved to the app.

- **The 26, by id**, read from the game's draft save `draft_7ea2000000000000000041fe7729.pt` (titles in `players.dat`): 8 Perfect (Saberhagen, Bennett, Bautista, Lloyd, Ruth, Lee, Rile, Yaz, in pick order) and 18 Gold.
- Load file: `Inbox/rosters/ptcs9championship-9090010-lj-draft-2026-12-11.txt`.

```
IDS=86915,87497,87250,86352,87145,87079,87722,87711,87716,86893,86896,87638,82115,86848,87402,86900,86977,87165,87129,87073,83303,87271,86238,86324,86372,84629
env-roster --year 2018 --park "Angel Stadium of Anaheim" --park-year 2026 --dh --size 26 --name "PTCS 9 Championship - PD Weekly" --pool-ids $IDS --optimize --starts 16 --role-trust 0.25 --min-pos "60,SS:85,CF:90,2B:85,RF:75"
```

## Recommended

**vs RHP:** Ruth RF, Bautista 3B, Yaz LF, Lee 1B, Rile DH, Betts CF, Thon 2B, Bennett C, Lloyd SS.
**vs LHP:** Lee 1B, Yaz LF, Bautista 3B, Ruth RF, Rile DH, Betts CF, Bennett C, Furcal SS, Lloyd 2B (Thon late for defence at SS, +3.7).

**Rotation:** Saberhagen, Rile (DHs every day too), Farrell, Happ, Hubbell.
**Pen:** Dayley CL, McCullers, Heilman, Smith, Newhouser (vs LHB), Martinez, Gilbert (long), Armstrong last.

## Scores (weighted runs, same lens)

| Board | Score |
|---|---|
| L.J.'s screenshots (Rile SP only; Ruth DH, Bautista RF, Lloyd 3B, Furcal SS both ways; Gilbert SP4) | 422.7 |
| Same staff idea, model lineups (Rile DH) | 441.2 |
| L.J.'s lineups, model staff | 423.3 |
| Model solve (Farrell parked as a bench bat) | 441.9 |
| + Farrell SP, Hubbell pen, Armstrong 13th arm (13/5/7 shape) | 448.9 |
| Same, Hubbell SP5 and Smith pen instead | 448.9 (tie) |

- The lineup is the big one: 18.6 of the gap. Rile at DH every day is +11.1 over the best board with him in one role (solver's dual phase).
- **Solver trap:** with Rile in both roles, the fixed shape seats 12 arms, so the 13th arm (Farrell, a pitcher card) is parked on the bench as a bat. The model rates Farrell's arm +10.5 runs/700 BF, third on the staff. It had to be scored by hand: `--ban "Shawn Armstrong" --bats 13 --sp 5 --rp 7 --size 25 --score <file>`.
- Scores order the staff best-first before scoring, so pen roles aren't in these numbers. Armstrong at CL instead of Dayley is about −5 by the 7-man pen tilt (an estimate, not scored).

## Observed play, all series (runs/700 BF vs that day's field)

Happ +10.5 (176k BF), Dayley +10.2 (1.1k), Farrell +7.7 (67k), Rile +7.1 (34k), Saberhagen +6.0 (170k), Hubbell +4.7 (158k), McCullers +3.8 (11k), Heilman +2.3 (42k), Armstrong +1.0 (21k), Smith −1.0 (138k), Gilbert −3.9 (27k). Martinez (Live) 482 BF only.
Fields differ by series, so this is a rough cross-check. It is why Hubbell gets SP5 over Smith in a model tie.

## Saved 2026-12-12

Saved as roster **2605**, "Claude pick 2026-12-12" (/build → PTCS 9 Championship - PD Weekly), from `Inbox/rosters/ptcs9championship-9090010-lj-draft-2026-12-12-save.txt`: all 26 cards, rotation Saberhagen/Rile/Farrell/Happ/Hubbell, CL Dayley, RP1–7 McCullers, Heilman, Smith, Newhouser, Martinez, Gilbert, Armstrong; bench Jackson, Hines, Eggleston, Furcal, Edwards. Drafted cards passed with `--assume-owned` (they are not in the collection). Backup first: `Docs/Archive/saved-rosters-2026-12-12.json.gz`. Status "draft", not "ready": the catalogue row has `restrictions.cards` 21, but the draft save and the game screens show 26.

## Against a draft field (12-12)

No save holds a field in this format (26 cards, 8 Perfect + 18 Gold). The nearest is save 7ea2…4036 (5 Dec): 236 teams of 21 cards, 9 Perfect + 12 Gold, probably the qualifying PD Weekly. Each team was scored in the Championship's environment (2018, 2026 Angel Stadium, DH) with `--pool-ids`, 2 starts, no floors (`Inbox/rosters/ptcs9champ-2026-12-12/field/pdweekly/`).
- Our 26 on the same method: 441.9, **20th of 236** (top 486.1, 10th 460.2, median 365.1). The recommended board (448.9) would sit about 15th.
- Strengths vs the top-10 median: RF (Ruth, +40 vs LHP), 1B (Lee, +25/+28), LF (Yaz, +23/+12).
- Gaps: rotation −30 (SP3–SP5 at +6 to +8 against +13 to +18), CF −21/−23 (Betts), 3B vs LHP −24, SS −15/−17, C vs RHP −8, CL −6.
- Title odds in a 64-team bracket of that field's best: about 1.8–1.9%. Their teams carry an extra Perfect but 5 fewer cards, and the Championship field drafted today's 8 + 18 format, so this is a rough read only. The roster is fixed by the draft; the arrangement above is already the model's best.
