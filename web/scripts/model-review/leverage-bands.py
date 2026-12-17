"""BF-weighted pLi for starters, pen and closer by era band, over every archived export.
Starters: GS >= 1 and GS >= half of G. Closer: the reliever with the most GF (also shown: the
top-VAL reliever, the objective's CL slot). Teams with 3+ relievers who pitched.
  python3 -I scripts/model-review/leverage-bands.py "../Archive/Completed" MV2_DIR/teams.json
(teams.json, from scripts/model-v2/teams.mts, gives each export's environment year.)
Docs/Pen Weight vs Leverage 2026-12-17.md."""
import csv, json, os, sys, collections
AR, TJ = sys.argv[1], sys.argv[2]
year = {}
for t in json.load(open(TJ)):
    if t["kind"] == "tour": year[t["unit"]] = t["year"]
def band(y): return "<=1945" if y < 1946 else "1946-76" if y < 1977 else "1977-93" if y < 1994 else "1994-09" if y < 2010 else "2010+"
def f(x):
    try: return float(x)
    except: return None
A = collections.defaultdict(lambda: collections.defaultdict(float))
nexp = collections.Counter()
for fn in sorted(os.listdir(AR)):
    if not fn.endswith(".csv"): continue
    u = fn[:-4]
    if u not in year: continue
    b = band(year[u])
    with open(os.path.join(AR, fn), newline="", encoding="utf-8", errors="replace") as fh:
        rd = csv.reader(fh); hdr = next(rd)
        ix = {}
        for i, h in enumerate(hdr):
            ix.setdefault(h, i)
        need = ["POS", "ORG", "BF", "pLi", "G_1", "GS_1", "GF", "VAL"]
        if any(k not in ix for k in need): continue
        teams = collections.defaultdict(list)
        for r in rd:
            if len(r) <= max(ix[k] for k in need): continue
            org = r[ix["ORG"]].strip(); pos = r[ix["POS"]].strip()
            if not org or org == "-" or pos not in ("SP", "RP", "CL"): continue
            bf, pli = f(r[ix["BF"]]), f(r[ix["pLi"]])
            if not bf or bf <= 0 or pli is None: continue
            teams[org].append(dict(bf=bf, pli=pli, g=f(r[ix["G_1"]]) or 0, gs=f(r[ix["GS_1"]]) or 0, gf=f(r[ix["GF"]]) or 0, val=f(r[ix["VAL"]]) or 0))
    used = False
    for arms in teams.values():
        sp = [a for a in arms if a["gs"] >= 1 and a["gs"] >= 0.5 * a["g"]]; rp = [a for a in arms if a not in sp]
        if not sp or len(rp) < 3: continue
        used = True
        S = A[b]; S["teams"] += 1
        for a in sp: S["spBF"] += a["bf"]; S["spP"] += a["bf"] * a["pli"]
        for a in rp: S["rpBF"] += a["bf"]; S["rpP"] += a["bf"] * a["pli"]
        cl = max(rp, key=lambda a: (a["gf"], a["bf"])); S["clBF"] += cl["bf"]; S["clP"] += cl["bf"] * cl["pli"]
        cv = max(rp, key=lambda a: (a["val"], a["bf"])); S["cvBF"] += cv["bf"]; S["cvP"] += cv["bf"] * cv["pli"]
        rest = [a for a in rp if a is not cl]
        for a in rest: S["restBF"] += a["bf"]; S["restP"] += a["bf"] * a["pli"]
    if used: nexp[b] += 1
print("band      exports  teams | SP pLi | pen pLi | CL(most GF) | CL(top VAL) | pen ex-CL | pen/SP | CL/SP | pen BF share")
for b in ("<=1945", "1946-76", "1977-93", "1994-09", "2010+", "ALL"):
    if b == "ALL":
        S = collections.defaultdict(float)
        for x in A.values():
            for k, v in x.items(): S[k] += v
        ne = sum(nexp.values())
    else:
        S = A[b]; ne = nexp[b]
    if not S["teams"]: continue
    sp, rp, cl, cv, rest = S["spP"]/S["spBF"], S["rpP"]/S["rpBF"], S["clP"]/S["clBF"], S["cvP"]/S["cvBF"], S["restP"]/S["restBF"]
    print(f"{b:9} {ne:7d} {int(S['teams']):6d} | {sp:.3f}  | {rp:.3f}   | {cl:.3f}       | {cv:.3f}       | {rest:.3f}     | {rp/sp:.3f}  | {cl/sp:.3f} | {S['rpBF']/(S['spBF']+S['rpBF']):.3f}")
