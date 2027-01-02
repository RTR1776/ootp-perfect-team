# Sunday PD Main Event draft, 2027-01-02 (Claude)

Default run environment (2010), DH, 1958 Tiger Stadium, Bo7, 256 teams, starts Sun 1-3 3:59 PM. Drafted in chat from L.J.'s pack screens with `draft-live.mts --format sundaypdmainevent`; 120.7 on the board. Not saved in the app.

| Round | Kept | Notes |
|---|---|---|
| 1 | Gary Carter 103 | Andruw Jones 5.1 back |
| 2 | Jesse Houston 100 | Seaver 7.1 back |
| 3 | Josuar Gonzalez 98 | Kemp 1.8 back |
| 4 | Mariano Rivera 99, Birdie Cree 92 | Perry level with Cree |
| 5 | David Freese 84, Tom Burgmeier 83 | |
| 6 | Bobby Doerr 87, Gregg Olson 88 | |
| 7 | Andre Dawson 77, Travis Sykora 78 | |
| 8 | Alec Burleson 75, Justin Verlander 72 | Greinke 1.0 back; the third SP on his roster panel was not visible |
| 9 | Jose Ramirez 77, Diamond Pipkins 72 | recommended; not confirmed in words |
| 10 | Adam Cimber 69, Lawrence Butler 62 | recommended; not confirmed in words |
| 11 | Roldy Brito 69, Germany Smith 68 | L.J.'s pick: Smith over Suarez (1.4) |
| 12 | Mike Fornieles 67, Yadier Molina 62 | L.J.'s pick: a glove-first backup catcher over Junis |
| 13 | Galvis 58, Wood 55, Deion Sanders 53, Appier 48, Way 45 | recommended; best of all 792 sets of five |

The screen's Positions Seen totals: 12 at each fielding spot, 28 SP, 32 RP (`PACK_MIX` in `engine.ts` says 30/30, so `--seen` was given SP + 2 and RP - 2). DH cards count as 1B. The totals add up to the 156 cards dealt, so the last pack's positions are known before it is opened; the count was exact here.

