# League plan: PEL this week, 2010 (2026-11-30)

**Assumed:** the run environment is the PT default (2010), with no theme known, and KC is back in PEL (L.J.). **Roster:** the active 26 on collection 458.

## Last week (HD453, exports of 11-29, all in the database)
- Every 11-29 export is in: PEL, HD450, HD451, HD452 and HD453 (snapshots 243–257), with all three splits each.
- **KC in HD453:** 83-74 on pitcher decisions. RS 786, RA 722 (+64), so Pythagorean ~88 wins. 11th of 30 by wins. Team ZR +4.3, wRAA +2.2.
- **Bats (wRAA):**
  - Up: De Vries +17.4, Edgar +12.8, A-Rod +8.3, Reggie +8.2, Seager +6.4, Soto +5.7, Boone VAR +4.2.
  - Down: C. Smith −13.8 (179 PA), Brett −11.2, Pujols −10.2 (117 PA), Utley −9.5, Granderson −8.9.
- **Arms by SIERA:** A. Miller 3.26, Bumgarner 3.78, Hernandez 3.84, Sheets and Sale 3.98, Hershiser 4.20, Hader 4.21, Plank 4.22, Brown 4.24.

## Refit (11-30, with all 11-29 exports)
- **Panel:** 126,455 rows, 17 weeks.
- **Hitter model:** league play returns 0.718 of the tournament edge. Held out r 0.936 by card and 0.857 by week. 11-29 itself scored r 0.904.
- **Arm slope:** k 0.642 → 0.600.
- Wrote `league-model.json` and `league-arm-model.json`.

## Park: stay at 1952 Yankee Stadium
- `park-sweep --league HD453 --on 2026-11-29 --year 2010 --field PEL --field-on 2026-11-29`.
- On KC's 28 cards from the HD export, KC is −10.2 runs against the average PEL club before park.
- 1952 Yankee and 1987 Yankee tie at +6.3. Three Rivers is next at +4.3, and every other park is +3.5 or less.

## Bats (league model blended with league history, K 1,300, PEL, 1952 Yankee)
**One move: Pujols in for De Vries, +5.9 runs a season.** It's all vs LHP: Pujols at 1B +6.3 against Brett's −7.1. De Vries is worth 0 as the third shortstop now that Elly is on the roster.
- **Backups without De Vries:**
  - 2B: Charlie Smith (2B 94).
  - 3B: Brett 88, Smith 98.
  - SS: Seager, Elly, A-Rod 107.
  - 1B: Brett, Pujols.

**vs RHP:**
1. Brett 1B
2. Reggie DH
3. Soto LF
4. A-Rod 3B
5. Seager SS
6. C. Smith RF
7. Utley 2B
8. Granderson CF
9. Moreno C

**vs LHP:**
1. Edgar DH
2. Utley 2B
3. Andruw CF
4. Pujols 1B
5. Delahanty LF
6. A-Rod 3B
7. C. Smith RF
8. Elly SS
9. Boone VAR C

- Elly plays SS vs LHP (bat −5.0, league ZR 0.0), as the 11-22 call for defense vs LHP had it.
- Kemp +1.9 and Bautista +0.4: not worth a spot.

## Staff (PEL arm model, slot innings SP 193 / RP 58)
Collection 458's 11 arms. The best staff is 25.3 runs a season:
- **Rotation:** Brown +0.15, Grant Taylor +0.14, Bumgarner +0.13, Sale +0.13, Sheets +0.11.
- **Pen:** A. Miller CL +0.58, Mason Miller +0.50, Hernandez +0.30, Ryan +0.23, Detmers +0.10, Hader +0.01.

**Flag: Taylor's stamina is 49.** The solver lets anyone over 25 start; the tournament floor is 50. If he can't go deep, the 11-arm staff with Detmers (74) as SP5 is 21.6 (−3.7).

**The alternative is a 12th arm for Delahanty** (Delahanty is worth 1.0 a season, vs LHP; Soto plays LF):
- **Hershiser SP5:** Taylor and Detmers become long men, with a 7-man pen. 24.4 on the model, so about −1.8 net, but it gives a real fifth starter and a full pen.
- **Britton RP:** this only works if Taylor starts. About +2.1 on the staff, so about +1 net.

