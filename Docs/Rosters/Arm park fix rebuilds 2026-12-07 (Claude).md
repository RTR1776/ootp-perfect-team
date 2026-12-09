# Arm park fix: rebuilds, 2026-12-07 (Claude)

- **The fix** is [PR 214](https://github.com/RTR1776/ootp-perfect-team/pull/214). Arms now get the park's hand offsets at the bats' trust (0.44), blended by the share of lefties their hand faces.
  - A right-hander against a left-hander with identical ratings, per 700 BF: 1945 Fenway +1.0, 1911 Polo Grounds +1.9, 2026 PNC Field −1.3.
  - The local checkout carries the same change, uncommitted.
- **The builds:** every current event whose park swings 0.5 R/G or more, rebuilt on collection 474. The new formats come from the catalogue.
  - Command: `current-rosters --only … --all --tag 2026-12-07-armpark --jobs 4`.
  - Manifest: `Inbox/rosters/current-2026-12-07-armpark.tsv`.
  - The gains are measured in the new model, from each event's saved 12-06 refresh pick. They mix the fix with today's pack cards.

| Event | Park lean | Saved → build | Staff L/R | In | Out |
|---|---|---|---|---|---|
| Wednesday Rookie Hardware | 1995 Coors, RHB +0.83 | 618.1 → 626.9 (+8.8) | 3/9 → 3/9 | McGonigle 3B, Eric Davis CF | Teixeira, Chipper Jones |
| Daily Silver Slots | 1987 Yankee, LHB +1.03 | 255.0 → 263.6 (+8.6) | 6/6 → 6/6 | Brett 3B, Khalil Greene SS, Carlos Gomez CF, Ryan Braun 3B | Koskie, Sabo, Deion Sanders, Hubie Brooks |
| Daily Roaring Silvers | 1921 Baker Bowl, RHB +0.68 | 89.6 → 94.3 (+4.7) | 6/3 → 4/5 | Heliodoro Diaz (R), Lucas Boada (R) | Pfiester (L), Lockhart (L) |
| Daily Late Bronze | 1948 Briggs, RHB +0.52 | 105.8 → 109.3 (+3.5) | 5/4 → 5/4 | Brett 3B, Biggio 2B | Dave Brain, Carrigg |
| Daily Low Gold Only | 1945 Fenway, RHB +0.94 | 292.5 → 295.7 (+3.2) | 5/4 → 4/5 | Votto 1B, Ferriss (R) | Pedro Alvarez, Randy Jones (L) |
| Daily Low Diamond Only | 1980 Astrodome, LHB +0.67 | 343.8 → 346.2 (+2.4) | 7/4 → 7/4 | DiMaggio CF | Luis Pena |
| Tuesday Live | 2026 PNC Field, LHB +1.15 | 130.0 → 130.5 | 4/8 → 4/8 | same 26 cards | |
| Daily Golden Age | 1911 Polo Grounds, RHB +1.71 | 269.4 → 269.7 | 4/5 → 3/6 | Duggleby (R) | Vean Gregg (L) |
| Daily Wide Open | 1933 Baker Bowl, LHB +0.64 | 821.3 → 821.6 | 5/7 → 6/6 | Chris Sale (L) | Ben Sheets (R) |
| Dr. Dynastic's Time Travelers Slots | 1987 Yankee, LHB +1.07 | 70.7 → 70.9 | 4/7 → 4/7 | same 26 cards | |
| Daily Diamond Jumble Slots | 1994 Mile High, RHB +0.51 | 399.3 → 399.3 | 4/7 → 4/7 | same 26 cards | |

## Reading the table

- **Arm swaps the fix made:**
  - Each one moves with the park: Ferriss for Randy Jones (Fenway), Duggleby for Gregg (Polo Grounds), Sale for Sheets (Baker Bowl, 1933 park).
  - Each is worth well under a run.
  - In Roaring Silvers, Diaz and Boada are today's pack cards; Diaz screened +9.5 there before the fix.
- **The bigger gains are new cards:** Brett, McGonigle, DiMaggio, Votto VAR and Biggio VAR.
- **Low Gold Only:** CC Sabathia still starts. Howe, Lopez and Arroyo stay in the pen.
- **Saved 2026-12-07 on L.J.'s "Save them"**, the 8 with new cards, each replacing its 12-06 refresh pick:
  - Golden Age 2585
  - Late Bronze 2586
  - Low Diamond Only 2587
  - Low Gold Only 2588
  - Roaring Silvers 2589
  - Silver Slots 2590
  - Wide Open 2591
  - Rookie Hardware 2592

  Backup: `Docs/Archive/saved-rosters-2026-12-07-3.json.gz`. Tuesday Live, Time Travelers and Diamond Jumble keep their saved picks (same cards).
- They are built on the new formats. If a daily's screen still shows the old format, build what the screen shows.
