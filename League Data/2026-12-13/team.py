import csv, sys
D="League Data/2026-12-13/"
TEAM="Kansas City Torrent - JW"
def load(s):
    with open(D+f"HD451_{s}.csv",newline="",encoding="utf-8",errors="replace") as f:
        r=csv.reader(f); h=next(r); ix={}
        for i,k in enumerate(h): ix.setdefault(k,i)
        return ix,[x for x in r]
def f(x):
    try: return float(x)
    except: return 0.0
out={}
for s in ("all","vL","vR"):
    ix,rows=load(s)
    # league wOBA-ish baseline over all batters
    for x in rows:
        if x[ix["ORG"]]!=TEAM: continue
        k=(x[ix["Name"]],x[ix["CID"]])
        pa=f(x[ix["PA"]]); ab=f(x[ix["AB"]]); h=f(x[ix["H"]]); bb=f(x[ix["BB"]]); hp=f(x[ix["HP"]]); sf=f(x[ix["SF"]])
        d=f(x[ix["2B_1"]]); t=f(x[ix["3B_1"]]); hr=f(x[ix["HR"]])
        obp=(h+bb+hp)/(ab+bb+hp+sf) if ab+bb+hp+sf else 0
        slg=(h+d+2*t+3*hr)/ab if ab else 0
        ip=x[ix["IP"]]; bf=f(x[ix["BF"]])
        out.setdefault(k,{"pos":x[ix["POS"]],"val":x[ix["VAL"]],"B":x[ix["B"]],"T":x[ix["T"]]})[s]=dict(pa=pa,avg=h/ab if ab else 0,obp=obp,slg=slg,wraa=f(x[ix["wRAA"]]),war=f(x[ix["WAR"]]),ip=ip,bf=bf,er=f(x[ix["ER"]]),k=f(x[ix["K_1"]]),bbp=f(x[ix["BB_1"]]),hra=f(x[ix["HR_1"]]),siera=x[ix["SIERA"]],pwar=f(x[ix["WAR_1"]]))
print("BATTERS  (wRAA per 600 PA by split)")
for (n,c),v in sorted(out.items(),key=lambda kv:-kv[1]["all"]["pa"]):
    a=v["all"]
    if a["pa"]<20: continue
    def sp(s):
        z=v.get(s); 
        if not z or z["pa"]==0: return "      -"
        return f'{int(z["pa"]):>4} {z["obp"]:.3f}/{z["slg"]:.3f} {600*z["wraa"]/z["pa"]:+6.1f}'
    print(f'{n:<20} {v["val"]:>3} {v["B"]} {v["pos"]:<3} all {sp("all")} | vL {sp("vL")} | vR {sp("vR")} WAR {a["war"]:.1f}')
print("\nPITCHERS")
for (n,c),v in sorted(out.items(),key=lambda kv:-kv[1]["all"]["bf"]):
    a=v["all"]
    if a["bf"]<30: continue
    def sp(s):
        z=v.get(s)
        if not z or z["bf"]==0: return "-"
        return f'{int(z["bf"]):>4}BF K{100*z["k"]/z["bf"]:4.1f} BB{100*z["bbp"]/z["bf"]:4.1f} HR{100*z["hra"]/z["bf"]:3.1f}'
    era=9*a["er"]/max(1e-9,float(a["ip"]) if a["ip"] not in("","-") else 1)
    print(f'{n:<20} {v["val"]:>3} {v["T"]} {v["pos"]:<3} IP {a["ip"]:>6} ERA {era:4.2f} SIERA {a["siera"]:>5} WAR {a["pwar"]:.1f} | vL {sp("vL")} | vR {sp("vR")}')
