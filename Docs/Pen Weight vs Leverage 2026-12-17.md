# Pen weight vs leverage, 1977–2009 bands — 2026-12-17

**Question.** The live draft tool ranked Josh Hader first in Thursday Night Put it in the Books' Perfect round (1987 environment). That traced to the 1977–93 team weights: starters 1 and pen 3. The pen weight and the closer's ×1.6 tilt together make a closer worth about two full-time bats. Measured leverage says a reliever faces batters at only ~1.2× a starter's leverage. Should the 1977–93 weights (1 / 3) and the 1994–2009 weights (1 / 2.5) in `calibration.ts` `TEAM_WEIGHTS` move toward production's 1.5 / 2, or toward a leverage-consistent ratio?

**Answer.**
- **1977–93: keep starters 1 / pen 3.**
- **1994–2009: change to starters 1.25 / pen 2.** Gloves and framing stay at 1.25 / 0.5. The PR is for L.J. to review; it is not merged.
- **Neither band moves to a leverage-consistent ratio.**

- **The 10-25 fit had a leak.** It scored each team's pen on the batters the pen actually faced. Pens run below par per batter (−0.14 runs a game at full share in 1977–93, −0.29 in 1994–2009, against +0.10 and +0.04 for starters). A shelled rotation hands batters to the pen, and a bigger pen share goes with losing (within-export r −0.19 and −0.25). So on the raw numbers a losing team's pen term looks worse whatever the pen's quality, and the pen weight comes out too high. Two fixes remove the leak: fix each team's share at the export mean (how the roster objective scores a staff), or centre each pen's per-batter quality within the export before applying its actual share. Each fix was run on export halves and on series halves, so four leak-free runs in all. The independent checker found the leak; I confirmed it.
- **1977–93 survives the fix.** In all four leak-free runs, starters 1 / pen 3 beats every pair at the measured leverage (pen/starters 1.2–1.33). Those pairs win 0–5 of 40 held-out half-samples. The pen/starters ratio from the regression is 3.1, with a 90% range of 2.5–3.8; leverage's 1.2 is far outside it. So Hader first in Books round 1 is what the archive backs at team level.
- **1994–2009 does not survive the fix.** Leak-free, starters 1.25 / pen 2 beats the current 1 / 2.5 in 37–40/40 in all four runs (+0.0008 to +0.0012 r), and pen 3 loses in 0–4/40. The 10-25 adoption of 1 / 2.5 (38/40) rode on the leak: leak-free, the current weights don't beat production either (production wins 26–33/40). The regression ratio is 1.5–1.65, so 1.25 / 2 (1.6) sits on it.
- **The pen weight is not a leverage number.** Measured pen/starter pLi is 1.21 (1977–93) and 1.12 (1994–2009). The fitted ratios are larger, and section 3 shows why they can be: the model's runs don't arrive at par by role. Leverage is only one factor in the fitted ratio.
- **WAR shares and cap events (sections 5–6).** WAR-matched weights lose held out in every band. `CAPPED_PEN_WEIGHT` 1.85 holds, and our cap builds already spend less on the pen than the field.
- **In practice.** Books round 1 is unchanged (1977–93 is unchanged). In 1994–2009 events, starters gain a little against the pen. In the one 1994–2009 event rebuilt (Daily Diamond 1970-99, 1998) the 26 cards and the staff order come out identical under both weights.

Evidence below. Everything is reproducible from `web/` (commands at the end).

## 1. Measured leverage, every archived export

`scripts/model-review/leverage-bands.py` on `Archive/Completed`: 1,120 exports and 106,222 teams with 3+ relievers who pitched. Values are BF-weighted pLi. A starter has GS ≥ 1 and GS ≥ half his games. The closer is the reliever with the most GF.