Model leaders in the extras include Ryan Sloan (+0.17 SP), but on only 225 league IP, which is noise.

## Decided (L.J., 11-30): Taylor can't start
Recommended 26: **Plank in for Delahanty**, on top of Pujols for De Vries. That's 14 bats and 12 arms.
- **Rotation:** Brown, Bumgarner, Sale, Sheets, Plank (+0.11, stamina 104).
- **Pen:** A. Miller CL, Mason Miller, Hernandez, Ryan, Taylor, Detmers, Hader. Long men: Detmers 74, Hernandez 67, Taylor 49.
- **Staff value, runs a season:**
  - Plank: 25.2.
  - Cy Young VAR as SP5: 24.8.
  - Hershiser: about 24.4.
  - 11 arms with Detmers starting: 21.6.
- **Net:** the arm adds +3.6 and dropping Delahanty costs 1.0, so **+2.6**. Soto plays LF vs LHP.
- **vs LHP lineup without Delahanty** (`league-order`): Edgar DH, Soto LF, Utley 2B, Pujols 1B, Andruw CF, A-Rod 3B, C. Smith RF, Elly SS, Boone C.

## Elly or De Vries as the 14th bat (L.J., 11-30: he likes De Vries's coverage)
- **On the model, Elly is +1.2 a season, all vs LHP:** the best nine scores +37.1 with Elly at SS, against +34.5 with Seager at SS. That's inside the noise.
- **De Vries covers 1B 107, 2B 130, 3B 116, SS 115 and LF/RF. Elly is SS only (115).**
  - With Elly as the 14th bat, losing Utley would cost 26.3 runs and Smith 24.7, because nobody can cover their spots.
  - With De Vries, those losses are 5.9 and 10.4.
- **De Vries takes the spot.** He plays SS vs LHP for his glove (league ZR −0.4/600 against Seager's −5.3, Seager's IF arm 76). Their bats vs LHP are about level (−10.8 and −9.6), as in the 11-22 call.

## L.J.'s set roster (screens, 11-30) and suggestions
**What's set:**
- Bats: the 14 with Delahanty and De Vries; no Pujols, no Elly.
- Rotation: Brown, Bumgarner, Sale, Sheets, Hershiser.
- Pen: Mason Miller CL, Hernandez stopper, A. Miller, Detmers, Taylor, Hader, Ryan (specialist vs LHH).

**Suggestions:**
- **Hershiser over Plank:** a tie. The model has Plank ahead by 0.04 a 9, about 0.9 runs a season.
- **Lineups against the model's best nines:**
  - vs RHP: −1.9 a board, about −1 run a season. The best nine plays Soto in LF and Granderson in CF, with Andruw on the bench.
  - vs LHP: −1.8 a board, about −0.8 a season. The best nine plays C. Smith in RF over Soto.
- **Pujols in for Delahanty:** vs LHP best nine +34.5 against +23.3, about **+4.9 a season**. The model counts Delahanty's LF glove.
- **Closer:** A. Miller (+0.58, 5.8k PEL IP) over Mason Miller (+0.50, 491 IP).
- **Drew Rasmussen: corrected.** The first check scored the 2026 Live 100 (82550) by mistake. The card on offer is 87591, the 103 PT Elite 2 mission card (stamina 67, about 720 league IP last week). It scores +0.10 a 9 as SP (Hershiser +0.07, Plank +0.11) and +0.17 as RP (Hader +0.01). As SP5 that is about +0.6 runs a season; in the pen for Hader, about +1.0. A small upgrade.

## Rasmussen bought (L.J., 11-30)
L.J.'s idea was to put Rasmussen in the pen in Orel's place. Without Orel, Detmers (−0.03 a 9) would have to start, because Taylor can't. Scored by hand from per-9 values × slot innings (SP 193, RP 58), against the set staff (Orel SP5, Hader in the pen):
- **Keep Orel SP5, Rasmussen in the pen for Hader: +1.0.** Best.
- Rasmussen SP5 for Orel: +0.6.
- Rasmussen in the pen for Orel, Detmers SP5: −1.7.
