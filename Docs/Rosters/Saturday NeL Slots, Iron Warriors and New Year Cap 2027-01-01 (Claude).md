# New Year Cap check, Saturday NeL Slots, Saturday Iron Warriors: 2027-01-01 (Claude)

Collection 570, shop 569 (uploaded 1-1, 0 unmatched). Exact builder, all legal, every card owned. Load files in `Inbox/rosters/2027-01-01-sat/`.

| Event | Saved | New | Change |
|---|---|---|---|
| Happy New Year 2027 Cap (9300007) | 3164: 474.0 | 474.0 | same 26, nothing saved |
| Saturday Negro Leagues Slots (779) | 3116 | **3167**: 364.1 | same 26 players; Stearnes 97 is now the variant |
| Saturday Iron Warriors (534) | 3146: 53.4 | **3168**: 55.1 | +1.8 (0.8 order, 1.0 cards): Perry VAR and Diekman VAR for Thatcher and Choate; Freeman is now the variant |

- The New Year score uses the same pitching weights as 3164 (`--extra "--sp-weight 1.28 --rp-weight 0.42 --lhp-share 0.35 --lhb-share 0.36"`). On the default weights the search prefers a Stearnes VAR team by 0.5: a tie.
- `card-record.json` is dated 12-31 and exports landed after it. All three were re-run on a refreshed copy (not committed): NeL and Iron Warriors the same 26, New Year +0.2 (a tie).
- 3116 had Stearnes's base copy, so its score as saved isn't shown: the scorer now prices him as the variant.

## Saturday Negro Leagues Slots

| Val | Card | Spots |
|---|---|---|
| 103 | Charlie Smith | R:RF, L:RF |
| 102 | Ed Rile | R:1B, L:1B, SP1 |
| 101 | Pop Lloyd | R:3B, L:3B |
| 100 | Slim Jones | SP3 |
| 99 | Bill Riggins | R:SS, L:SS |
| 99 | Nip Winters | SP2 |
| 98 | Louis Santop | R:C |
| 97 | Turkey Stearnes (VAR) | R:CF, L:CF |
| 89 | Count Leblanc (VAR) | SP4 |
| 89 | Pythias Russ (VAR) | L:C |
| 84 | Jimmie Lyons (VAR) | R:LF, L:LF |
| 83 | Branch Russell | BN1 |
| 79 | Henry Blackmon | BN5 |
| 79 | John Henry Russell (VAR) | R:2B, L:2B |
| 78 | Percy Miller | CL |
| 75 | Hubert Lockhart (VAR) | RP1 |
| 69 | Buddy Burbage | BN2 |
| 68 | Nelson Dean | RP2 |
| 67 | Art Pennington | BN6 |
| 66 | Eddie Dixon | RP3 |
| 66 | Luther Farrell | BN4 |
| 59 | Satchel Paige | RP4 |
| 58 | Esteban Montalvo | BN7 |
| 57 | Doc Dennis | BN8 |
| 56 | Ducky Davenport | BN10 |
| 56 | Specs Clark (VAR) | BN9 |