| band | exports | teams | SP | pen | closer (most GF) | top-VAL reliever | pen ex-closer | **pen / SP** | closer / SP | pen share of BF |
|---|---|---|---|---|---|---|---|---|---|---|
| ≤1945 | 133 | 9,469 | 1.065 | 1.187 | 1.530 | 1.636 | 1.038 | 1.115 | 1.437 | 0.166 |
| 1946–76 | 165 | 13,243 | 1.028 | 1.189 | 1.560 | 1.397 | 1.056 | 1.156 | 1.517 | 0.225 |
| **1977–93** | 264 | 28,516 | 1.019 | 1.232 | 1.685 | 1.527 | 1.085 | **1.209** | 1.653 | 0.251 |
| **1994–2009** | 186 | 17,449 | 1.004 | 1.127 | 1.540 | 1.467 | 1.033 | **1.123** | 1.534 | 0.313 |
| 2010+ | 372 | 37,545 | 0.998 | 1.168 | 1.572 | 1.499 | 1.079 | 1.170 | 1.575 | 0.325 |
| all | 1,120 | 106,222 | 1.016 | 1.179 | 1.593 | 1.500 | 1.067 | 1.160 | 1.568 | 0.276 |

This agrees with the 12-17 draft exports (pen 1.03–1.31, closer 1.37–2.01; quoted from the brief, not re-run) and with the 11-01 table. A pen weight that was only leverage would be 1.1–1.2 × the starters' weight. The weights were 3.0× (1977–93) and 2.5× (1994–2009); production's 2 / 1.5 is 1.33×.

## 2. The archive win-fit, with leverage-consistent pairs and without the leak

**Method.** The harness is `scripts/model-v2/teams.mts` with `MV2_TOURDIR=Archive/Completed MV2_NO_LEAGUE=1`, rebuilt today: 95,810 team-events in 1,124 exports. On 10-25 it was 54,273 in 685.
- Scoring is the same as `teamweights-oldprices.py`: score = bats + D·gloves + F·framing + S·starters + R·pen, all centred within the export.
- The measure is held-out r with G-weighted win%, over 20 random halvings (40 half-samples).
- Script: `scripts/model-review/penweights-leverage.py`.

**Constructions:**
- **Raw:** each team's pitSP / pitRP as the harness writes them, on the batters each role actually faced. This is how 10-25 was fitted, and it has the leak.
- **Fixed share** (`FIXSHARE=1`): each team's per-batter quality at the export's mean starter share.
- **Centred quality** (`CENTREQ=1`): actual shares, with per-batter quality centred within the export first.
- **Holdout unit:** halves by export, or by whole series (`BYSERIES=1`; 20 series in 1977–93, 15 in 1994–2009). In 1994–2009 the three biggest series carry 56% of games, so its series halves are far from independent and 37/40 there is weaker than it reads.

### 1977–93 (25,408 teams leak-free, 264 exports). Current D / F / S / R = 1.25 / 0.5 / 1 / 3

Each cell is the held-out r of the candidate minus the current weights, then the half-samples (of 40) where the candidate won. Gloves and framing stay at the band's 1.25 / 0.5 unless noted.

| S / R (R/S) | raw, export | fixed, export | fixed, series | centred, export | centred, series |
|---|---|---|---|---|---|
| current 1 / 3 (3.0): r | 0.3694 | 0.3623 | 0.3632 | 0.3639 | 0.3649 |
| 1 / 1.25 (1.25) | −0.0047, 0 | −0.0028, 0 | −0.0027, 5 | −0.0035, 0 | −0.0034, 0 |
| 1.25 / 1.5 (1.2) | −0.0038, 0 | −0.0024, 0 | −0.0023, 2 | −0.0030, 0 | −0.0030, 0 |
| 1.5 / 1.8 (1.2) | −0.0034, 0 | −0.0024, 0 | −0.0024, 1 | −0.0029, 0 | −0.0029, 0 |
| 1.5 / 2 (1.33) | −0.0026, 0 | −0.0020, 0 | −0.0020, 2 | −0.0024, 0 | −0.0024, 0 |
| production 2 / 1 / 1.5 / 2 | −0.0027, 0 | −0.0019, 0 | −0.0020, 8 | −0.0024, 0 | −0.0024, 3 |
| 1.25 / 2 (1.6) | −0.0018, 0 | −0.0012, 0 | −0.0012, 3 | −0.0016, 0 | −0.0016, 2 |
| 1 / 2 (2.0) | −0.0013, 0 | −0.0008, 0 | −0.0008, 10 | −0.0011, 1 | −0.0010, 6 |
| 1 / 2.5 (2.5) | −0.0003, 5 | −0.0002, 7 | −0.0002, 13 | −0.0003, 5 | −0.0003, 12 |

