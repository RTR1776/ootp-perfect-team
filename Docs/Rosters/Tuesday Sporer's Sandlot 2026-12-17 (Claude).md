# Tuesday Sporer's Sandlot (539), 2026-12-17 (Claude)

Saved as **roster 2759** "Claude pick 2026-12-17", replacing 2714 ("Claude pick 2026-12-13 Deckard").
Backup before the save: `Docs/Archive/saved-rosters-2026-12-17.json.gz`.

Why: the 12-16 Sandlot bat check (handoff 11-12, section "12-16"). Our Sandlot bats ran under the model
(−5.4 runs/700 old format, −2.4 new; field ≈0). The rebuild counting new-format play (458.3) carried one
small-sample chase (Carlos Gomez, +18 on 435 Sandlot PA, −4.5 over 39k PA elsewhere) and dropped Andy Van
Slyke VAR (+12.4 over 57k PA elsewhere). This is the rebuild with Van Slyke back in RF for Gomez.

| Roster | Obs lens (`--series sandlot`) | Model lens (`--obs-k 0`) |
|---|---|---|
| 2714 (old pick) | 444.9 in-build (445.1 `--score`) | 372.1 |
| Rebuild (Gomez) | 458.3 | 347.2 |
| **2759 (saved)** | **454.9** in-build (455.8 `--score`) | 352.6 |

Check run: event args + `--optimize --starts 1 --role-trust 0.25 --min-pos "60,SS:85,CF:90,2B:85,RF:75"`,
seeded from the hybrid with all 26 cards pinned (`--must`): 0 moves from the seed, LEGAL, roster check all ✓.
Log: `Inbox/rosters/sandlot-check-2026-12-16/check-hybrid.txt`.

## 26 by card value
88 Heath Bell RP · 88 Bo Jackson LF · 88 Gregg Olson VAR RP · 88 James Paxton CL · 87 J.A. Happ RP ·
86 Braxton Ashcraft SP · 86 Gary Lucas RP · 86 Andy Pages CF · 86 Hyun-jin Ryu SP · 84 Joey Votto VAR 1B ·
82 Kal Daniels DH · 81 Pedro Alvarez 3B · 81 Jeff Francoeur VAR RF/BN · 80 John Lackey RP · 79 Jonathan Lucroy C ·
79 Jeremy Pena SS · 79 Zack Wheeler VAR RP · 78 Matt Cain SP · 78 Kelvim Escobar SP · 77 Andy Van Slyke VAR RF ·
75 Francisco Liriano SP · 75 Mike Zunino VAR C/BN · 74 Ryan Braun DH/BN · 74 Josh Harrison 2B · 73 Jose Oquendo 2B/BN ·
66 Chris Sabo 3B/BN. Value 2098, 6 variants.

## Lineups
- vs RHP: C Lucroy, 1B Votto, 2B Harrison, 3B Alvarez, SS Pena, LF Bo Jackson, CF Pages, RF Van Slyke, DH Daniels.
- vs LHP: C Zunino, 1B Votto, 2B Oquendo, 3B Sabo, SS Pena, LF Bo Jackson, CF Pages, RF Francoeur, DH Braun.
- Rotation Ryu, Liriano, Ashcraft, Escobar, Cain. CL Paxton; pen Happ, Lackey, Lucas, Olson, Bell, Wheeler.

## Roster check
```
✓ staff 5 SP / 7 RP / 14 bats · field's best quarter (84 teams): 5.0 SP / 7.1 RP / 13.8 bats
✓ starters' stamina Ryu 86, Liriano 77, Ashcraft 79, Escobar 76, Cain 105 (era floor 50)
✓ stamina guys in the pen (45+): Paxton 67, Happ 62, Lackey 68, Wheeler 76
✓ C  backup: vs RHP Zunino 83 · vs LHP Lucroy 104
✓ 1B backup: vs RHP Oquendo 87 · vs LHP Alvarez 96
✓ 2B backup: vs RHP Oquendo 139 · vs LHP Harrison 108
✓ 3B backup: vs RHP Oquendo 114, Sabo 77 · vs LHP Harrison 105, Alvarez 75
✓ SS backup: vs RHP Oquendo 117 · vs LHP Harrison 96
✓ LF backup: vs RHP Daniels 60, Oquendo 113 · vs LHP Harrison 75, Daniels 60
✓ CF backup: vs RHP Oquendo 94 · vs LHP Van Slyke 106
✓ RF backup: vs RHP Oquendo 104, Francoeur 149 · vs LHP Van Slyke 134
```
