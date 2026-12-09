# Championship buys and owned-card rebuild, 2026-12-08 (Claude)

L.J. 12-08: "Yes, do both". Confirm the four PTCS 9 Championship buys with full rebuilds, and rebuild the events that gain from cards he already owns. Collection 476, shop 475. Nothing saved yet.

## PTCS 9 Championship buys (12-12)

env-roster, 4 starts, seeded from the saved 12-06 ptcs9 picks; the free build and the build with the card assumed owned. Prices are last-10 sale averages from shop 475, not live asks: only Riggins had an ask (35k; bid 13.3k, last 10 ~14k). Bids: Banks 55.6k, Espinal 12.5k; Reggie Smith and Carlos Gonzalez none.

| Bracket | Saved pick | Free rebuild | With the buy | Buy adds | Last 10 sales | Who moves |
|---|---|---|---|---|---|---|
| Open 9090006 | 2506: 454.9 | 454.9 | 473.1 | **+18.2** | Ernie Banks 86621 ~76k | Banks SS vs RHP, 3B vs LHP; Hornsby to 2B vs RHP; Jackie Robinson out |
| Diamond 9090005 | 2507: 384.9 | 384.9 | 394.5 | **+9.6** | Reggie Smith 87417 ~42k | Smith RF vs RHP; Bo Jackson to LF; CJ Abrams out |
| Diamond, + Riggins | | | 401.5 | +7.0 more | Bill Riggins 87577 ~35k | Riggins SS vs RHP, 3B vs LHP; Arenado and Josh Harrison out, J.H. Russell VAR in |
| Iron 9090001 | 2503: −43.9 | −39.9 (Matt Williams, owned) | −33.6 | **+6.3** | Santiago Espinal 86218 ~40k | Espinal 2B vs both; Chris Taylor and Espinosa out |
| Gold 9090004 | 2502: 368.7 | 370.4 (Allen Craig VAR, owned) | 375.3 | **+4.9** | Carlos Gonzalez 87533 ~40k | Gonzalez LF vs LHP, DH vs RHP; Francoeur VAR out |

All builds pass the rule checks. Load files (save only once the card is bought and uploaded, or with `--assume-owned`):
- `Inbox/rosters/ptcs9championship-9090006-claude-2026-12-08-buy-banks.txt`
- `…-9090005-…-buy-reggie.txt` and `…-buy-reggie-riggins.txt`
- `…-9090001-…-buy-espinal.txt` (includes Matt Williams); without the buy: `…-9090001-…-owned.txt` (+4.0)
- `…-9090004-…-buy-cargo.txt` (includes Craig VAR); without the buy: `…-9090004-…-owned.txt` (+1.7)

## Owned-card rebuild (`current-rosters --changes`, tag 2026-12-08-owned)

24 events flagged; 20 built and legal, 4 unchanged (Diamond Jumble 531, Goldfather II 567, Low Gold Cap 9100191, Gold Rush 540). Manifest `Inbox/rosters/current-2026-12-08-owned.tsv`.

**The screen overrated Hank Thompson VAR and Joey Votto VAR.** Forced into Goldfather II at 4 starts: Thompson −0.6 (he lands on the bench; Walcott +20.7 at 3B beats his +12.1), Votto −1.4, both −2.0, against screen gains of +14.3 and +7.0. Sporer's took Allen Craig VAR (+1.7), not Votto (+12.5 screened). Cause not found. One possibility: Card Fit reads own-series play that the build leaves out (`--obs-exclude`).

### Card gains (format unchanged), saved pick → rebuild

| Event | Gain | In |
|---|---|---|
| Daily Bronze 1946-2025 9100164 | +12.2 | Brett, Biggio VAR |
| Daily Bronze Heart 9100182 | +10.3 | Brett, Paul Waner |
| Daily Low Bronze Only 519 | +6.6 | Brett, Biggio VAR, Tony Gwynn Jr. |
| Tuesday Silver Childhood 9100145 | +6.3 | Smoltz |
| Daily Early Bronze 525 | +5.2 | Brett, Blalock |
| Daily Iron 1970-Present 9100113 | +4.0 | Matt Williams |
| Daily Low Silver Only 9100197 | +3.9 | Allen Craig VAR, Boada |
| Daily Golden Heart 635 | +3.2 | Brett |
| Daily Iron Lunch 562 | +2.8 | Matt Williams |
| Saturday Iron Warriors 534 | +2.4 | Matt Williams |
| Daily Late Silver 523 | +2.1 | Allen Craig VAR, Smoltz |
| Daily Low Bronze Cap 9100189 | +2.1 | Brett |
| Tuesday Sporer's Sandlot 539 | +1.7 | Allen Craig VAR |

These 13 add +63.3 in total. Left as saved because they're noise: Nightmare Cap 569 (+0.5), Diamond Variety 541 (+0.0, Markham VAR swap), Silver and Gold Cap 538 (+0.0).
- Brett is 87646 (64, Bronze, 1978); SS 89 clears the SS 85 floor.

### Format changes, confirmed at 16 starts (tag 2026-12-08-new, manifest `current-2026-12-08-new.tsv`)
The saved picks for these were built on the old rules for the 12-06/12-07 runs. Scored on the catalogue's new rules, they drop a lot. The 16-start builds match the 1-start ones exactly.

| Event | Next run | Old pick on new rules | New-format build |
|---|---|---|---|
| Thursday Splendid Silver Spectacular 537 | Thu 12-10 (new format per the 12-06 note) | 200.5 (2499) | 313.9 |
| Monday Wonky Historical Slots 544 | Mon 12-14 | 225.1 | 276.3 |
| Monday Up And At Them Bronze 536 | Mon 12-14 | 112.0 (2582) | 151.3 |
| Sunday Open Main Event 547 | Sun 12-13 | 729.9 (2581) | 762.2 |

If the Monday or Sunday screen still shows the old rules, those need old-format builds instead.