- **Free grid** (S 1–2, R 1.2–4; chosen on one half, scored on the other):
  - Fold picks give R a median of 3–3.5 and R/S a median of 2.8–3.0 in every construction.
  - No fold picks a pen under 2.
  - The chosen point is −0.0002 to −0.0015 held out against the current weights, so the current weights are at the top.
- **Regression of win% on the five terms,** with a 400-draw bootstrap by export, per bat run:

| | starters | pen | pen / starters [90%] |
|---|---|---|---|
| raw | 1.27 | 3.47 | 2.73 [2.22, 3.25] |
| fixed share | 1.03 | 3.24 | 3.13 [2.49, 3.84] |
| centred quality | 1.05 | 3.31 | 3.14 [2.51, 3.82] |

The leak runs the other way in this band: taking it out raises the ratio a little.

### 1994–2009 (15,365 teams leak-free, 185 exports). Current 1.25 / 0.5 / 1 / 2.5

| S / R (R/S) | raw, export | fixed, export | fixed, series | centred, export | centred, series |
|---|---|---|---|---|---|
| current 1 / 2.5 (2.5): r | 0.3711 | 0.3584 | 0.3602 | 0.3593 | 0.3611 |
| **1.25 / 2 (1.6)** | −0.0014, 1 | **+0.0011, 39** | **+0.0012, 40** | **+0.0008, 38** | **+0.0009, 37** |
| 1.5 / 2 (1.33) | −0.0018, 2 | +0.0013, 39 | +0.0014, 37 | +0.0010, 36 | +0.0010, 33 |
| 1.5 / 1.8 (1.2) | −0.0028, 0 | +0.0012, 37 | +0.0012, 34 | +0.0007, 29 | +0.0008, 29 |
| 1.25 / 1.5 (1.2) | −0.0039, 0 | +0.0007, 30 | +0.0008, 30 | +0.0002, 22 | +0.0003, 26 |
| production 2 / 1 / 1.5 / 2 | −0.0027, 0 | +0.0008, 33 | +0.0008, 31 | +0.0004, 26 | +0.0005, 28 |
| 1 / 2 (2.0) | −0.0014, 0 | +0.0003, 34 | +0.0004, 32 | +0.0001, 25 | +0.0002, 32 |
| 1 / 1.25 (1.25) | −0.0056, 0 | −0.0005, 8 | −0.0003, 14 | −0.0010, 4 | −0.0008, 12 |
| 1 / 3 (3.0) | +0.0007, 39 | −0.0007, 0 | −0.0008, 0 | −0.0006, 1 | −0.0007, 4 |

- **1.25 / 2 is the only pair that clears 37/40 in every leak-free run.**
  - 1.5 / 2 has the larger gain but falls to 33/40 in the centred-quality series split.
  - A leverage-consistent 1.2 does not clear the bar.
- **Raw, the band wanted more pen** (pen 3 at 39/40; fold picks R 4, R/S 2.3–2.5). That is the leak at its largest: below-par pens and the strongest link between pen share and losing.
- **Regression:**

| | starters | pen | pen / starters [90%] |
|---|---|---|---|
| raw | 1.82 | 4.62 | 2.54 [2.02, 3.07] |
| fixed share | 1.70 | 2.58 | 1.51 [1.13, 1.90] |
| centred quality | 1.70 | 2.79 | 1.65 [1.28, 2.02] |

**Standard.** The 10-25 standard is a ≥37/40 held-out win, re-checked end to end. A weights-only change leaves every card's runs as they are, so the harness's pitSP / pitRP don't change. The held-out test on these team-events is the end-to-end check. The gain is small: +0.001 r. It is a correction of a leak-driven choice, not a new edge.

### Outside the question: 2010+ and 1946–76, leak-free