```
--- lineup vs RHP ---   (name, value, bats, year, runs/700 PA on this board)
R:C     Louis Santop                98  L  1924   +18.6 fld +12.1  park:L DEF 105/105 +4.2  #87775
R:1B    Ed Rile                    102  L  1927   +25.7 fld +19.2  park:L DEF  86/ 86 +2.7  #87165
R:2B    John Henry Russell (VAR)    79  R  1927    +7.8 fld  +1.3  park:R DEF 116/116 +1.3  #87438
R:3B    Pop Lloyd                  101  L  1924   +19.7 fld +13.2  park:L DEF 119/128 +10.4  #86896
R:SS    Bill Riggins                99  S  1926   +12.8 fld  +6.3  park:L DEF 122/134 +8.0  #87577
R:LF    Jimmie Lyons (VAR)          84  L  1920   +13.7 fld  +7.2  park:L DEF 138/138 +9.8  #87309
R:CF    Turkey Stearnes (VAR)       97  L  1923   +25.4 fld +18.9  park:L DEF 120/120 +1.6  #87683
R:RF    Charlie Smith              103  L  1929   +34.6 fld +28.1  park:L DEF 144/144 +11.5  #87439

--- lineup vs LHP ---
L:C     Pythias Russ (VAR)          89  R  1927   +12.1 fld  +8.1  park:R DEF  92/120 +1.7  #87083
L:1B    Ed Rile                    102  L  1927   +20.9 fld +16.9  park:L DEF  86/ 86 +2.7  #87165
L:2B    John Henry Russell (VAR)    79  R  1927   +11.0 fld  +6.9  park:R DEF 116/116 +1.3  #87438
L:3B    Pop Lloyd                  101  L  1924    +8.4 fld  +4.4  park:L DEF 119/128 +10.4  #86896
L:SS    Bill Riggins                99  S  1926    +8.2 fld  +4.2  park:R DEF 122/134 +8.0  #87577
L:LF    Jimmie Lyons (VAR)          84  L  1920    +7.8 fld  +3.7  park:L DEF 138/138 +9.8  #87309
L:CF    Turkey Stearnes (VAR)       97  L  1923   +23.8 fld +19.7  park:L DEF 120/120 +1.6  #87683
L:RF    Charlie Smith              103  L  1929   +26.4 fld +22.4  park:L DEF 144/144 +11.5  #87439

--- batting order vs RHP --- (4.22 runs/game; The Book's order 4.21)
  1. Pop Lloyd 3B
  2. Charlie Smith RF
  3. Turkey Stearnes (VAR) CF
  4. Ed Rile 1B
  5. Louis Santop C
  6. Bill Riggins SS
  7. Jimmie Lyons (VAR) LF
  8. John Henry Russell (VAR) 2B
  9. Pitcher

--- batting order vs LHP --- (4.11 runs/game; The Book's order 4.10)
  1. Pop Lloyd 3B
  2. Charlie Smith RF
  3. Turkey Stearnes (VAR) CF
  4. Ed Rile 1B
  5. Pythias Russ (VAR) C
  6. Bill Riggins SS
  7. John Henry Russell (VAR) 2B
  8. Jimmie Lyons (VAR) LF
  9. Pitcher

--- rotation ---
SP1     Ed Rile                    102  L  1927   +14.8 fld  +7.9      STM 110 two-way (pitching)  #87165
SP2     Nip Winters                 99  L  1924   +12.5 fld  +5.6   SP STM  97  #87776
SP3     Slim Jones                 100  L  1934   +13.9 fld  +7.0   SP STM  80  #87578
SP4     Count Leblanc (VAR)         89  R  1921    +8.9 fld  +2.0   SP STM  93  #86978

--- bullpen ---
CL      Percy Miller                78  R  1925    +3.4 fld  -3.5   RP STM  43  #87437
RP1     Hubert Lockhart (VAR)       75  L  1923    +4.9 fld  -2.0   SP STM  86  #87082
RP2     Nelson Dean                 68  R  1925    +4.8 fld  -2.1   SP STM  90  #87434
RP3     Eddie Dixon                 66  R  1938    -0.8 fld  -7.7   RP STM  65  #87157
RP4     Satchel Paige               59  R  1929    -0.1 fld  -7.0   SP STM  76  #84836

--- bench ---
BN1     Branch Russell              83  L  1927   +14.2 fld  +7.7  park:L  #87172
BN2     Buddy Burbage               69  L  1934    +7.4 fld  +0.8  park:L  #87675
BN3     Pythias Russ (VAR)          89  R  1927    +6.8 fld  +0.3  park:R  #87083
BN4     Luther Farrell              66  L  1928    +2.0 fld  -4.5  park:L two-way (hitting)  #86899
BN5     Henry Blackmon              79  R  1923    -0.7 fld  -7.2  park:R  #87574
BN6     Art Pennington              67  S  1945    -0.8 fld  -7.3  park:L  #87442
BN7     Esteban Montalvo            58  L  1923   -11.0 fld -17.5  park:L  #87081
BN8     Doc Dennis                  57  R  1946   -18.9 fld -25.4  park:R  #87679
BN9     Specs Clark (VAR)           56  L  1920   -20.9 fld -27.4  park:L  #87308
BN10    Ducky Davenport             56  L  1943   -25.0 fld -31.5  park:L  #87678

--- depth chart vs RHP --- (Utility 1 / Utility 2 off the bench; a defensive sub where his glove is 3+ runs a season better)
  C   Louis Santop               U1 Pythias Russ (VAR) 92        U2 -
  1B  Ed Rile                    U1 Henry Blackmon 103           U2 Art Pennington 70            def sub Henry Blackmon (+4.9)
  2B  John Henry Russell (VAR)   U1 Specs Clark (VAR) 132        U2 -                            def sub Specs Clark (VAR) (+7.4)
  3B  Pop Lloyd                  U1 Henry Blackmon 113           U2 Branch Russell 71
  SS  Bill Riggins               U1 Pythias Russ (VAR) 120       U2 Henry Blackmon 98
  LF  Jimmie Lyons (VAR)         U1 Ducky Davenport 143          U2 -
  CF  Turkey Stearnes (VAR)      U1 Ducky Davenport 133          U2 -
  RF  Charlie Smith              U1 Branch Russell 106           U2 Ducky Davenport 137
  pinch hitters: Branch Russell, Buddy Burbage, Pythias Russ (VAR), Luther Farrell · pinch runners: Pythias Russ (VAR) (SPE 101), Buddy Burbage (SPE 78), Specs Clark (VAR) (SPE 78)

--- depth chart vs LHP --- (Utility 1 / Utility 2 off the bench; a defensive sub where his glove is 3+ runs a season better)
  C   Pythias Russ (VAR)         U1 Louis Santop 105             U2 -
  1B  Ed Rile                    U1 Henry Blackmon 103           U2 Art Pennington 70            def sub Henry Blackmon (+4.9)
  2B  John Henry Russell (VAR)   U1 Specs Clark (VAR) 132        U2 -                            def sub Specs Clark (VAR) (+7.4)
  3B  Pop Lloyd                  U1 Henry Blackmon 113           U2 Branch Russell 71
  SS  Bill Riggins               U1 Henry Blackmon 98            U2 Specs Clark (VAR) 113
  LF  Jimmie Lyons (VAR)         U1 Ducky Davenport 143          U2 -
  CF  Turkey Stearnes (VAR)      U1 Ducky Davenport 133          U2 -
  RF  Charlie Smith              U1 Branch Russell 106           U2 Ducky Davenport 137
  pinch hitters: Branch Russell, Louis Santop, Luther Farrell, Art Pennington · pinch runners: Buddy Burbage (SPE 78), Specs Clark (VAR) (SPE 78), Branch Russell (SPE 73)

26 players · value 2077 · exact search · 7 variants
vs RHP lineup: 7 of 8 bat from the left side (the platoon edge); this park favours right-handed bats

--- roster check ---
  ✓ staff 4 SP / 5 RP / 18 bats (caps: 5 SP, 7 RP, 12 arms) · field's best quarter (91 teams): 3.8 SP / 4.5 RP / 15.1 bats
  ✓ starters' stamina Ed Rile 110, Nip Winters 97, Slim Jones 80, Count Leblanc 93 (era floor 70)
  ✓ stamina guys in the pen (45+): Hubert Lockhart 86, Nelson Dean 90, Eddie Dixon 65, Satchel Paige 76
  ✓ C  backup: vs RHP Pythias Russ 92 · vs LHP Louis Santop 105
  ✓ 1B backup: Henry Blackmon 103, Art Pennington 70
  ✓ 2B backup: Branch Russell 74, Specs Clark 132
  ✓ 3B backup: Branch Russell 71, Henry Blackmon 113
  ✓ SS backup: vs RHP Pythias Russ 120, Branch Russell 60, Henry Blackmon 98, Specs Clark 113 · vs LHP Branch Russell 60, Henry Blackmon 98, Specs Clark 113
  ✓ LF backup: Ducky Davenport 143
  ✓ CF backup: Ducky Davenport 133
  ✓ RF backup: Branch Russell 106, Esteban Montalvo 64, Ducky Davenport 137
```

