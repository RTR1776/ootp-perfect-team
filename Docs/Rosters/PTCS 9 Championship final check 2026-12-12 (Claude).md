# PTCS 9 Championship, final check (Sat 2026-12-12)

L.J. (12-11 night): rebuild every PTCS 9 bracket he plays, include new cards, put the rosters in the app, name the strongest rosters and where he's short. Brackets: Iron 9090001, Bronze 9090002, Silver 9090003, Gold 9090004, Diamond 9090005, Open 9090006, Cap 9090008, plus the PD Weekly draft 9090010 (saved 12-12 as roster 2605). Not in Live or PD Daily.

Work folder: `Inbox/rosters/ptcs9champ-2026-12-12/` (seeds, build logs, load files, reports, field scoring, buy screen). The first overnight run was lost when the app quit and the scratchpad was cleared; this is the 07:45 rerun.

## Verdict: every saved pick stands

Collection 480 (12-10 21:47) is the newest; no card list or collection export on disk is newer, so there are no new owned cards since the 12-10 builds. Each saved pick was the seed of a 16-start rebuild under two lenses: **E** (era-table shape and hands, how the picks were built) and **T** (the twin daily event's measured hands and staff weights, `--series <twin> --obs-k 0`; 1 export per twin, 2 for Open).

| Bracket | Saved roster | E: seed → rebuild | T: seed → rebuild | Change found |
|---|---|---|---|---|
| Iron | 2596 → **2606** | −38.8 → −38.8 | −26.7 → −26.7 | none; re-saved as 2606 because 2596 marked Danny Espinosa 87519 as the base card while he owns and plays the variant |
| Bronze | 2598 | −3.7 → −3.7 | no twin data | none |
| Silver | 2599 | 171.3 → 171.3 | 187.1 → 187.1 | none |
| Gold | 2600 | 375.3 → 375.3 | 414.6 → 414.9 | none (+0.3) |
| Diamond | 2601 → **2607** | 392.7 → 392.7 | 457.8 → 462.6 | Ryu for Farrell: T +4.8, E −2.2 (390.5). A real lens split, not noise (checker); T rests on one export's staff weights (SP 1.91 / RP 0.29). L.J. took it (12-12): saved as 2607, Weaver to SP4, Ryu RP3 (Ryu straight into SP4 scored lower on both lenses: E 388.6, T 458.3) |
| Open | 2603 | 515.9 → 517.4 | 627.5 → 629.4 | Koosman for Grier, +1.5 / +1.9 (T also swaps Campanella for his 1951 variant on the bench). Noise, kept |
| Cap | 2604 | 420.7 → 420.7 | twin data is old format | none |

Only Iron was re-saved (2606, same cards and slots, variant flag fixed; backup `Docs/Archive/saved-rosters-2026-12-12-2.json.gz`). The app already held the rest.

## Against the field (twin-event game saves)

Every full team (24+ cards) in six twin-event saves was scored with `env-roster --pool-ids` (2 starts, no glove floors, no observed play, base copies only), and so were L.J.'s saved picks (`field/<bracket>/ours/`). Saves: Iron 167f5, Silver 16a8e (12-11), Gold 167a7, Diamond 16845, Open 1698a, Cap = Friday Nightmare Cap 167a0 (12-11, no LEs). Bronze's twin first runs today: no field.

| Bracket | Ours | Best team that isn't his | Rank | With one card dropped (checker) | Title odds, 64-team bracket, ours charged for the dropped card (×0.5 – ×1) |
|---|---|---|---|---|---|
| Diamond | 377.1 | 341.8 | 1 of 64 | 1st in 26 of 26 | 5.0% – 9.4% |
| Iron | −64.0 | −69.9 | 1 of 60 | 1st in 62% | 4.5% – 7.8% |
| Cap | 390.7 | 370.8 | 1 of 125 | 1st in 73% | 3.5% – 6.2% |
| Gold | 363.5 | 332.1 | 1 of 107 | 1st in 26 of 26 | 2.9% – 4.7% |
| Silver | 110.4 | 113.3 | 2 of 63 | average rank 6.2 | 2.7% – 3.7% |
| Open | 504.7 (17/4/5 shape) | 582.9 | 9 of 65 | — | 2.7% – 2.9% |

Checker (Opus) corrections, all applied above:
- **25 vs 26 cards.** Each save drops a team's 26th card; ours had all 26. Dropping each of our cards in turn costs 4.6 (Iron) to 14.5 (Cap) runs on average. The odds charge that average.
- **Open shape.** Field mode counted Ed Rile's two-way bat as a bat and scored our Open pick 18/4/4, leaving Larsen off the staff (489.0). On the event's 17 bats / 4 SP / 5 RP it is 504.7, 9th of 65. Most of the earlier "pen gap" was this artefact; the SP1 gap is real.
- **Cap LEs.** Our Cap pick plays 3 LEs (Sabo, Kemp, Story). Friday Nightmare Cap bars LEs; the Championship field can use them, so it will be stronger than this one.
- **His own team is in the fields** ("Kansas City Torrent - JW": 1st in Gold and Diamond, 2nd in Iron and Cap). The table's "best" column leaves it out.
- Gold and Diamond at the top is solid. Iron and Cap support "near the top", Silver "top ten", Open about 9th.

- Fields are daily events, not the Championship's qualifiers, who will be stronger: read the odds as an upper end.
- Title odds use field-rank/sim.py's game model (objective gap → R/G → Pythagenpat → best-of-9). ×0.5 halves the spread, which graded better on PTMS 3 (Brier 0.227 vs 0.239).
- P(at least one title) over these six: **19.5% at ×0.5, 30.2% at ×1.** Bronze and the PD Weekly add a few points.

### Where he's short (gap to the top-10 median, runs per 700)
- **Open** (the weak bracket): SP1 −10.7 (Koufax +38.2 on the top teams vs our +27.5), SS vs LHP −22.0 (Banks), 1B vs LHP −18.1 (Aaron), 3B vs LHP −12.2, CF vs RHP −9.8 (Stearnes). The pen gap read −23.4 but was mostly the shape artefact above. Strength: Ruth at DH (+18.8 vR, +24.0 vL).
- **Cap:** lineup vs LHP −25.9, almost all LF vs LHP −37.6: six of the top ten Cap teams play Medwick there (+73.6 per 700 vs LHP). 1B vs LHP −13.5.
- **Gold:** LF vs LHP −13.8. **Silver:** LF vs RHP −4.9. **Iron:** 1B vs RHP −5.9. **Diamond:** nothing 4+ short.

## Buys (screen only, 12-10 shop prices)

Card Fit one-swap vs the saved picks, E lens, unowned cards in each window with a live ask or a Clubhouse price (`candidates.json`, `buy-screen.txt`). Screens, not forced builds; the 12-10 forced runs are given where they exist.

| Card | Bracket | Screen | 12-10 forced | Price (12-10) | Title odds (×0.5) |
|---|---|---|---|---|---|
| Sandy Koufax 87493 (104) | Open SP | +26.4 | — | ask 499,999 PP | 2.5% → 3.3% |
| Lefty Grove 87167 (102) | Open SP | +18.0 | — | ask 999,999 PP | — |
| Turkey Stearnes 87562 (103) | Open CF | +14.6 | — | ask 299,999 PP | — |
| Joe Medwick 87620 (100) | Open LF / Cap LF | +6.0 / +4.4 | Open +14.2 | 400 CS or ask 269,776 PP | Open 2.5% → 2.9% |
| Amos Rusie 87737 (100) | Cap SP | +7.8 | +4.9 | 450 CS | 4.1% → 4.3% |
| Francisco Cervelli 87518 (71) | Silver C | +5.1 | — | ask 50,000 PP | 3.0% → 3.2% |
| Jose Canseco 86912 (100) | Cap RF | +4.6 | — | ask 350,000 PP | — |
| Alex Rodriguez 86465 (101) | Cap SS | +3.4 | — | ask 80,000 PP | — |

Checker rescored with `--score` (E lens, full floors): Koufax for Feller +26.5, Grove 87167 +18.1, Stearnes 87562 at CF +14.0; Koufax and Grove together +38.6. The other copies lose (Grove 84014 −15.6, Stearnes 87683 −1.3). In events without a cap Card Fit doesn't charge for the bat cut from the 26, so Medwick +6.0 and Cervelli +5.1 sit near the tie line. Not rescored: Cervelli, Medwick, Rusie, Canseco; no buy was run on the T lens.

Everything else screened under +3 (noise): Diamond Schmidt +2.2, Rivera +2.3, Cepeda +1.3; Gold Richards +2.7; Iron Lamb +2.9; Bronze Simmons +2.3. No buy moves a bracket's title odds by a full point; the best PP buy (Koufax) adds 0.8 points in the bracket he's weakest in.

## Roster check, 9090001 (E build log)

```
--- roster check ---
  ✓ staff 5 SP / 7 RP / 14 bats (caps: 5 SP, 7 RP, 12 arms)
  ✓ starters' stamina James McDonald 59, Jose Quintana 88, Dallas Keuchel 92, Mike Mussina 67, Charlie Morton 59 (era floor 50)
  ✓ stamina guys in the pen (45+): Mike Marshall 74, Tyler Chatwood 58
  ✓ C  backup: Rick Wilkins 65
  ✓ 1B backup: vs RHP Ray Knight 84 · vs LHP Ty Wigginton 75
  ✓ 2B backup: vs RHP Danny Espinosa 130, Bill Hall 91 · vs LHP Chris Taylor 112, Bill Hall 91
  ✓ 3B backup: vs RHP Bill Hall 74 · vs LHP Chris Taylor 97, Bill Hall 74
  ✓ SS backup: vs RHP Danny Espinosa 105 · vs LHP Chris Taylor 96
  ✓ LF backup: vs RHP Bill Hall 67 · vs LHP Ty Wigginton 65, Chris Taylor 111, Milt Thompson 121, Bill Hall 67
  ✓ CF backup: vs RHP Dave Henderson 105 · vs LHP Chris Taylor 94, Milt Thompson 114
  ✓ RF backup: vs RHP Dave Henderson 104 · vs LHP Milt Thompson 111
(18 of 26 have a live ask in the last shop snapshot)
```

### PTCS 9 Championship - Iron

2019 environment · 2026 Coors Field · roster saved-9090001.txt

| Val | Card | Hand | Roles | Projected | Observed (all events: no exports of this series on file) |
|---|---|---|---|---|---|
| 59 | John Bale (VAR) | L | CL | +6.1 runs, opp .259/.338/.406 | 1416 IP, FIP 3.47, 4.2 WAR/200 |
| 59 | Cole Carrigg | S | DH vs RHP | vR +11.5 | vR .273/.357/.469 · vL .247/.282/.367 | 4220 PA, wOBA .350, 2.4 WAR/600 |
| 59 | Bill Hall | R | DH vs LHP; bench vs the other hand | vL -1.6 | vR .218/.283/.385 · vL .229/.332/.420 | 58017 PA, wOBA .332, 3.2 WAR/600 |
| 59 | Jose Quintana | L | SP2 | +1.1 runs, opp .275/.333/.463 | 2832 IP, FIP 4.07, 3.8 WAR/200 |
| 59 | Ozzie Smith | S | SS | vR -23.2 (glove +12.2) · vL -16.4 (glove +12.2) | vR .249/.334/.332 · vL .252/.331/.367 | 134496 PA, wOBA .281, 2.9 WAR/600 |
| 59 | Chris Taylor | R | 2B vs RHP | vR -10.8 (glove -0.4) | vR .230/.304/.371 · vL .234/.332/.377 | 51879 PA, wOBA .301, 2.6 WAR/600 |
| 58 | Milt Thompson | L | CF vs RHP | vR -8.1 (glove +0.2) | vR .266/.335/.359 · vL .221/.258/.304 | 74582 PA, wOBA .297, 2.5 WAR/600 |
| 58 | Matt Williams | R | 3B | vR -17.8 (glove +3.6) · vL +7.4 (glove +3.6) | vR .244/.293/.417 · vL .274/.329/.578 | 39395 PA, wOBA .318, 3.7 WAR/600 |
| 57 | Mike Marshall | R | RP3 | +0.8 runs, opp .268/.358/.437 | 30108 IP, FIP 4.32, 1.8 WAR/200 |
| 57 | Mike Mussina | R | SP4 | -2.0 runs, opp .292/.345/.471 | 288 IP, FIP 3.97, 4.9 WAR/200 |
| 57 | Rick Wilkins (VAR) | L | bench | -10.1 | vR .228/.326/.374 · vL .200/.238/.325 | 11684 PA, wOBA .318, 2.8 WAR/600 |
| 55 | Carter Capps | R | RP4 | -7.7 runs, opp .270/.329/.453 | 684 IP, FIP 4.07, 2.4 WAR/200 |
| 55 | James McDonald (VAR) | R | SP1 | +4.8 runs, opp .260/.340/.414 | 42312 IP, FIP 3.86, 4.4 WAR/200 |
| 54 | Danny Espinosa | S | 2B vs LHP; bench vs the other hand | vL -8.6 (glove +5.4) | vR .212/.285/.346 · vL .240/.311/.376 | 1481 PA, wOBA .289, 1.9 WAR/600 |
| 54 | Ty Wigginton (VAR) | R | 1B vs RHP | vR +3.2 (glove -0.3) | vR .265/.323/.514 · vL .243/.324/.371 | 27534 PA, wOBA .337, 1.1 WAR/600 |
| 53 | Norris Hopper | R | LF | vR -8.3 (glove +6.6) · vL -3.6 (glove +6.6) | vR .290/.349/.353 · vL .311/.357/.397 | 56138 PA, wOBA .308, 2.3 WAR/600 |
| 53 | Cal Raleigh | S | C | vR -23.2 (glove +6.7) · vL -26.9 (glove +6.7) | vR .206/.279/.437 · vL .198/.297/.359 | 6972 PA, wOBA .305, 2.0 WAR/600 |
| 51 | Ray Knight | R | 1B vs LHP; bench vs the other hand | vL +8.0 (glove +1.5) | vR .238/.316/.320 · vL .300/.346/.554 | 7913 PA, wOBA .342, 2.4 WAR/600 |
| 50 | Tyler Chatwood | R | RP6 | -5.6 runs, opp .287/.357/.457 | 1262 IP, FIP 4.39, 2.9 WAR/200 |
| 50 | Dave Henderson | R | CF vs LHP; bench vs the other hand | vL -8.2 (glove -1.2) | vR .226/.296/.355 · vL .257/.324/.418 | 10561 PA, wOBA .300, 2.1 WAR/600 |
| 48 | Vladimir Guerrero | R | RF | vR -7.0 (glove +3.3) · vL -5.5 (glove +3.3) | vR .260/.310/.431 · vL .262/.318/.441 | 146301 PA, wOBA .309, 2.1 WAR/600 |
| 48 | Dallas Keuchel | L | SP3 | -1.9 runs, opp .296/.349/.481 | 5726 IP, FIP 4.28, 3.7 WAR/200 |
| 46 | Charlie Morton | R | SP5 | -4.2 runs, opp .281/.366/.442 | 1288 IP, FIP 4.36, 3.6 WAR/200 |
| 45 | Randy Choate | L | RP1 | -3.6 runs, opp .277/.348/.439 | 12120 IP, FIP 4.13, 2.7 WAR/200 |
| 44 | Joe Thatcher | L | RP2 | -5.2 runs, opp .261/.355/.420 | 582 IP, FIP 4.79, 1.0 WAR/200 |
| 43 | Todd Jones (VAR) | R | RP5 | -8.0 runs, opp .268/.342/.450 | 4484 IP, FIP 3.88, 3.5 WAR/200 |

Total value 1390. Projected runs are bat runs per 700 PA on each board, glove runs at the position in brackets, or 700 BF (arms) against this field's average; slash lines are the ratings' line in this era and park.

**vs RHP:** Norris Hopper LF · Cole Carrigg DH · Ty Wigginton (VAR) 1B · Vladimir Guerrero RF · Milt Thompson CF · Matt Williams 3B · Cal Raleigh C · Chris Taylor 2B · Ozzie Smith SS

**vs LHP:** Norris Hopper LF · Ray Knight 1B · Bill Hall DH · Matt Williams 3B · Vladimir Guerrero RF · Dave Henderson CF · Cal Raleigh C · Danny Espinosa (VAR) 2B · Ozzie Smith SS

## Roster check, 9090002 (E build log)

```
--- roster check ---
  ✓ staff 5 SP / 7 RP / 14 bats (caps: 5 SP, 7 RP, 12 arms)
  ✓ starters' stamina Fernando Valenzuela 108, Mark Fidrych 83, Gene Krapp 102, Jose Quintana 88, Dallas Keuchel 92 (era floor 50)
  ✓ stamina guys in the pen (45+): Bob Gibson 69, John Maine 61, Jerry Augustine 55
  ✓ C  backup: Buck Rodgers 68
  ✓ 1B backup: vs RHP Ray Knight 84 · vs LHP Ty Wigginton 75
  ✓ 2B backup: Leo Durocher 89
  ✓ 3B backup: vs RHP John Castino 85 · vs LHP Chris Sabo 77
  ✓ SS backup: vs RHP John Castino 75, Leo Durocher 75 · vs LHP Leo Durocher 75
  ✓ LF backup: vs RHP Al Burch 80 · vs LHP Ty Wigginton 65, Al Burch 80
  ✓ CF backup: vs RHP Vladimir Guerrero 94 · vs LHP Ken Griffey Jr. 99
  ✓ RF backup: vs RHP Vladimir Guerrero 117, Al Burch 80 · vs LHP Al Burch 80

--- cap ledger --- (floor value 40; runs = what he adds over the best unrostered floor card in his slots)
  slot      card                     val +cap   runs   /pt  floor sub / why
  SP1       Fernando Valenzuela       69   29  +61.6  2.12  George Hunter
  RF        Pete Rose                 69   29  +50.9  1.76  Count Sensenderfer
  CL        Randy Myers               69   29  +33.2  1.14  George Hunter
  LF        Nelson Cruz               68   28  +58.3  2.08  George Hunter
  SP2       Mark Fidrych              67   27  +54.1  2.00  George Hunter
  3B/DH     Chris Sabo                66   26      -     -  no floor card fits · backup 3B
  SP3       Gene Krapp                62   22  +49.5  2.25  George Hunter
  C         Tony Pena Sr.             62   22  +26.2  1.19  John Leary · 2nd C
  2B        Willie Randolph           60   20  +45.6  2.28  Irv Hall
  SS        Ozzie Smith               59   19  +51.9  2.73  Irv Hall
  SP4       Jose Quintana             59   19  +39.8  2.09  George Hunter
  1B        Ty Wigginton              54   14  +24.3  1.73  John Leary · backup 1B
  1B/BN2    Ray Knight                51   11  +15.2  1.38  John Leary · backup 1B
  RP3       John Maine                51   11  +10.4  0.94  George Hunter  ◂ LEAK
  SP5       Dallas Keuchel            48    8  +30.0  3.75  George Hunter
  DH/CF     Vladimir Guerrero         48    8  +24.2  3.02  Count Sensenderfer
  CF        Ken Griffey Jr.           45    5  +19.0  3.80  Count Sensenderfer
  RP2       Bob Gibson                44    4  +11.7  2.93  George Hunter
  RP5       Tim Mayza                 44    4   +5.0  1.24  George Hunter
  RP1       Todd Jones                43    3  +17.7  5.90  George Hunter
  RP4       Jerry Augustine           42    2   +5.5  2.74  George Hunter
  3B/BN5    John Castino              42    2      -     -  no floor card fits · backup 3B
  BN1       Buck Rodgers              42    2   -0.4 -0.20  Count Sensenderfer · backup C, 2nd C
  BN3       Leo Durocher              41    1   -0.0 -0.00  Count Sensenderfer · backup 2B/SS
  BN4       Al Burch                  41    1   -0.1 -0.13  Count Sensenderfer · backup LF
  346 cap points above the floor on 25 cards (1 at the floor) · 1.99 runs per point on average
  leaks (under half the average, no rule behind them): John Maine 11 pts
(22 of 26 have a live ask in the last shop snapshot)
```

### PTCS 9 Championship - Bronze

2022 environment · 2026 Coors Field · roster saved-9090002.txt

| Val | Card | Hand | Roles | Projected | Observed (all events: no exports of this series on file) |
|---|---|---|---|---|---|
| 69 | Randy Myers | L | CL | +3.2 runs, opp .237/.332/.372 | 1281 IP, FIP 3.98, 3.3 WAR/200 |
| 69 | Pete Rose | S | RF | vR +15.5 (glove +9.8) · vL -7.8 (glove +9.8) | vR .325/.394/.468 · vL .292/.344/.379 | 21867 PA, wOBA .337, 3.3 WAR/600 |
| 69 | Fernando Valenzuela | L | SP1 | +8.3 runs, opp .257/.326/.406 | 1547 IP, FIP 4.00, 4.2 WAR/200 |
| 68 | Nelson Cruz | R | LF | vR +12.0 (glove +5.1) · vL -5.0 (glove +5.1) | vR .258/.332/.545 · vL .239/.323/.433 | 4790 PA, wOBA .334, 2.7 WAR/600 |
| 67 | Mark Fidrych | R | SP2 | +6.1 runs, opp .276/.325/.423 | 125 IP, FIP 3.80, 4.5 WAR/200 |
| 66 | Chris Sabo | R | 3B vs RHP; DH vs LHP | vR +2.4 (glove -3.7) · vL +30.7 | vR .250/.319/.495 · vL .327/.401/.657 | 79428 PA, wOBA .346, 2.9 WAR/600 |
| 62 | Gene Krapp | R | SP3 | +5.5 runs, opp .227/.363/.352 | 7068 IP, FIP 4.58, 2.3 WAR/200 |
| 62 | Tony Pena Sr. | R | C | vR -23.1 (glove +10.2) · vL -9.7 (glove +10.2) | vR .229/.284/.327 · vL .259/.294/.423 | 27571 PA, wOBA .277, 0.9 WAR/600 |
| 60 | Willie Randolph | R | 2B | vR -11.3 (glove +1.6) · vL -2.6 (glove +1.6) | vR .267/.355/.328 · vL .290/.377/.379 | 36739 PA, wOBA .291, 2.1 WAR/600 |
| 59 | Jose Quintana | L | SP4 | +1.0 runs, opp .267/.324/.435 | 2832 IP, FIP 4.07, 3.8 WAR/200 |
| 59 | Ozzie Smith | S | SS | vR -20.8 (glove +12.5) · vL -14.5 (glove +12.5) | vR .244/.326/.320 · vL .246/.322/.352 | 134496 PA, wOBA .281, 2.9 WAR/600 |
| 54 | Ty Wigginton (VAR) | R | 1B vs RHP | vR +0.2 (glove -0.4) | vR .255/.312/.475 · vL .237/.316/.354 | 27534 PA, wOBA .337, 1.1 WAR/600 |
| 51 | Ray Knight | R | 1B vs LHP; bench vs the other hand | vL +5.4 (glove +1.5) | vR .234/.308/.308 · vL .290/.335/.516 | 7913 PA, wOBA .342, 2.4 WAR/600 |
| 51 | John Maine (VAR) | R | RP3 | -8.9 runs, opp .262/.334/.450 | 2823 IP, FIP 4.40, 2.5 WAR/200 |
| 48 | Vladimir Guerrero | R | DH vs RHP; CF vs LHP | vR -5.6 · vL -4.9 (glove -3.0) | vR .253/.302/.407 · vL .255/.309/.415 | 146301 PA, wOBA .309, 2.1 WAR/600 |
| 48 | Dallas Keuchel | L | SP5 | -1.7 runs, opp .288/.339/.453 | 5726 IP, FIP 4.28, 3.7 WAR/200 |
| 45 | Ken Griffey Jr. | L | CF vs RHP | vR -5.9 (glove -2.2) | vR .238/.306/.400 · vL .197/.257/.313 | 10352 PA, wOBA .339, 3.5 WAR/600 |
| 44 | Bob Gibson (VAR) | R | RP2 | -6.4 runs, opp .263/.370/.412 | 2207 IP, FIP 4.33, 3.0 WAR/200 |
| 44 | Tim Mayza | L | RP5 | -21.5 runs, opp .273/.344/.497 | 911 IP, FIP 4.94, 0.3 WAR/200 |
| 43 | Todd Jones (VAR) | R | RP1 | -8.0 runs, opp .261/.333/.424 | 4484 IP, FIP 3.88, 3.5 WAR/200 |
| 42 | Jerry Augustine (VAR) | L | RP4 | -16.7 runs, opp .290/.363/.486 | 687 IP, FIP 5.31, -0.6 WAR/200 |
| 42 | John Castino | R | 3B vs LHP; bench vs the other hand | vL -12.2 (glove -1.6) | vR .198/.265/.259 · vL .250/.299/.361 | 179 PA, wOBA .232, -0.3 WAR/600 |
| 42 | Buck Rodgers (VAR) | S | bench | -20.0 | vR .227/.283/.352 · vL .210/.261/.314 | 1037 PA, wOBA .286, 1.1 WAR/600 |
| 41 | Al Burch | L | bench | -30.1 | vR .219/.290/.263 · vL .213/.268/.239 | 1029 PA, wOBA .246, -1.2 WAR/600 |
| 41 | Leo Durocher (VAR) | R | bench | -28.1 | vR .229/.282/.306 · vL .203/.247/.265 | 67 PA, wOBA .316, 0.9 WAR/600 |
| 40 | Dwight Bernard | R | RP6 | -30.0 runs, opp .293/.389/.505 | 481 IP, FIP 5.42, -1.2 WAR/200 |

Total value 1386. Projected runs are bat runs per 700 PA on each board, glove runs at the position in brackets, or 700 BF (arms) against this field's average; slash lines are the ratings' line in this era and park.

**vs RHP:** Willie Randolph 2B · Pete Rose RF · Nelson Cruz LF · Chris Sabo 3B · Ty Wigginton (VAR) 1B · Ken Griffey Jr. CF · Vladimir Guerrero DH · Tony Pena Sr. C · Ozzie Smith SS

**vs LHP:** Willie Randolph 2B · Chris Sabo DH · Nelson Cruz LF · Ray Knight 1B · Pete Rose RF · Vladimir Guerrero CF · Tony Pena Sr. C · John Castino 3B · Ozzie Smith SS

## Roster check, 9090003 (E build log)

```
--- roster check ---
  ✓ staff 5 SP / 7 RP / 14 bats (caps: 5 SP, 7 RP, 12 arms)
  ✓ starters' stamina Zack Wheeler 76, Jordan Montgomery 87, Tarik Skubal 68, Travis Sykora 70, Jaxon Wiggins 70 (era floor 50)
  ✓ stamina guys in the pen (45+): Jack Wenninger 48, Luis De Leon 46, Michael King 47
  ✓ C  backup: Jimmy Crooks 101
  ✓ 1B backup: vs RHP Ernie Clement 96, Felnin Celesten 95, Steve Pearce 73 · vs LHP Mauricio Dubon 99, Tai Peete 89, Matt Carpenter 102, Steve Pearce 73
  ✓ 2B backup: vs RHP CJ Abrams 86, Ernie Clement 130, Felnin Celesten 106 · vs LHP Mauricio Dubon 140, CJ Abrams 86
  ✓ 3B backup: vs RHP Ernie Clement 104, Felnin Celesten 112 · vs LHP Mauricio Dubon 119, Tai Peete 65, Matt Carpenter 74
  ✓ SS backup: vs RHP Ernie Clement 109, Felnin Celesten 98 · vs LHP Mauricio Dubon 120
  ✓ LF backup: vs RHP Felnin Celesten 87, Steve Pearce 67 · vs LHP Mauricio Dubon 140, Tai Peete 126, Steve Pearce 67
  ✓ CF backup: vs RHP Byron Buxton 130 · vs LHP Mauricio Dubon 128, Tai Peete 116
  ✓ RF backup: vs RHP Felnin Celesten 89 · vs LHP Mauricio Dubon 133, Tai Peete 129
(25 of 26 have a live ask in the last shop snapshot)
```

### PTCS 9 Championship - Silver

2019 environment · 2024 Tropicana Field · roster saved-9090003.txt

| Val | Card | Hand | Roles | Projected | Observed (all events: no exports of this series on file) |
|---|---|---|---|---|---|
| 79 | Jeremy Pena | R | SS | vR +12.7 (glove +3.4) · vL +21.2 (glove +3.4) | vR .258/.304/.461 · vL .271/.323/.497 | 75039 PA, wOBA .289, 3.0 WAR/600 |
| 79 | Jack Wenninger | R | CL | +4.8 runs, opp .220/.297/.367 | 12058 IP, FIP 4.15, 1.7 WAR/200 |
| 79 | Zack Wheeler (VAR) | R | SP1 | +8.0 runs, opp .228/.302/.370 | 24016 IP, FIP 4.14, 3.5 WAR/200 |
| 78 | CJ Abrams | L | DH vs RHP | vR +18.5 | vR .258/.347/.497 · vL .216/.269/.389 | 28238 PA, wOBA .312, 1.9 WAR/600 |
| 78 | Sam Hentges | L | RP2 | +0.3 runs, opp .236/.321/.370 | 891 IP, FIP 3.97, 2.1 WAR/200 |
| 78 | Travis Sykora (VAR) | R | SP4 | +3.2 runs, opp .224/.310/.373 | 4449 IP, FIP 3.98, 3.2 WAR/200 |
| 77 | Luis De Leon (VAR) | L | RP5 | +2.5 runs, opp .218/.315/.361 | 2975 IP, FIP 4.08, 1.9 WAR/200 |
| 77 | Jordan Montgomery | L | SP2 | +7.1 runs, opp .247/.303/.396 | 99696 IP, FIP 3.99, 3.9 WAR/200 |
| 77 | Colby Rasmus (VAR) | L | LF vs RHP; RF vs LHP | vR +10.1 (glove -0.1) · vL +5.3 (glove -0.5) | vR .214/.304/.439 · vL .209/.324/.375 | 7307 PA, wOBA .327, 1.9 WAR/600 |
| 76 | Kevin Alcantara (VAR) | R | CF vs RHP; LF vs LHP | vR +0.4 (glove -0.8) · vL +13.9 (glove +4.2) | vR .219/.298/.385 · vL .236/.318/.449 | 39839 PA, wOBA .308, 2.0 WAR/600 |
| 76 | Mauricio Dubon | R | 2B vs RHP | vR -2.2 (glove +8.6) | vR .260/.323/.409 · vL .260/.311/.416 | 1474 PA, wOBA .309, 2.2 WAR/600 |
| 76 | Michael King (VAR) | R | RP6 | +2.5 runs, opp .234/.314/.378 | 1826 IP, FIP 4.16, 2.3 WAR/200 |
| 75 | Jaxon Wiggins | R | SP5 | +3.0 runs, opp .224/.322/.370 | 2058 IP, FIP 4.38, 2.6 WAR/200 |
| 75 | Mike Zunino (VAR) | R | C | vR -25.4 (glove +17.9) · vL +17.2 (glove +17.9) | vR .166/.259/.332 · vL .220/.320/.513 | 29425 PA, wOBA .309, 2.8 WAR/600 |
| 74 | Matt Carpenter | L | 1B vs RHP | vR +11.5 (glove +5.1) | vR .226/.340/.420 · vL .204/.312/.363 | 263690 PA, wOBA .319, 2.2 WAR/600 |
| 74 | Tai Peete | L | RF vs RHP | vR +5.7 (glove +5.4) | vR .223/.296/.410 · vL .187/.258/.309 | 3606 PA, wOBA .284, 1.1 WAR/600 |
| 73 | Felnin Celesten | S | 3B vs LHP; bench vs the other hand | vL +4.0 (glove +5.4) | vR .235/.325/.367 · vL .228/.329/.427 | 14737 PA, wOBA .307, 2.3 WAR/600 |
| 71 | Aiva Arquette (VAR) | R | 3B vs RHP; 1B vs LHP | vR +9.3 (glove +5.7) · vL +10.8 (glove +10.1) | vR .246/.304/.458 · vL .244/.320/.444 | 10890 PA, wOBA .291, 1.8 WAR/600 |
| 70 | Alex Claudio (VAR) | L | RP3 | +0.6 runs, opp .254/.306/.404 | 2961 IP, FIP 4.35, 1.7 WAR/200 |
| 69 | Steve Pearce (VAR) | R | DH vs LHP; bench vs the other hand | vL +12.8 | vR .236/.333/.398 · vL .245/.351/.465 | 69223 PA, wOBA .355, 1.9 WAR/600 |
| 68 | Jimmy Crooks (VAR) | L | bench | -18.4 | vR .188/.278/.319 · vL .176/.257/.285 | 12238 PA, wOBA .310, 2.2 WAR/600 |
| 67 | Edwin Diaz | R | RP1 | +0.6 runs, opp .229/.309/.364 | 17441 IP, FIP 3.95, 3.5 WAR/200 |
| 66 | Tarik Skubal | L | SP3 | +5.7 runs, opp .239/.303/.382 | — |
| 64 | Byron Buxton (VAR) | R | CF vs LHP; bench vs the other hand | vL +7.2 (glove +2.6) | vR .213/.270/.354 · vL .233/.293/.407 | 24927 PA, wOBA .322, 2.5 WAR/600 |
| 64 | Ernie Clement | R | 2B vs LHP; bench vs the other hand | vL +15.6 (glove +5.4) | vR .273/.311/.394 · vL .294/.328/.463 | 60850 PA, wOBA .320, 3.2 WAR/600 |
| 64 | Steven Okert (VAR) | L | RP4 | -1.5 runs, opp .224/.291/.390 | — |

Total value 1904. Projected runs are bat runs per 700 PA on each board, glove runs at the position in brackets, or 700 BF (arms) against this field's average; slash lines are the ratings' line in this era and park.

**vs RHP:** Matt Carpenter 1B · CJ Abrams DH · Colby Rasmus (VAR) LF · Aiva Arquette (VAR) 3B · Mauricio Dubon 2B · Jeremy Pena SS · Kevin Alcantara (VAR) CF · Tai Peete RF · Mike Zunino (VAR) C

**vs LHP:** Steve Pearce (VAR) DH · Mike Zunino (VAR) C · Kevin Alcantara (VAR) LF · Aiva Arquette (VAR) 1B · Ernie Clement 2B · Jeremy Pena SS · Felnin Celesten 3B · Byron Buxton (VAR) CF · Colby Rasmus (VAR) RF

## Roster check, 9090004 (E build log)

```
--- roster check ---
  ✓ staff 5 SP / 7 RP / 14 bats (caps: 5 SP, 7 RP, 12 arms)
  ✓ starters' stamina James Paxton 67, Justin Verlander 98, Francisco Liriano 77, Danny Jackson 86, Jered Weaver 96 (era floor 50)
  ✓ stamina guys in the pen (45+): Walbert Urena 66, Dave Righetti 49, Kelvim Escobar 76
  ✓ C  backup: vs RHP Mike Zunino 83, Jonathan Lucroy 104 · vs LHP Dillon Dingler 133, Jonathan Lucroy 104
  ✓ 1B backup: vs RHP Allen Craig 98, Jose Oquendo 87 · vs LHP Pedro Alvarez 96, Jose Oquendo 87
  ✓ 2B backup: Jose Oquendo 139
  ✓ 3B backup: vs RHP Allen Craig 67, Jose Oquendo 114 · vs LHP Pedro Alvarez 75, Jose Oquendo 114
  ✓ SS backup: Jose Oquendo 117
  ✓ LF backup: vs RHP Carlos Gonzalez 95, Allen Craig 79, Jose Oquendo 113 · vs LHP Jose Oquendo 113
  ✓ CF backup: vs RHP Jose Oquendo 94 · vs LHP Byron Buxton 128, Jose Oquendo 94
  ✓ RF backup: Jose Oquendo 104
(16 of 26 have a live ask in the last shop snapshot)
```

### PTCS 9 Championship - Gold

PT default environment · 2026 Comerica Park · roster saved-9090004.txt

| Val | Card | Hand | Roles | Projected | Observed (all events: no exports of this series on file) |
|---|---|---|---|---|---|
| 89 | Jered Weaver | R | SP5 | +11.2 runs, opp .232/.290/.387 | 33434 IP, FIP 4.09, 3.5 WAR/200 |
| 88 | Heath Bell | R | RP2 | +6.5 runs, opp .221/.304/.346 | 2261 IP, FIP 4.22, 1.9 WAR/200 |
| 88 | Bo Jackson | R | RF | vR +32.2 (glove +4.4) · vL +29.2 (glove +4.4) | vR .269/.330/.623 · vL .255/.351/.534 | 262514 PA, wOBA .326, 2.7 WAR/600 |
| 88 | Danny Jackson | L | SP4 | +11.3 runs, opp .236/.306/.368 | 21326 IP, FIP 4.10, 3.8 WAR/200 |
| 88 | Gregg Olson (VAR) | R | CL | +9.9 runs, opp .217/.315/.336 | 735 IP, FIP 4.51, 1.3 WAR/200 |
| 88 | James Paxton | L | SP1 | +13.9 runs, opp .228/.290/.355 | 1360 IP, FIP 3.63, 4.6 WAR/200 |
| 87 | David Price | L | RP4 | +6.8 runs, opp .209/.306/.340 | 2198 IP, FIP 4.52, 1.1 WAR/200 |
| 87 | Justin Verlander | R | SP2 | +12.4 runs, opp .220/.299/.360 | 30816 IP, FIP 4.17, 3.3 WAR/200 |
| 86 | Carlos Gonzalez | L | DH vs RHP; LF vs LHP | vR +30.6 · vL +20.2 (glove -0.1) | vR .270/.366/.566 · vL .261/.312/.488 | 2002 PA, wOBA .333, 2.0 WAR/600 |
| 86 | Andy Pages | R | LF vs RHP; CF vs LHP | vR +13.2 (glove +9.0) · vL +24.9 (glove +4.7) | vR .260/.344/.452 · vL .284/.377/.553 | 2327 PA, wOBA .317, 2.6 WAR/600 |
| 85 | Byron Buxton | R | CF vs RHP | vR +24.3 (glove +2.3) | vR .268/.338/.582 · vL .250/.325/.439 | 11004 PA, wOBA .306, 2.2 WAR/600 |
| 85 | J.D. Martinez | R | DH vs LHP; bench vs the other hand | vL +31.1 | vR .264/.327/.470 · vL .289/.372/.620 | 5544 PA, wOBA .323, 0.2 WAR/600 |
| 85 | Dave Righetti | L | RP5 | +7.0 runs, opp .235/.306/.369 | 9345 IP, FIP 3.98, 2.4 WAR/200 |
| 84 | Nolan Arenado | R | 3B | vR +17.5 (glove +8.8) · vL +12.3 (glove +8.8) | vR .277/.317/.583 · vL .266/.335/.509 | 117526 PA, wOBA .308, 2.7 WAR/600 |
| 84 | Dillon Dingler | R | C vs RHP | vR +9.0 (glove +17.9) | vR .260/.315/.506 · vL .212/.278/.316 | 11287 PA, wOBA .280, 1.8 WAR/600 |
| 82 | Walbert Urena | R | RP3 | +11.5 runs, opp .215/.304/.340 | 6311 IP, FIP 4.31, 3.0 WAR/200 |
| 81 | Pedro Alvarez | L | 1B vs RHP | vR +25.5 (glove +3.9) | vR .277/.357/.680 · vL .189/.285/.274 | 19284 PA, wOBA .329, 2.2 WAR/600 |
| 79 | Jonathan Lucroy | R | bench | +3.5 | vR .264/.349/.416 · vL .249/.333/.359 | 3870 PA, wOBA .286, 1.4 WAR/600 |
| 79 | Jeremy Pena | R | SS | vR +11.8 (glove +3.4) · vL +20.4 (glove +3.4) | vR .261/.307/.452 · vL .274/.326/.488 | 75039 PA, wOBA .289, 3.0 WAR/600 |
| 78 | Kelvim Escobar | R | RP6 | +10.2 runs, opp .234/.302/.365 | 31513 IP, FIP 3.88, 4.3 WAR/200 |
| 77 | Mike Matthews (VAR) | L | RP1 | +6.1 runs, opp .214/.321/.334 | 367 IP, FIP 4.49, 1.3 WAR/200 |
| 77 | Placido Polanco | R | 2B | vR +10.6 (glove +9.0) · vL +5.1 (glove +9.0) | vR .302/.359/.439 · vL .301/.335/.441 | 42055 PA, wOBA .300, 3.0 WAR/600 |
| 75 | Francisco Liriano | L | SP3 | +12.2 runs, opp .236/.301/.363 | 2325 IP, FIP 3.85, 4.3 WAR/200 |
| 75 | Mike Zunino (VAR) | R | C vs LHP; bench vs the other hand | vL +16.6 (glove +17.9) | vR .166/.259/.321 · vL .220/.319/.495 | 29425 PA, wOBA .309, 2.8 WAR/600 |
| 74 | Allen Craig (VAR) | R | 1B vs LHP; bench vs the other hand | vL +19.7 (glove +4.3) | vR .241/.315/.434 · vL .262/.320/.556 | 4255 PA, wOBA .334, 2.1 WAR/600 |
| 73 | Jose Oquendo | S | bench | -10.1 | vR .257/.351/.335 · vL .281/.343/.435 | 187091 PA, wOBA .302, 2.2 WAR/600 |

Total value 2148. Projected runs are bat runs per 700 PA on each board, glove runs at the position in brackets, or 700 BF (arms) against this field's average; slash lines are the ratings' line in this era and park.

**vs RHP:** Carlos Gonzalez DH · Pedro Alvarez 1B · Bo Jackson RF · Byron Buxton CF · Nolan Arenado 3B · Dillon Dingler C · Jeremy Pena SS · Andy Pages LF · Placido Polanco 2B

**vs LHP:** Andy Pages CF · J.D. Martinez DH · Bo Jackson RF · Allen Craig (VAR) 1B · Nolan Arenado 3B · Jeremy Pena SS · Mike Zunino (VAR) C · Carlos Gonzalez LF · Placido Polanco 2B

## Roster check, 9090005 (E build log)

```
--- roster check ---
  ✓ staff 4 SP / 4 RP / 18 bats (caps: 5 SP, 7 RP, 12 arms)
  ✓ starters' stamina Catfish Hunter 111, Jerry Koosman 96, Bob Feller 111, Luther Farrell 104 (era floor 70)
  ✓ stamina guys in the pen (45+): Jered Weaver 96, Count Leblanc 93
  ✓ C  backup: vs RHP Mike Zunino 83, Pythias Russ 92, Roy Campanella 105 · vs LHP Ed Bailey 112, Roy Campanella 105
  ✓ 1B backup: vs RHP Paul Goldschmidt 101 · vs LHP Pedro Alvarez 96
  ✓ 2B backup: CJ Abrams 86
  ✓ 3B backup: vs RHP Branch Russell 71 · vs LHP Arky Vaughan 98, Pedro Alvarez 75, Branch Russell 71
  ✓ SS backup: vs RHP Pythias Russ 120 · vs LHP Arky Vaughan 94
  ✓ LF backup: vs RHP Andy Pages 152, Kirk Gibson 84 · vs LHP Carlos Gonzalez 95, Kirk Gibson 84
  ✓ CF backup: vs RHP Willie Mays 107, Andy Pages 143 · vs LHP Carlos Beltran 108
  ✓ RF backup: vs RHP Andy Pages 153, Branch Russell 106, Charlie Blackwell 111 · vs LHP Branch Russell 106, Charlie Blackwell 111
(15 of 26 have a live ask in the last shop snapshot)
```

### PTCS 9 Championship - Diamond

1938 environment · 1927 Bacharach Park · roster saved-9090005.txt

| Val | Card | Hand | Roles | Projected | Observed (all events: no exports of this series on file) |
|---|---|---|---|---|---|
| 99 | Carlos Beltran | S | CF vs RHP | vR +45.9 (glove -1.1) | vR .292/.397/.539 · vL .274/.358/.405 | 91163 PA, wOBA .340, 3.2 WAR/600 |
| 99 | Charlie Blackwell | L | bench | +32.1 | vR .300/.369/.484 · vL .289/.340/.454 | 43123 PA, wOBA .336, 2.9 WAR/600 |
| 99 | Paul Goldschmidt | R | 1B vs LHP; bench vs the other hand | vL +20.0 (glove +7.0) | vR .278/.375/.388 · vL .285/.377/.382 | 106673 PA, wOBA .310, 1.2 WAR/600 |
| 99 | J.J. Putz | R | CL | +9.2 runs, opp .238/.288/.343 | 759 IP, FIP 4.66, 1.5 WAR/200 |
| 99 | Bill Riggins | S | SS vs RHP; 3B vs LHP | vR +17.7 (glove +8.0) · vL +6.2 (glove +12.6) | vR .276/.347/.441 · vL .263/.337/.382 | 3272 PA, wOBA .297, 3.1 WAR/600 |
| 99 | Devin Williams | R | RP1 | +2.8 runs, opp .234/.312/.338 | 12925 IP, FIP 4.52, 1.4 WAR/200 |
| 98 | Joe Gordon | R | 2B | vR +17.6 (glove +10.5) · vL +26.0 (glove +10.5) | vR .260/.346/.399 · vL .274/.371/.424 | 11451 PA, wOBA .334, 3.3 WAR/600 |
| 98 | Jerry Koosman | L | SP2 | +12.6 runs, opp .248/.299/.347 | 5237 IP, FIP 4.23, 3.6 WAR/200 |
| 98 | Willie Mays | R | CF vs LHP; bench vs the other hand | vL +26.9 (glove -1.3) | vR .269/.349/.403 · vL .273/.377/.452 | 160460 PA, wOBA .327, 2.8 WAR/600 |
| 97 | Ed Bailey (VAR) | L | C vs RHP | vR +38.6 (glove +6.2) | vR .290/.382/.499 · vL .227/.309/.309 | 14226 PA, wOBA .325, 2.9 WAR/600 |
| 97 | Roy Campanella | R | bench | +14.4 | vR .276/.350/.413 · vL .283/.364/.428 | 2380 PA, wOBA .333, 2.9 WAR/600 |
| 95 | Kirk Gibson (VAR) | L | bench | +48.9 | vR .302/.398/.525 · vL .286/.376/.444 | 1634 PA, wOBA .357, 2.9 WAR/600 |
| 92 | Catfish Hunter | R | SP1 | +13.5 runs, opp .243/.289/.353 | 12135 IP, FIP 4.75, 2.4 WAR/200 |
| 92 | Arky Vaughan | L | 3B vs RHP | vR +22.9 (glove +2.6) | vR .299/.393/.444 · vL .294/.350/.384 | 2746 PA, wOBA .354, 4.4 WAR/600 |
| 89 | Count Leblanc (VAR) | R | RP3 | +9.9 runs, opp .251/.310/.353 | 5839 IP, FIP 4.03, 3.4 WAR/200 |
| 89 | Pythias Russ (VAR) | R | SS vs LHP; bench vs the other hand | vL +15.9 (glove +6.9) | vR .275/.334/.403 · vL .278/.342/.415 | 15147 PA, wOBA .308, 3.3 WAR/600 |
| 89 | Jered Weaver | R | RP2 | +10.5 runs, opp .248/.301/.356 | 33434 IP, FIP 4.09, 3.5 WAR/200 |
| 88 | Bob Feller (VAR) | R | SP3 | +11.9 runs, opp .246/.328/.347 | 7939 IP, FIP 4.21, 3.4 WAR/200 |
| 88 | Bo Jackson | R | RF | vR +41.7 (glove +6.2) · vL +33.8 (glove +6.2) | vR .283/.340/.454 · vL .282/.374/.424 | 262514 PA, wOBA .326, 2.7 WAR/600 |
| 87 | Luther Farrell | L | SP4 | +5.9 runs, opp .266/.336/.368 | 11820 IP, FIP 3.73, 3.7 WAR/200 |
| 86 | Carlos Gonzalez | L | LF vs RHP | vR +46.5 (glove -0.1) | vR .305/.395/.532 · vL .302/.346/.474 | 2002 PA, wOBA .333, 2.0 WAR/600 |
| 86 | Andy Pages | R | LF vs LHP; bench vs the other hand | vL +22.6 (glove +12.9) | vR .270/.352/.379 · vL .279/.371/.415 | 2327 PA, wOBA .317, 2.6 WAR/600 |
| 83 | Branch Russell | L | bench | +14.9 | vR .286/.372/.418 · vL .276/.358/.390 | 37519 PA, wOBA .325, 2.4 WAR/600 |
| 81 | Pedro Alvarez | L | 1B vs RHP | vR +45.5 (glove +5.6) | vR .294/.371/.580 · vL .244/.332/.323 | 19284 PA, wOBA .329, 2.2 WAR/600 |
| 78 | CJ Abrams | L | bench | +29.2 | vR .290/.374/.460 · vL .275/.320/.423 | 28238 PA, wOBA .312, 1.9 WAR/600 |
| 75 | Mike Zunino (VAR) | R | C vs LHP; bench vs the other hand | vL +21.2 (glove +6.4) | vR .205/.292/.288 · vL .261/.354/.431 | 29425 PA, wOBA .309, 2.8 WAR/600 |

Total value 2380. Projected runs are bat runs per 700 PA on each board, glove runs at the position in brackets, or 700 BF (arms) against this field's average; slash lines are the ratings' line in this era and park.

**vs RHP:** Arky Vaughan 3B · Carlos Beltran CF · Ed Bailey (VAR) C · Carlos Gonzalez LF · Pedro Alvarez 1B · Bill Riggins SS · Joe Gordon 2B · Bo Jackson RF · Pitcher

**vs LHP:** Paul Goldschmidt 1B · Joe Gordon 2B · Bo Jackson RF · Willie Mays CF · Andy Pages LF · Mike Zunino (VAR) C · Pythias Russ (VAR) SS · Bill Riggins 3B · Pitcher

## Roster check, 9090006 (E build log; it has Koosman where saved 2603 has Claude Grier, the one card that differs)

```
--- roster check ---
  ✓ staff 4 SP / 5 RP / 18 bats (caps: 5 SP, 7 RP, 12 arms)
  ✓ starters' stamina Ed Rile 110, Harvey Haddix 114, Jim Bunning 102, Bob Feller 111 (era floor 60)
  ✓ stamina guys in the pen (45+): Slim Jones 80, Joe Beggs 46, Jerry Koosman 96, Don Larsen 100, Wilcy Moore 48
  ✓ C  backup: vs RHP Josh Gibson 108, Pythias Russ 92, Roy Campanella 105 · vs LHP Ed Bailey 112, Roy Campanella 105
  ✓ 1B backup: vs RHP Josh Gibson 77 · vs LHP Jackie Robinson 92, Pop Lloyd 90
  ✓ 2B backup: vs RHP Joe Gordon 136 · vs LHP Jackie Robinson 139, Pop Lloyd 128
  ✓ 3B backup: vs RHP Arky Vaughan 98, Pie Traynor 67 · vs LHP Jackie Robinson 119, Pop Lloyd 119, Arky Vaughan 98, Pie Traynor 67
  ✓ SS backup: vs RHP Pythias Russ 120, Arky Vaughan 94 · vs LHP Pop Lloyd 114, Arky Vaughan 94
  ✓ LF backup: vs RHP Babe Ruth 82 · vs LHP Jackie Robinson 110, Heinie Manush 115, Babe Ruth 82
  ✓ CF backup: vs RHP Willie Mays 107 · vs LHP Heinie Manush 97
  ✓ RF backup: Babe Ruth 83, Charlie Blackwell 111, Mel Ott 91
(16 of 27 have a live ask in the last shop snapshot)
```

### PTCS 9 Championship - Open

1969 environment · 1970 County Stadium · roster saved-9090006.txt

| Val | Card | Hand | Roles | Projected | Observed (all events: no exports of this series on file) |
|---|---|---|---|---|---|
| 104 | Babe Ruth | L | DH | vR +49.2 · vL +64.2 | vR .316/.440/.677 · vL .329/.441/.811 | — |
| 103 | Charlie Smith | L | RF | vR +33.3 (glove +9.7) · vL +28.1 (glove +9.7) | vR .297/.394/.537 · vL .286/.374/.479 | 11130 PA, wOBA .333, 3.5 WAR/600 |
| 103 | Carl Yastrzemski | L | LF | vR +37.0 (glove +10.3) · vL +31.6 (glove +10.3) | vR .308/.408/.581 · vL .298/.390/.501 | 47775 PA, wOBA .330, 3.1 WAR/600 |
| 102 | Heinie Manush | L | CF vs RHP | vR +23.8 (glove -3.0) | vR .292/.364/.454 · vL .299/.355/.445 | 32176 PA, wOBA .328, 2.6 WAR/600 |
| 102 | Ed Rile | L | 1B; SP1 | vR +25.2 (glove +2.3) · vL +22.1 (glove +2.3) | vR .292/.361/.512 · vL .285/.349/.489 | 22548 PA, wOBA .332, 2.3 WAR/600 |
| 101 | Jim Bunning | R | SP2 | +26.7 runs, opp .229/.276/.338 | 5575 IP, FIP 4.05, 3.2 WAR/200 |
| 101 | Josh Gibson | R | C vs LHP; bench vs the other hand | vL +24.3 (glove +3.4) | vR .271/.364/.463 · vL .279/.377/.489 | 63901 PA, wOBA .307, 1.9 WAR/600 |
| 101 | Harvey Haddix | L | SP3 | +25.3 runs, opp .225/.277/.332 | 13337 IP, FIP 3.91, 3.6 WAR/200 |
| 101 | Rogers Hornsby | R | SS vs RHP; 3B vs LHP | vR +27.0 (glove +0.5) · vL +18.5 (glove +5.3) | vR .280/.356/.491 · vL .281/.362/.406 | 36664 PA, wOBA .305, 2.9 WAR/600 |
| 101 | Pop Lloyd | L | 3B vs RHP | vR +22.7 (glove +8.7) | vR .284/.374/.407 · vL .271/.354/.370 | 27215 PA, wOBA .314, 3.9 WAR/600 |
| 101 | Mel Ott | L | bench | +22.0 | vR .284/.376/.481 · vL .280/.373/.478 | 145881 PA, wOBA .319, 1.6 WAR/600 |
| 100 | Slim Jones | L | CL | +21.7 runs, opp .224/.283/.335 | 592 IP, FIP 3.34, 5.2 WAR/200 |
| 100 | Jackie Robinson | R | 2B vs RHP | vR +16.6 (glove +10.0) | vR .273/.346/.411 · vL .269/.343/.396 | 95392 PA, wOBA .294, 2.9 WAR/600 |
| 99 | Charlie Blackwell | L | bench | +24.2 | vR .280/.353/.462 · vL .265/.320/.422 | 43123 PA, wOBA .336, 2.9 WAR/600 |
| 99 | Claude Grier | L | RP4 | +14.5 runs, opp .222/.314/.324 | 30794 IP, FIP 4.04, 3.7 WAR/200 |
| 98 | Joe Gordon | R | 2B vs LHP; bench vs the other hand | vL +28.8 (glove +8.9) | vR .258/.347/.481 · vL .286/.385/.556 | 11451 PA, wOBA .334, 3.3 WAR/600 |
| 98 | Willie Mays | R | CF vs LHP; bench vs the other hand | vL +28.4 (glove -1.1) | vR .262/.346/.445 · vL .273/.379/.513 | 160460 PA, wOBA .327, 2.8 WAR/600 |
| 97 | Ed Bailey (VAR) | L | C vs RHP | vR +20.2 (glove +5.7) | vR .271/.368/.498 · vL .192/.280/.264 | 14226 PA, wOBA .325, 2.9 WAR/600 |
| 97 | Roy Campanella | R | bench | +12.9 | vR .262/.341/.445 · vL .271/.356/.469 | 2380 PA, wOBA .333, 2.9 WAR/600 |
| 96 | Don Larsen | R | RP2 | +22.0 runs, opp .227/.286/.334 | 8624 IP, FIP 4.38, 3.2 WAR/200 |
| 92 | Arky Vaughan | L | bench | +20.2 | vR .282/.381/.419 · vL .278/.339/.366 | 2746 PA, wOBA .354, 4.4 WAR/600 |
| 89 | Joe Beggs (VAR) | R | RP1 | +17.3 runs, opp .239/.289/.341 | 5982 IP, FIP 4.10, 2.4 WAR/200 |
| 89 | Wilcy Moore | R | RP3 | +20.8 runs, opp .229/.299/.329 | — |
| 89 | Pythias Russ (VAR) | R | SS vs LHP; bench vs the other hand | vL +19.3 (glove +5.8) | vR .263/.326/.416 · vL .269/.336/.435 | 15147 PA, wOBA .308, 3.3 WAR/600 |
| 88 | Bob Feller (VAR) | R | SP4 | +21.2 runs, opp .221/.308/.327 | 7939 IP, FIP 4.21, 3.4 WAR/200 |
| 88 | Pie Traynor | R | bench | +18.3 | vR .285/.365/.412 · vL .285/.364/.383 | — |

Total value 2539. Projected runs are bat runs per 700 PA on each board, glove runs at the position in brackets, or 700 BF (arms) against this field's average; slash lines are the ratings' line in this era and park.

**vs RHP:** Babe Ruth DH · Carl Yastrzemski LF · Ed Bailey (VAR) C · Charlie Smith RF · Ed Rile 1B · Rogers Hornsby SS · Heinie Manush CF · Jackie Robinson 2B · Pop Lloyd 3B

**vs LHP:** Carl Yastrzemski LF · Joe Gordon 2B · Josh Gibson C · Babe Ruth DH · Willie Mays CF · Charlie Smith RF · Ed Rile 1B · Pythias Russ (VAR) SS · Rogers Hornsby 3B

## Roster check, 9090008 (E build log)

```
--- roster check ---
  ✓ staff 5 SP / 7 RP / 14 bats (caps: 5 SP, 7 RP, 12 arms)
  ✓ starters' stamina Dave Stieb 106, CC Sabathia 105, Babe Ruth 104, Greg Maddux 93, Heliodoro Diaz 92 (era floor 50)
  ✓ stamina guys in the pen (45+): Francisco Liriano 77, Mark Fidrych 83, Caden Scarborough 46
  ✓ C  backup: Bob Boone 146
  ✓ 1B backup: Trea Turner 96
  ✓ 2B backup: vs RHP Brandon Phillips 130, Trea Turner 92 · vs LHP Marcus Semien 129, Trea Turner 92
  ✓ 3B backup: vs RHP Chris Sabo 77, Trea Turner 80 · vs LHP Trea Turner 80
  ✓ SS backup: vs RHP Trea Turner 76 · vs LHP Marcus Semien 96, Trea Turner 76
  ✓ LF backup: vs RHP Trea Turner 80, Davy Jones 95 · vs LHP Curtis Granderson 147, Trea Turner 80, Davy Jones 95
  ✓ CF backup: vs RHP Davy Jones 77 · vs LHP Curtis Granderson 133, Davy Jones 77
  ✓ RF backup: vs RHP Trea Turner 73 · vs LHP Curtis Granderson 142, Trea Turner 73

--- cap ledger --- (floor value 60; runs = what he adds over the best unrostered floor card in his slots)
  slot      card                     val +cap   runs   /pt  floor sub / why
  1B        Brandon Wood             101   41  +49.5  1.21  Romy Gonzalez
  C         Mike Piazza              101   41  +37.4  0.91  Toby Hall
  SP2       CC Sabathia              101   41  +34.9  0.85  Chuck Finley
  SP1       Dave Stieb               101   41  +34.1  0.83  Chuck Finley
  3B/RF     Jose Bautista            100   40  +65.2  1.63  Gabriel Arias
  RF/CF     Matt Kemp                 99   39  +69.8  1.79  Tony Gwynn Jr.
  LF        Curtis Granderson         97   37  +40.1  1.08  Tony Gwynn Jr.
  SP3       Babe Ruth                 97   37  +29.6  0.80  Chuck Finley
  SS        Trevor Story              88   28  +62.4  2.23  Rabbit Maranville
  CF/LF     Bo Jackson                88   28  +59.1  2.11  Tony Gwynn Jr.
  2B        Marcus Semien             84   24  +29.3  1.22  Willie Randolph
  CL        Francisco Liriano         75   15  +11.2  0.74  Kody Funderburk
  SP4       Greg Maddux               73   13  +17.9  1.38  Chuck Finley
  BN4       Bob Boone                 73   13   +5.6  0.43  Rod Carew · backup C, 2nd C
  SP5       Heliodoro Diaz            72   12  +13.5  1.13  Chuck Finley
  RP1       Randy Myers               69    9   +7.1  0.79  Kody Funderburk
  RP2       Edwin Diaz                67    7   +5.1  0.73  Kody Funderburk
  RP3       Mark Fidrych              67    7   +4.9  0.70  Kody Funderburk
  3B/BN3    Chris Sabo                66    6  +17.1  2.85  Edmundo Sosa
  2B/BN2    Brandon Phillips          64    4   +9.1  2.26  Willie Randolph
  RP4       Steven Okert              64    4   +3.4  0.84  Kody Funderburk
  RP5       Caden Scarborough         64    4   +2.9  0.72  Kody Funderburk
  RP6       Paul Assenmacher          62    2   +1.7  0.85  Kody Funderburk
  BN1       Craig Biggio              62    2   +0.8  0.39  Rod Carew
  495 cap points above the floor on 24 cards (2 at the floor) · 1.24 runs per point on average
(20 of 26 have a live ask in the last shop snapshot)
```

### PTCS 9 Championship - Cap

PT default environment · 2026 Constellation Field · roster saved-9090008.txt

| Val | Card | Hand | Roles | Projected | Observed (all events: no exports of this series on file) |
|---|---|---|---|---|---|
| 101 | Mike Piazza (VAR) | R | C | vR +32.2 (glove -2.0) · vL +47.1 (glove -2.0) | vR .253/.341/.475 · vL .273/.338/.576 | 1677 PA, wOBA .343, 2.6 WAR/600 |
| 101 | CC Sabathia | L | SP2 | +17.4 runs, opp .186/.247/.283 | 47212 IP, FIP 4.01, 3.5 WAR/200 |
| 101 | Dave Stieb | R | SP1 | +18.1 runs, opp .181/.250/.277 | 5190 IP, FIP 4.38, 3.3 WAR/200 |
| 101 | Brandon Wood | R | 1B | vR +29.4 (glove +5.7) · vL +22.7 (glove +5.7) | vR .247/.338/.483 · vL .232/.317/.444 | 22920 PA, wOBA .313, 1.8 WAR/600 |
| 100 | Jose Bautista | R | 3B vs RHP; RF vs LHP | vR +45.5 (glove -1.6) · vL +32.1 (glove +2.3) | vR .268/.387/.603 · vL .246/.359/.508 | 29467 PA, wOBA .352, 3.1 WAR/600 |
| 99 | Matt Kemp | R | RF vs RHP; CF vs LHP | vR +38.7 (glove +3.5) · vL +58.6 (glove -3.3) | vR .238/.335/.459 · vL .262/.379/.558 | 7970 PA, wOBA .347, 3.2 WAR/600 |
| 97 | Curtis Granderson | L | LF vs RHP | vR +36.1 (glove +8.2) | vR .247/.337/.452 · vL .170/.252/.257 | 39967 PA, wOBA .339, 3.8 WAR/600 |
| 97 | Babe Ruth | L | SP3 | +14.1 runs, opp .189/.278/.284 | 34839 IP, FIP 4.27, 3.2 WAR/200 |
| 88 | Bo Jackson | R | CF vs RHP; LF vs LHP | vR +34.3 (glove -1.6) · vL +32.1 (glove +3.3) | vR .229/.293/.507 · vL .218/.319/.437 | 262514 PA, wOBA .326, 2.7 WAR/600 |
| 88 | Trevor Story | R | SS | vR +20.2 (glove +6.3) · vL +18.1 (glove +6.3) | vR .212/.309/.371 · vL .213/.298/.358 | 4174 PA, wOBA .312, 3.4 WAR/600 |
| 84 | Marcus Semien (VAR) | R | 2B vs RHP | vR +24.2 (glove +5.1) | vR .223/.309/.469 · vL .201/.287/.383 | 20801 PA, wOBA .319, 3.2 WAR/600 |
| 75 | Francisco Liriano | L | CL | +10.2 runs, opp .199/.267/.295 | 2325 IP, FIP 3.85, 4.3 WAR/200 |
| 73 | Bob Boone (VAR) | R | bench | -2.4 | vR .231/.308/.330 · vL .234/.322/.325 | 17435 PA, wOBA .298, 2.6 WAR/600 |
| 73 | Greg Maddux | R | SP4 | +11.2 runs, opp .217/.266/.321 | 672 IP, FIP 4.09, 4.7 WAR/200 |
| 72 | Heliodoro Diaz | R | SP5 | +5.6 runs, opp .192/.289/.295 | — |
| 69 | Randy Myers | L | RP1 | +0.8 runs, opp .188/.292/.285 | 1281 IP, FIP 3.98, 3.3 WAR/200 |
| 67 | Edwin Diaz | R | RP2 | -0.8 runs, opp .198/.281/.297 | 17441 IP, FIP 3.95, 3.5 WAR/200 |
| 67 | Mark Fidrych | R | RP3 | +7.5 runs, opp .219/.273/.325 | 125 IP, FIP 3.80, 4.5 WAR/200 |
| 66 | Chris Sabo | R | 3B vs LHP; bench vs the other hand | vL +32.6 (glove -3.6) | vR .202/.277/.386 · vL .265/.349/.516 | 79428 PA, wOBA .346, 2.9 WAR/600 |
| 64 | Steven Okert (VAR) | L | RP4 | -2.8 runs, opp .193/.262/.314 | — |
| 64 | Brandon Phillips | R | 2B vs LHP; bench vs the other hand | vL +20.1 (glove +5.4) | vR .208/.248/.328 · vL .244/.293/.448 | 66804 PA, wOBA .332, 3.4 WAR/600 |
| 64 | Caden Scarborough (VAR) | R | RP5 | +1.0 runs, opp .194/.279/.303 | 2611 IP, FIP 4.38, 2.6 WAR/200 |
| 62 | Paul Assenmacher | L | RP6 | -4.0 runs, opp .202/.294/.306 | 1516 IP, FIP 4.25, 2.2 WAR/200 |
| 62 | Craig Biggio (VAR) | R | bench | +9.2 | vR .217/.323/.326 · vL .196/.306/.338 | — |
| 60 | Davy Jones | L | bench | -14.8 | vR .202/.308/.253 · vL .193/.297/.238 | 13188 PA, wOBA .302, 1.7 WAR/600 |
| 60 | Trea Turner | R | bench | -16.6 | vR .192/.254/.289 · vL .193/.257/.292 | 1706 PA, wOBA .287, 1.8 WAR/600 |

Total value 2055. Projected runs are bat runs per 700 PA on each board, glove runs at the position in brackets, or 700 BF (arms) against this field's average; slash lines are the ratings' line in this era and park.

**vs RHP:** Matt Kemp RF · Mike Piazza (VAR) C · Brandon Wood 1B · Jose Bautista 3B · Curtis Granderson LF · Marcus Semien (VAR) 2B · Trevor Story SS · Bo Jackson CF · Pitcher

**vs LHP:** Bo Jackson LF · Jose Bautista RF · Matt Kemp CF · Mike Piazza (VAR) C · Chris Sabo 3B · Brandon Wood 1B · Trevor Story SS · Brandon Phillips 2B · Pitcher

## Drysdale pulled (12-12, L.J.)

Don Drysdale 87654 (HOF 3 Snapshot 1968, 103 on the 12-10 card list; L.J. called it 104). Not in collection 480, scored with `--assume-owned 87654`. Files: `Inbox/rosters/ptcs9champ-2026-12-12/drysdale/`.
- **Open (only PTCS 9 bracket he's legal in; Cap tops out at 101):** in for Bob Feller (VAR) 85650. Era lens 516.1 → 545.4 (+29.3), twin lens 627.7 → 677.0 (+49.3). Feller to the pen instead of Grier: +0.1, noise. Seeded 4-start rebuilds: 546.7 / 678.4, adding only the old Koosman-for-Grier noise swap. Rotation Drysdale, Rile, Haddix, Bunning.
- Field: ~5th of 65 (was ~9th); title 3.5–4.8% (was 2.7–2.9%).
- **League (HD, `league-staff-check` FAMILY=HD, active 12 from the 12-10 collection export):** Drysdale +0.12 runs/9 as SP: behind Sale +0.24, Rasmussen +0.21, Bumgarner +0.16, Brown +0.14; ahead of Sheets +0.08 and Detmers −0.18. Best 12 with him: +1.2 runs a season, Detmers out. No league play yet (0 IP; DB league lines run to the 11-29 week). Model only.
- **Saved 12-12 as roster 2608** "Claude pick 2026-12-12 drysdale" (replaces 2603) on L.J.'s "Yes, save Open": rotation Drysdale, Rile, Haddix, Bunning; lineups, pen and bench as 2603. Scores 545.4 era / 677.0 twin. Backup `saved-rosters-2026-12-12-4.json.gz`.