- **2010+:** starters 1.25 / pen 2 beats production's 1.5 / 2 in 38–40/40, all four runs, by +0.0006 to +0.0008. The leverage-consistent 1.5 / 1.8 loses (0–1/40).
- **1946–76:** 1.25 / 2 wins 32–33/40, which is under the bar. Other pairs win 1–33/40.
- **Not changed here.** 2010+ is the PT default and moves most events. It needs its own review (follow-up below).

## 3. What the fitted ratio carries besides leverage

The test regresses runs allowed per game (centred within the export) on the starters' and the pen's model runs, with gloves and framing in. If a model run were an actual run, both coefficients would be −1.

| band | starters, fixed | pen, fixed | starters, centred | pen, centred |
|---|---|---|---|---|
| 1946–76 | −0.54 | −1.74 | −0.45 | −2.13 |
| 1977–93 | −0.48 | −2.13 | −0.34 | −2.55 |
| 1994–2009 | −0.73 | −2.51 | −0.54 | −3.01 |
| 2010+ | −0.61 | −2.23 | −0.52 | −2.43 |

A modelled starter run comes through as about a third to three quarters of an actual run. A modelled pen run comes with about 2–3 actual runs saved. So the fitted pen/starter ratio can be far above the pLi ratio. Three readings fit this, and the team-level data cannot tell them apart:

1. **Compression.** The model shrinks relievers' runs (role trust 0.25, the RP shrink) and over-spreads starters' (stamina and depth effects). The weights then undo a scale error, and that transfers to card choice.
2. **Proxy.** The pen term stands in for roster quality the model doesn't see (corr(starters, pen) 0.44–0.64). The weight then predicts team wins but overprices any one reliever, Hader included.
3. **Leverage.** It is real (section 1) but small next to the gap.

The RA ratios (4.4–7.4 in 1977–93) also don't match the win-fit ratios (about 3). Batters faced per game rises with runs allowed, which biases both terms. So treat the table as direction and size, not as replacement weights.

**The test that would separate readings 1 and 2:** at card level, regress each reliever's observed runs per batter on his model runs, and do the same for starters. A reliever slope well above 1 means compression; near 1 means proxy. If it is proxy, a 1977–93 closer is overpriced even though the band's weights predict wins.

**How the objective uses this.** `penTilt` normalises the pen's slots to mean 1 (`roster-objective.ts`). The pen / starter level comes only from the fitted team weights; measured leverage sets only the split within the pen. The closer slot's own weight (R × ~1.6) has not been tested against wins. The harness has a pitRP for the whole pen, not for the closer.

## 4. What changes in practice

### Put it in the Books, round 1 (Perfect 101+), 1977–93 band