## Saturday Iron Warriors

| Val | Card | Spots |
|---|---|---|
| 59 | Big Jeff Pfeffer | SP3 |
| 59 | Chris Taylor (VAR) | L:2B |
| 59 | Cole Carrigg | R:DH |
| 59 | John Bale (VAR) | CL |
| 59 | Jose Quintana | SP2 |
| 58 | Hersh Freeman (VAR) | RP1 |
| 58 | Justin Verlander | SP5 |
| 58 | Milt Thompson (VAR) | R:LF |
| 58 | Pat Perry (VAR) | RP3 |
| 58 | Walt Weiss (VAR) | R:SS, L:SS |
| 57 | Mike Marshall | RP5 |
| 57 | Mike Mussina | RP6 |
| 55 | Jake Bird | RP2 |
| 55 | James McDonald (VAR) | SP1 |
| 55 | Roger Bresnahan | R:C |
| 55 | Travis Jackson | L:3B |
| 54 | Jim Tabor (VAR) | R:3B, L:DH |
| 54 | Ty Wigginton (VAR) | R:1B |
| 53 | Cal Raleigh | L:C |
| 51 | Jake Diekman (VAR) | RP4 |
| 51 | Ray Knight | L:1B |
| 50 | Nap Lajoie (VAR) | R:2B |
| 49 | Felix Pie (VAR) | R:RF, L:RF |
| 48 | Dallas Keuchel | SP4 |
| 45 | Chandler Simpson | R:CF, L:CF |
| 43 | Sammy Sosa (VAR) | L:LF |

