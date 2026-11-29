# HD453 playoffs: KC Torrent at False Hustle (Claude, 2026-11-29)

**Data:**
- **Uploads:** HD453 all / vL / vR (uploads 446–448) and PEL (443–445), 11-29.
- **Panel:** rebuilt from the database (121,265 rows), then `league-resid.py`.
- **Lineups:** `FAMILY=HD PARK="1952 Yankee Stadium" league-lineup-blend.mts … 2010`.
- **Staff:** `FAMILY=HD league-staff-check.mts`.
- **Orders:** `league-order.mts`.
- **Scouting:** `web/scripts/.scratch/scout.mts` (untracked).
- **Park:** the series is in False Hustle's park, which isn't on file. The lineups are scored at KC's park.

## False Hustle

- **Team:** 42.1 WAR, 5th of 30 (KC 37.2, 9th). Their offence is .336 wOBA vs RHP (11th) and .335 vs LHP (9th), so it's balanced.
- **vs RHP they stack lefties:**
  - Brett .392 (364 PA), J. Hamilton .342, Yaz .326, Seager .321, Utley .289, C. Smith .287.
  - The right-handed bats are Andruw .364, Arenado .361 and Bresnahan .350.
- **vs LHP they turn right-handed:**
  - A-Rod .365 (268 PA), D. Lee .374, Arias .376, Andruw .373, Arenado .346, Posey .330.
  - Utley, Smith and Yaz stay in.
- **Rotation:**
  - Kershaw (L, FIP 4.00; 3.76 vs LHB);
  - Koufax (L, 3.92; 4.19 vs RHB);
  - Yamamoto (R, 3.80);
  - Mathewson (R, 4.00; **4.66 vs LHB**, 3.06 vs RHB);
  - Brown (R, 3.66).
- **Pen:**
  - Varland 2.88 FIP, both sides;
  - Miller (L, 3.03 vs LHB);
  - Uehara (3.21 vs RHB, 4.22 vs LHB);
  - Hader (L);
  - weak: Britton 5.18, Beckett VAR 4.87, Verlander 4.57.

## KC staff

Edge for each starter against False Hustle's lineup. Their lineup vs LHP is about 6 RHB and 3 LHB; vs RHP it's about 6 LHB and 3 RHB. Each figure is KC's raw HD/PEL league edge on that side, weighted by that mix (runs per 9):

| | vs FH lineup | Model SP/9 |
|---|---|---|
| Sale (L) | +0.20 | +0.25 |
| Sheets (R) | +0.19 | +0.17 |
| Brown (R) | +0.15 | +0.16 |
| Bumgarner (L) | +0.13 | +0.17 |
| Plank (L) | +0.12 | +0.12 |
| Hershiser (R) | +0.11 | +0.15 |

- **Rotation:** Sale, Sheets, Brown, Bumgarner. Sale goes again in a deciding game.
- **Long men:** Hershiser and Plank.
- **Pen, raw league edge vs LHB / vs RHB:**
  - Miller CL (+0.43 / +0.61, both sides);
  - **Hernandez for Brett, Hamilton and Seager** (+0.75 vs LHB);
  - Britton (+0.45 / +0.31);
  - Ryan, a lefty specialist (+0.59 vs LHB, −0.06 vs RHB);
  - Varland.
- **Hader comes off** to make room for a 15th bat: −0.9 runs a season on the model.

## KC lineups (HD model, 2010, blended with league history)

**vs RHP (+112.1, the model's best nine).** Charlie Smith plays RF. Granderson plays CF ahead of Andruw (+13.0 to +6.4), +6.6 in all.
1. Brett 1B
2. Reggie DH
3. Soto LF
4. A-Rod 3B
5. Seager SS
6. C. Smith RF
7. Utley 2B
8. Granderson CF
9. Moreno C

**vs LHP (+87.8).**
1. Edgar DH
2. Utley 2B
3. Andruw CF
4. Pujols 1B
5. Delahanty LF
6. A-Rod 3B
7. C. Smith RF
8. De Vries SS
9. Boone VAR C

- **Seager would be +2.2 at SS, on the bat alone.** The model misses his arm (IF arm 76, about −5 runs per 600 PA at SS in league play: §5 of `League Plan 2026-11-22 (HD, 2010).md`), so De Vries plays.
- **C. Smith over Soto in RF** is +3.7.

**Late innings:** Miller, Hader and Britton are their lefties. Pinch-hit Edgar, Pujols or Delahanty for a lefty bat against them.

## Playoff 26 (15 bats, 11 arms)

- **Bats:** Moreno, Boone VAR, Brett, Pujols, Utley, A-Rod, Seager, De Vries, Soto, Granderson, Andruw, C. Smith, Delahanty, Reggie, Edgar.
- **Arms:** Sale, Sheets, Brown, Bumgarner, Miller, Hernandez, Britton, Ryan, Varland, Plank, Hershiser.
- **Roster check:**
  - 4 SP, 7 RP, 11 arms.
  - Long men with stamina 45+: Plank 104, Hershiser 100 and Hernandez 67.
  - Two catchers (Moreno, Boone) and two shortstops (Seager, De Vries).
  - Backups: Brett and Pujols at 1B; De Vries at 2B and 3B; Granderson, Andruw and Soto across the outfield.