```
--- lineup vs RHP ---   (name, value, bats, year, runs/700 PA on this board)
R:C     Gary Carter                103  R  1985   +26.6 fld +22.3  park:R DEF 130/130 +14.4  #87828
R:1B    David Freese                84  R  2011    +5.4 fld  +1.1  park:R DEF  93/ 93 +3.3  #87137
R:2B    Bobby Doerr                 87  R  1948    +3.2 fld  -1.2  park:R DEF 145/145 +10.3  #87659
R:3B    Jose Ramirez                77  S  2019    -1.4 fld  -5.7  park:L DEF  85/ 92 -1.6  #86719
R:SS    Josuar Gonzalez             98  S  2026   +27.9 fld +23.6  park:L DEF 116/131 +3.4  #85118
R:LF    Andre Dawson                77  R  1977   -13.0 fld -17.4  park:R DEF 117/117 +3.5  #85223
R:CF    Roldy Brito                 69  S  2026   -11.9 fld -16.2  park:L DEF 105/119 -1.3  #84776
R:RF    Birdie Cree                 92  R  1911   +17.6 fld +13.3  park:R DEF  86/ 93 -2.1  #87753
R:DH    Alec Burleson               75  L  2026   +25.0 fld +20.7  park:L  #87393

--- lineup vs LHP ---
L:C     Gary Carter                103  R  1985   +42.0 fld +40.4  park:R DEF 130/130 +14.4  #87828
L:1B    David Freese                84  R  2011   +10.3 fld  +8.8  park:R DEF  93/ 93 +3.3  #87137
L:2B    Bobby Doerr                 87  R  1948    +1.5 fld  -0.1  park:R DEF 145/145 +10.3  #87659
L:3B    Josuar Gonzalez             98  S  2026   +25.9 fld +24.3  park:R DEF 118/131 +7.0  #85118
L:SS    Germany Smith               68  R  1892   -14.3 fld -15.9  park:R DEF 108/108 +0.4  #87333
L:LF    Andre Dawson                77  R  1977    +0.5 fld  -1.1  park:R DEF 117/117 +3.5  #85223
L:CF    Roldy Brito                 69  S  2026   -10.1 fld -11.6  park:R DEF 105/119 -1.3  #84776
L:RF    Birdie Cree                 92  R  1911   +27.5 fld +26.0  park:R DEF  86/ 93 -2.1  #87753
L:DH    Jose Ramirez                77  S  2019    +0.1 fld  -1.5  park:R  #86719

--- batting order vs RHP --- (5.02 runs/game; The Book's order 5.02)
  1. Birdie Cree RF
  2. Josuar Gonzalez SS
  3. Bobby Doerr 2B
  4. Gary Carter C
  5. Alec Burleson DH
  6. David Freese 1B
  7. Jose Ramirez 3B
  8. Andre Dawson LF
  9. Roldy Brito CF

--- batting order vs LHP --- (5.14 runs/game; The Book's order 5.14)
  1. Gary Carter C
  2. Bobby Doerr 2B
  3. Josuar Gonzalez 3B
  4. Birdie Cree RF
  5. David Freese 1B
  6. Jose Ramirez DH
  7. Andre Dawson LF
  8. Germany Smith SS
  9. Roldy Brito CF

--- rotation ---
SP1     Jesse Houston              100  R  1937   +21.0 fld +21.5   SP STM  99  #87684
SP2     Justin Verlander            72  R  2023    +1.5 fld  +2.0   SP STM  74  #87010
SP3     Diamond M. Pipkins          72  L  1942    -0.0 fld  +0.5   SP STM  69  #87324
SP4     Travis Sykora               78  R  2026    -2.3 fld  -1.7   SP STM  70  #85120
SP5     Mike Fornieles              67  R  1957   -12.1 fld -11.6   SP STM  63  #83168

--- bullpen ---
CL      Mariano Rivera              99  R  1999   +17.4 fld +18.0   CL STM  15  #87665
RP1     Gregg Olson                 88  R  1989    +4.2 fld  +4.8   CL STM  21  #86946
RP2     Tom Burgmeier               83  L  1980    +3.3 fld  +3.9   CL STM  24  #85208
RP3     Adam Cimber                 69  R  2018    -6.0 fld  -5.4   RP STM  17  #84271
RP4     Beck Way                    45  R  2026   -26.8 fld -26.3   RP STM  26  #85988
RP5     Kevin Appier                48  R  2000   -21.7 fld -21.2   SP STM  72  #85346
RP6     Kerry Wood                  55  R  2000   -22.6 fld -22.0   SP STM  68  #83020

--- bench ---
BN1     Deion Sanders               53  L  1995   -11.0 fld -15.4  park:L  #86377
BN2     Germany Smith               68  R  1892   -22.5 fld -26.8  park:R  #87333
BN3     Lawrence Butler             62  L  2026   -26.1 fld -30.5  park:L  #84894
BN4     Freddy Galvis               58  S  2019   -30.7 fld -35.0  park:L  #85743
BN5     Yadier Molina               62  R  2007   -42.6 fld -46.9  park:R  #86450

--- depth chart vs RHP --- (Utility 1 / Utility 2 off the bench; a defensive sub where his glove is 3+ runs a season better)
  C   Gary Carter                U1 Yadier Molina 122            U2 -
  1B  David Freese               U1 Alec Burleson 75             U2 Lawrence Butler 76
  2B  Bobby Doerr                U1 Freddy Galvis 121            U2 -
  3B  Jose Ramirez               U1 NONE                         U2 -
  SS  Josuar Gonzalez            U1 Germany Smith 108            U2 Freddy Galvis 106
  LF  Andre Dawson               U1 Lawrence Butler 85           U2 -
  CF  Roldy Brito                U1 Deion Sanders 90             U2 -
  RF  Birdie Cree                U1 Lawrence Butler 81           U2 -
  pinch hitters: Deion Sanders, Germany Smith, Lawrence Butler, Freddy Galvis · pinch runners: Deion Sanders (SPE 112), Germany Smith (SPE 73), Lawrence Butler (SPE 48)

--- depth chart vs LHP --- (Utility 1 / Utility 2 off the bench; a defensive sub where his glove is 3+ runs a season better)
  C   Gary Carter                U1 Yadier Molina 122            U2 -
  1B  David Freese               U1 Lawrence Butler 76           U2 Alec Burleson 75
  2B  Bobby Doerr                U1 Jose Ramirez 92              U2 Freddy Galvis 121
  3B  Josuar Gonzalez            U1 Jose Ramirez 85              U2 -
  SS  Germany Smith              U1 Freddy Galvis 106            U2 -
  LF  Andre Dawson               U1 Lawrence Butler 85           U2 -
  CF  Roldy Brito                U1 Deion Sanders 90             U2 -
  RF  Birdie Cree                U1 Lawrence Butler 81           U2 -
  pinch hitters: Yadier Molina, Freddy Galvis, Lawrence Butler, Alec Burleson · pinch runners: Deion Sanders (SPE 112), Lawrence Butler (SPE 48), Freddy Galvis (SPE 35)

vs RHP lineup: 4 of 9 bat from the left side (the platoon edge); this park favours left-handed bats
```