```
--- lineup vs RHP ---   (name, value, bats, year, runs/700 PA on this board)
R:C     Roger Bresnahan             55  R  1902    +2.5 fld +16.0  park:R DEF  60/ 84 -14.0  #87426
R:1B    Ty Wigginton (VAR)          54  R  2010    +3.6 fld +17.1  park:R DEF  75/ 75 -0.3  #86086
R:2B    Nap Lajoie (VAR)            50  R  1905    -2.3 fld +11.2  park:R DEF 122/122 +2.8  #86581
R:3B    Jim Tabor (VAR)             54  R  1939    +3.4 fld +16.9  park:R DEF  74/ 74 -4.4  #85905
R:SS    Walt Weiss (VAR)            58  S  1990    -8.1 fld  +5.5  park:L DEF 135/135 +10.4  #87770
R:LF    Milt Thompson (VAR)         58  L  1989    -2.5 fld +11.0  park:L DEF 129/129 +5.4  #86927
R:CF    Chandler Simpson            45  L  2026    +7.0 fld +20.5  park:L DEF 123/133 +1.6  #87690
R:RF    Felix Pie (VAR)             49  L  2010    +5.9 fld +19.4  park:L DEF  93/ 93 -0.9  #87554
R:DH    Cole Carrigg                59  S  2026   +22.6 fld +36.2  park:L  #87594

--- lineup vs LHP ---
L:C     Cal Raleigh                 53  S  2022   -23.7 fld  -4.7  park:R DEF  74/ 74 +6.7  #87281
L:1B    Ray Knight                  51  R  1986   +22.8 fld +41.8  park:R DEF  84/ 84 +1.5  #87452
L:2B    Chris Taylor (VAR)          59  R  2018    -8.4 fld +10.6  park:R DEF 120/120 +2.2  #87243
L:3B    Travis Jackson              55  R  1934    +6.7 fld +25.6  park:R DEF 100/100 +2.3  #87657
L:SS    Walt Weiss (VAR)            58  S  1990   -23.2 fld  -4.2  park:R DEF 135/135 +10.4  #87770
L:LF    Sammy Sosa (VAR)            43  R  1990    +9.1 fld +28.1  park:R DEF 105/109 +1.5  #85691
L:CF    Chandler Simpson            45  L  2026   -12.1 fld  +6.8  park:L DEF 123/133 +1.6  #87690
L:RF    Felix Pie (VAR)             49  L  2010    -2.7 fld +16.3  park:L DEF  93/ 93 -0.9  #87554
L:DH    Jim Tabor (VAR)             54  R  1939    -7.4 fld +11.6  park:R  #85905

--- batting order vs RHP --- (5.21 runs/game; The Book's order 5.21)
  1. Chandler Simpson CF
  2. Cole Carrigg DH
  3. Ty Wigginton (VAR) 1B
  4. Jim Tabor (VAR) 3B
  5. Felix Pie (VAR) RF
  6. Roger Bresnahan C
  7. Milt Thompson (VAR) LF
  8. Nap Lajoie (VAR) 2B
  9. Walt Weiss (VAR) SS

--- batting order vs LHP --- (4.98 runs/game; The Book's order 4.97)
  1. Chris Taylor (VAR) 2B
  2. Felix Pie (VAR) RF
  3. Ray Knight 1B
  4. Travis Jackson 3B
  5. Chandler Simpson CF
  6. Jim Tabor (VAR) DH
  7. Sammy Sosa (VAR) LF
  8. Cal Raleigh C
  9. Walt Weiss (VAR) SS

--- rotation ---
SP1     James McDonald (VAR)        55  L  2010    +3.7 fld +13.6   SP STM  59  #86384
SP2     Jose Quintana               59  R  2016    +3.3 fld +13.2   SP STM  88  #87548
SP3     Big Jeff Pfeffer            59  R  1906    +2.4 fld +12.3   SP STM  98  #87340
SP4     Dallas Keuchel              48  L  2018    -2.3 fld  +7.6   SP STM  92  #87450
SP5     Justin Verlander            58  R  2006    -2.6 fld  +7.3   SP STM  83  #87014

--- bullpen ---
CL      John Bale (VAR)             59  L  2007    +6.1 fld +16.0   RP STM  33  #87234
RP1     Hersh Freeman (VAR)         58  R  1956    +3.2 fld +13.1   CL STM  25  #87816
RP2     Jake Bird                   55  R  2023    -0.8 fld  +9.1   RP STM  24  #87752
RP3     Pat Perry (VAR)             58  L  1989    -0.3 fld  +9.6   RP STM  35  #86916
RP4     Jake Diekman (VAR)          51  L  2018    -2.9 fld  +7.0   RP STM  16  #87501
RP5     Mike Marshall               57  R  1973    +1.6 fld +11.5   CL STM  74  #84720
RP6     Mike Mussina                57  L  2007    -2.9 fld  +7.0   SP STM  67  #87612

--- bench ---
BN1     Chris Taylor (VAR)          59  R  2018    -9.7 fld  +3.8  park:R  #87243
BN2     Ray Knight                  51  R  1986   -15.9 fld  -2.4  park:R  #87452
BN3     Travis Jackson              55  R  1934   -20.8 fld  -7.3  park:R  #87657
BN4     Cal Raleigh                 53  S  2022   -23.0 fld  -9.5  park:L  #87281
BN5     Sammy Sosa (VAR)            43  R  1990   -28.1 fld -14.6  park:R  #85691

--- depth chart vs RHP --- (Utility 1 / Utility 2 off the bench; a defensive sub where his glove is 3+ runs a season better)
  C   Roger Bresnahan            U1 Cal Raleigh 74               U2 -                            def sub Cal Raleigh (+20.7)
  1B  Ty Wigginton (VAR)         U1 Ray Knight 84                U2 -
  2B  Nap Lajoie (VAR)           U1 Chris Taylor (VAR) 120       U2 -
  3B  Jim Tabor (VAR)            U1 Chris Taylor (VAR) 104       U2 Travis Jackson 100           def sub Chris Taylor (VAR) (+7.8)
  SS  Walt Weiss (VAR)           U1 Chris Taylor (VAR) 103       U2 Travis Jackson 99
  LF  Milt Thompson (VAR)        U1 Chris Taylor (VAR) 119       U2 Sammy Sosa (VAR) 105
  CF  Chandler Simpson           U1 Chris Taylor (VAR) 101       U2 -
  RF  Felix Pie (VAR)            U1 Sammy Sosa (VAR) 109         U2 -
  pinch hitters: Chris Taylor (VAR), Ray Knight, Travis Jackson, Cal Raleigh · pinch runners: Sammy Sosa (VAR) (SPE 102), Chris Taylor (VAR) (SPE 87), Travis Jackson (SPE 44)

--- depth chart vs LHP --- (Utility 1 / Utility 2 off the bench; a defensive sub where his glove is 3+ runs a season better)
  C   Cal Raleigh                U1 Roger Bresnahan 60           U2 -
  1B  Ray Knight                 U1 Nap Lajoie (VAR) 103         U2 Ty Wigginton (VAR) 75        def sub Nap Lajoie (VAR) (+3.8)
  2B  Chris Taylor (VAR)         U1 Nap Lajoie (VAR) 122         U2 -
  3B  Travis Jackson             U1 Jim Tabor (VAR) 74           U2 -
  SS  Walt Weiss (VAR)           U1 NONE                         U2 -
  LF  Sammy Sosa (VAR)           U1 Ty Wigginton (VAR) 65        U2 Milt Thompson (VAR) 129      def sub Milt Thompson (VAR) (+3.8)
  CF  Chandler Simpson           U1 Milt Thompson (VAR) 122      U2 -
  RF  Felix Pie (VAR)            U1 Roger Bresnahan 84           U2 Milt Thompson (VAR) 119      def sub Milt Thompson (VAR) (+4.6)
  pinch hitters: Cole Carrigg, Nap Lajoie (VAR), Ty Wigginton (VAR), Roger Bresnahan · pinch runners: Milt Thompson (VAR) (SPE 107), Cole Carrigg (SPE 96), Nap Lajoie (VAR) (SPE 81)

26 players · value 1417 · exact search · 13 variants
vs RHP lineup: 5 of 9 bat from the left side (the platoon edge); this park favours right-handed bats

--- roster check ---
  ✓ staff 5 SP / 7 RP / 14 bats (caps: 5 SP, 7 RP, 12 arms) · field's best quarter (184 teams): 4.9 SP / 7.3 RP / 13.8 bats
  ✓ starters' stamina James McDonald 59, Jose Quintana 88, Big Jeff Pfeffer 98, Dallas Keuchel 92, Justin Verlander 83 (era floor 50)
  ✓ stamina guys in the pen (45+): Mike Marshall 74, Mike Mussina 67
  ✓ C  backup: vs RHP Cal Raleigh 74 · vs LHP Roger Bresnahan 60
  ✓ 1B backup: vs RHP Ray Knight 84 · vs LHP Ty Wigginton 75, Nap Lajoie 103, Roger Bresnahan 61
  ✓ 2B backup: vs RHP Chris Taylor 120 · vs LHP Nap Lajoie 122
  ✓ 3B backup: vs RHP Chris Taylor 104, Travis Jackson 100 · vs LHP Jim Tabor 74
  ✓ SS backup: vs RHP Chris Taylor 103, Travis Jackson 99 · vs LHP Travis Jackson 99 (from 3B, the DH takes 3B)
  ✓ LF backup: vs RHP Sammy Sosa 105, Chris Taylor 119 · vs LHP Ty Wigginton 65, Milt Thompson 129
  ✓ CF backup: vs RHP Chris Taylor 101 · vs LHP Milt Thompson 122
  ✓ RF backup: vs RHP Sammy Sosa 109 · vs LHP Milt Thompson 119, Roger Bresnahan 84
```