`scripts/.scratch/draft-pick-rpw.mts thursdaynightputbooks "" "<pack>"`. The pack is the 10 cards in contention, scored exactly (#87401 Hader, #87023 Uehara, #87738 W. Johnson, #87608 Misiorowski, #82752 Trout 103, #87502 Trout 102, #87627 Parker, #87543 Musial, #87722 Ruth, #87625 Joss). SPW_SCALE = S and RPW_SCALE = R / 3, against the band's 1 / 3. Gaps are runs behind the top card. The "wins" column is the leak-free range against the current weights.

| S / R | wins (1977–93, 4 runs) | 1st | 2nd | 3rd | W. Johnson | Hader | best non-closer |
|---|---|---|---|---|---|---|---|
| **1 / 3 (current, kept)** | — | **Hader** | Uehara −0.9 | Musial −31.8 | −50.9 | — | Musial −31.8 |
| 1 / 2.5 | 5–13/40 | Hader | Musial −0.6 | Uehara −0.8 | −44.2 | — | Musial −0.6 |
| 1 / 2 | 0–10/40 | Hader | Uehara −0.6 | Parker −13.4 | −16.2 | — | Parker −13.4 |
| 1 / 1.5 | 0–7/40 | Trout 103 | Parker −5.0 | Musial −10.4 | −15.1 | −21.8 | Trout 103 |
| 1 / 1.25 | 0–5/40 | Parker | Trout 103 −2.1 | Trout 102 −16.0 | −23.2 | −40.2 | Parker |
| 1.25 / 1.5 | 0–2/40 | W. Johnson | Misiorowski −5.5 | Joss −8.5 | — | −20.8 | W. Johnson |
| 1.5 / 1.8 | 0–1/40 | W. Johnson | Misiorowski −4.4 | Ruth −7.4 | — | −14.3 | W. Johnson |
| 1.5 / 2 | 0–2/40 | W. Johnson | Misiorowski −4.4 | Joss −8.0 | — | −15.6 | W. Johnson |

- **Pen ≥ 2 with starters 1** (the region the wins back): a closer is first.
  - At 1 / 3 that is Hader by 0.9 over Uehara, so read it as "a closer, and Hader by a hair".
  - At 1 / 2 Hader leads Uehara by 0.6. His 13.4 lead is over the best non-closer, Parker.
- **Johnson leads** once starters go to 1.25+ with the pen at 2 or under.
- **A bat leads** only at starters 1 with the pen at 1.5 or under.
- **The exact scores aren't noise-free.** Musial runs −31.8 / −0.6 / −26.2 at pen 3 / 2.5 / 2, while Parker, Ruth and Trout move steadily. The 1 / 2.5 Musial figure looks like a play-out artefact.
- **Score the actual pack.** The pool-wide listing (no pack given) mixes quick and exact scores. At 1 / 2 it dropped Hader out of the top 15, while the exact pack run put him first.
- **Open question:** the closer's own slot (section 3, reading 2), not the pen's total weight.

### Draft About Nothing, pick 1 (Bronze, 1989, 1977–93 band)

These come from the pool-wide listing, with quick scores, so read them as indicative.

| S / R | 1st | 2nd | gap | top-six spread |
|---|---|---|---|---|
| 1 / 3 (current, kept) | Deion Sanders CF 69 | Ernie Clement 3B 64 | 0.9 | 5.0 |
| 1 / 2.5 | Randy Myers RP 69 | Zoilo Versalles SS 68 | 9.1 | 15.5 |
| 1 / 2 | Deion Sanders | Zoilo Versalles | 3.1 | 6–7 |
| 1 / 1.5 | Jody Davis C 68 | Ernie Clement | 0.6 | 6–7 |
| 1 / 1.25 | Mickey Rivers CF 65 | Ernie Clement | 0.7 | 2.9 |
| 1.25 / 1.5 | Pete Rose LF 69 | Phil Garner 2B 69 | 5.1 | 11–16 |
| 1.5 / 1.8 | Phil Garner | Brett Lawrie 3B 63 | 12.3 | 11–16 |
| 1.5 / 2 (prod) | Phil Garner | Ernie Whitt C 68 | 4.0 | 11–16 |

At the kept weights pick 1 is close to flat: the top six sit within 5 runs. The leader moves non-monotonically (Myers at pen 2.5 but not at 3), which is quick-score noise.

### Tournament rebuilds: staff shape

`current-rosters --only <id> --all --starts 8 --extra "--sp-weight … --rp-weight …"`, seeded from the saved roster.

**515 Daily Dank (1991, 40–49), 1977–93.**
- The same 26 cards under all five pairs (1/3, 1/2, 1.5/2, 1.25/1.5, 1/1.25), at 5 SP / 6 RP.
- The only change: at starters ≥ 1.25 or pen ≤ 1.25, Nate Robertson moves to SP5 and Marco Estrada to the pen.
- CL is Randy Choate throughout. The Iron pool leaves almost no choice.

**9100164 Daily Bronze 1946-2025 (1984 env, Busch, ≤69, 5 SP / 6 RP), 1977–93.** Four pairs (1/3, 1/2, 1.5/2, 1/1.25). One card of 26 changes, the same card under all three alternatives.

| | 1 / 3 (current, kept) | 1 / 2, 1.5 / 2, 1 / 1.25 |
|---|---|---|
| rotation | Lolich (117), Valenzuela (108), Fidrych (83), Hurst (86), **Erik Hanson (83)** | Lolich, Valenzuela, Fidrych, **Pedro Martinez (69)**, Hurst |
| pen | CL Randy Myers (17), Reardon (22), Will Smith (17), Sherry (48), **Pedro Martinez (69)**, Skubal (68) | CL Randy Myers, Reardon, Will Smith, Sherry, Skubal, **Mike Myers (4)** |

Pen 3 doesn't strip the rotation or stack short arms. It keeps Martinez in the pen as a third long man and carries a fifth starter. The closer and the top three relievers are the same everywhere. Every build passes the roster check.

**9110185 Daily Diamond 1970-99 (1998 env, Wrigley, ≤99, 5 SP / 7 RP), 1994–2009: current 1 / 2.5 against the PR's 1.25 / 2.**
- Both builds have the same 26 cards and the same staff order:
  - rotation: Glavine, Danny Jackson, Maddux, Tommy John, Catfish Hunter (VAR);
  - pen: CL Rollie Fingers, Gregg Olson (VAR), Duane Ward (VAR), Steve Howe, Tony Fossas (VAR), Joe Sambito, Dave Righetti.
- Objective: 444.2 against 447.0, on different scales, so the two numbers can't be compared.
- Both runs passed the weights as `--sp-weight` / `--rp-weight` (series base 1.28 / 0.41 × the pair), which switches off the field-staff split. So this is an A/B, not the production build.
- Both climbed about +40 from the saved roster. With the field-staff split off, that gap says nothing about whether the saved pick is stale.

**Scope.** In these collection builds the pair moves about one card. In drafts it can decide the first pick, because a Perfect closer and a Perfect starter or bat compete for one slot.

## 5. Real-baseball WAR shares (L.J.'s direction, 12-17)

L.J. asked for a lower pen weight, starters above relievers, and bats / starters / pen closer to real WAR shares (about 57 / 33 / 10). I tested that directly.

**Implied share.** For each band I measured how much of the model's team score each group carries: share = cov(group term, score) / var(score), within export, leak-free (centred quality), weighted by games. Shares sum to 100%. "WAR-matched" is the starter / pen pair whose shares come closest to 57 / 33 / 10, with gloves and framing unchanged. Held-out r is against the current weights, export halves (series halves in brackets), 40 half-samples.

| Band | Current S / R | Current share bats / SP / pen | WAR-matched S / R | WAR-matched held-out Δr | wins /40 |
|---|---|---|---|---|---|
| ≤1945 | 1.5 / 2 | 69 / 26 / 5 | 2.1 / 3.0 | −0.0020 | 0 (–) |
| 1946–76 | 1.5 / 2 | 45 / 43 / 12 | 0.95 / 1.4 | −0.0002 | 17 (18) |
| 1977–93 | 1 / 3 | 47 / 26 / 27 | 1.05 / 1.1 | −0.0042 | 0 (0) |
| 1994–2009 | 1 / 2.5 | 42 / 29 / 29 | 0.85 / 0.75 | −0.0039 | 0 (3) |
| 1994–2009, PR | 1.25 / 2 | 42 / 37 / 22 | | +0.0008 | 38 (37) |
| 2010+ | 1.5 / 2 | 51 / 31 / 18 | 1.45 / 1.1 | −0.0018 | 0 (0) |

Other 1977–93 pairs against 1 / 3: 1 / 2.5 −0.0003, 1 / 2 −0.0011, 1.5 / 2 −0.0024, 1.5 / 1.5 −0.0038. All lose.

- **WAR-matched weights lose held out in every band where they differ from today.** The loss is largest exactly where the pen share is largest (1977–2009). In 1946–76 and before 1946 the model already sits near or below a 10% pen share.
- **Why the archive disagrees with WAR.** WAR shares describe real MLB rosters, where a pen is 7–8 replacement-ish arms. A PT pen is chosen, and its spread between teams is much wider than MLB's: one team runs five 100-plus relievers, the next runs 60s. Share of explained win variance is not share of total value. A group with a big spread between teams explains more of the win spread even at modest per-batter value. Section 3 adds that the model's pen runs arrive at 2–3× their face value in actual runs allowed, so part of R is a scale correction, not a value claim.
- **Drafts under WAR-matched 1977–93 weights (1.05 / 1.1).** Books round 1 becomes Ruth +12.7 over Trout 102, Trout 103 −13.7, W. Johnson −13.8; Hader falls to 9th (−37.9). Nothing pick 1: Versalles over H. Ramírez by 0.4 (a coin flip either way). 6L round 1 (2001 environment): Jody Davis, then Jaso, under current, PR and WAR weights alike.
- **Verdict.** Moving to WAR shares would make the draft tool and the roster builder agree with baseball intuition and disagree with how PT teams actually win. The archive says no in 1977–2009 and 2010+. The one change it supports (1994–2009 starters 1.25 / pen 2) does move toward L.J.'s direction: starters up, pen down, pen share 29% → 22%.

## 6. Cap and slots events

The question: everyone saves cap points on cheap relievers; are we overvaluing pitching there? Cap and slots events already cap the pen at `CAPPED_PEN_WEIGHT` 1.85 (`teamWeights(year, {rationed})` takes min(R, 1.85); starters are not capped).

**How teams spend.** Exports list only cards that played, so this is played value, 25,140 teams in 383 cap/slots exports.

| Group | Per card: bats / SP / pen | Share of played value |
|---|---|---|
| Cap field (7,327 teams) | 69.3 / 73.1 / 63.1 | 55 / 21 / 24 |
| Cap top quarter by win% | 69.4 / 73.3 / 62.0 | 55 / 21 / 24 |
| Slots field (17,813) | 77.2 / 83.2 / 70.8 | 56 / 21 / 23 |
| Slots top quarter | 77.1 / 83.6 / 70.0 | 56 / 20 / 23 |
| **Our cap builds (28, all 26 cards)** | **66.2 / 72.3 / 54.7** | 60 / 20 / 20 |
| Our slots builds (16) | 78.8 / 87.3 / 72.4 | 58 / 20 / 22 |

- Winners spend the same way as the field, within a point per card. Their pen cards run about 1 point cheaper.
- **We already go cheap on the pen in cap: 54.7 per pen card against the field's 63.1, eight points lower.** Our starters match the field and our bats run three points lower. In slots we sit 1–4 points above the field in every group, because slots ration cards by tier rather than points.
- So "we overvalue pitching in caps" is not what our saved cap rosters show. They already put less into the pen than the teams we play.

**Does pen value predict winning once total value is held?** A regression of win% on summed card value by group came out with negative starter coefficients in every cell, which cannot be real. The cap makes the three sums collinear (more for one group means less for the others), and played-card sums depend on games played. I did not use it. The harness test below answers the same question without that problem: it holds bats and starters at their model runs and asks how much weight the pen term should carry.

**Leak-free held-out test of the capped pen weight.** Units are series whose current format is cap or slots. Each row is against today's capped weights (R 1.85). Export halves, series halves in brackets.

| Format, band | Teams / exports / series | R 1.0 | R 1.5 | R 2.0 | R 2.5 | Starters 1.25, R 1.85 |
|---|---|---|---|---|---|---|
| Cap ≤1976 | 1,217 / 19 / 4 | +0.0019 37 (24) | +0.0011 40 (32) | −0.0006 0 | −0.0028 0 | |
| Cap 1994–2009 | 1,368 / 20 / 4 | −0.0002 20 | +0.0004 26 (20) | −0.0003 7 | −0.0018 6 | **+0.0035 40 (40)** |
| Cap 2010+ | 4,746 / 53 / 9 | −0.0045 0 | −0.0013 0 | +0.0004 37 (37) | +0.0009 31 (32) | |
| Slots ≤1976 | 4,315 / 63 / 5 | −0.0004 12 | −0.0000 18 | −0.0000 14 | −0.0003 10 | |
| Slots 1977–93 | 3,875 / 73 / 3 | | −0.0004 14 (0) | +0.0001 21 (32) | | −0.0017 0 (12) |
| Slots 1994–2009 | 4,446 / 54 / 3 | | −0.0006 8 (8) | +0.0001 25 (20) | | **+0.0010 38 (40)** |
| Slots 2010+ | 5,242 / 101 / 7 | −0.0008 9 | −0.0001 16 | −0.0001 11 | −0.0006 8 | |

- **1.85 sits on a flat stretch.** No direction holds across cells. Lower helps a little in cap before 1977 (4 series), higher helps a little in cap 2010+, and everything else is within ±0.0006. The biggest, best-sampled cells (slots 2010+, cap 2010+) say do not go lower.
- **The PR's 1994–2009 starter rise carries into cap and slots and wins there too** (cap +0.0035, 40/40; slots +0.0010, 38–40/40). Starters are not capped, so under the PR a 1994–2009 capped event scores starters 1.25 / pen 1.85.
- **Caveat on formats.** The format tag is the series' current one; most archived exports carry no format of their own. On the few exports whose archived format is known (1–2 series per cell) the signs flip between cells. Treat these as "no evidence to move 1.85", not as a fitted value.
- **Implied pen share in capped events** is already 12–25% (bats 46–78%), well under the 27–29% of uncapped 1977–2009.

**Verdict: keep `CAPPED_PEN_WEIGHT` 1.85.** The cheap-pen habit L.J. sees is already in our cap builds.

## Recommendation

1. **1977–93: keep starters 1 / pen 3.** It is the best pair in every construction, leak-free included. Hader (or Uehara) first in Books round 1 follows from that.
2. **1994–2009: starters 1.25 / pen 2** (PR). It clears 37/40 in all four leak-free runs. The change is small (+0.001 r) and undoes a 10-25 choice that rode on the leak.
   - In cap and slots events the pen stays at `CAPPED_PEN_WEIGHT` 1.85; the starter rise to 1.25 applies there too and wins held out (section 6).
   - Card Fit's cache key is bumped (`fit-v9`) so prices refresh.
3. **Do not move to WAR-share weights.** They lose held out in every band where they differ from today (section 5). The 1994–2009 change is the step in L.J.'s direction that the archive backs.
4. **Keep `CAPPED_PEN_WEIGHT` 1.85.** Our cap builds already spend eight points per pen card less than the field (section 6).
5. **Fit the harness leak-free from now on.**
   - Any refit of team weights should use fixed shares or centred quality, not raw pitSP / pitRP.
   - Build the share in teams.mts on the same rule as pitSP. Today `bfSP` counts any pitcher with a start, while pitSP needs GS ≥ half of G. The checker re-ran with matched rules and nothing moved, but the gap should be closed.
6. **Follow-ups:**
   - **2010+ starter weight.** Leak-free, 1.25 / 2 beats production 1.5 / 2 in 38–40/40. This moves the PT default and needs its own review.
   - **The closer slot.** Have teams.mts emit the top-VAL reliever's term (`pitCL`) and fit it against the rest of the pen. Add the card-level reliever-vs-starter slope test from section 3. Together these say whether a Hader-type closer earns R × 1.6 or the pen weight is partly a proxy. That is what decides Books round 1.

## Reproduce

From `web/` (the harness build reads the archive and the card table; ~25 minutes):

```sh
MV2_TOURDIR=Archive/Completed MV2_NO_LEAGUE=1 MV2_DIR=/tmp/mv2 node --env-file=.env.local --import tsx scripts/model-v2/teams.mts
python3 -I scripts/model-review/leverage-bands.py ../Archive/Completed /tmp/mv2/teams.json
python3 -I scripts/model-review/penweights-leverage.py /tmp/mv2                 # raw (leaky), export halves
FIXSHARE=1 python3 -I scripts/model-review/penweights-leverage.py /tmp/mv2      # fixed share
CENTREQ=1 python3 -I scripts/model-review/penweights-leverage.py /tmp/mv2       # centred quality
BYSERIES=1 FIXSHARE=1 python3 -I scripts/model-review/penweights-leverage.py /tmp/mv2
BYSERIES=1 CENTREQ=1 python3 -I scripts/model-review/penweights-leverage.py /tmp/mv2
SPW_SCALE=1.5 RPW_SCALE=0.6667 node --env-file=.env.local --import tsx scripts/.scratch/draft-pick-rpw.mts thursdaynightputbooks "" "#87401; #87023; #87738; #87608; #82752; #87502; #87627; #87543; #87722; #87625"
```

`scripts/.scratch/` lives only in the Mac checkout (not in git). Nothing was written to the database or to saved rosters. Raw outputs are in the session notes folder (`pen-weight-2026-12-17/`).
