"""Does a card's record in an event predict what it does there next, and at what weight? (run-lines.mts → this)
Arms are scored on runs allowed against that run's field; bats on wOBA runs. Predictors: the ratings price alone, then with
the FIP record (what the app used to 12-31), the FIP record with pBABIP put back, and the runs-allowed record."""
import json, sys, numpy as np
D = json.load(open(sys.argv[1])); HL = float(sys.argv[2]) if len(sys.argv) > 2 else 0
WS = 1.25
def woba(c, pa): return (.69*(c.get("BB",0)-c.get("IBB",0))+.72*c.get("HP",0)+.88*c.get("b1",0)+1.25*c.get("b2",0)+1.58*c.get("b3",0)+2.03*c.get("HR",0))/max(pa,1)
P = {1: [], 0: []}
for s in D:
    hist = {}
    for r in s["runs"]:
        for p in (1, 0):
            L = [l for l in r["L"] if l["p"] == p and str(l["id"]) in s["price"] and s["price"][str(l["id"])][0] is not None]
            n = np.array([l["c"].get("BF", 0) if p else l["pa"] for l in L], float)
            if len(L) < 12: continue
            t = lambda k: np.array([l["c"].get(k, 0) for l in L], float)
            pr = np.array([(.45*0+1)*s["price"][str(l["id"])][0] if p else .7*s["price"][str(l["id"])][0]+.3*s["price"][str(l["id"])][1] for l in L], float)
            pb = np.array([((s["price"][str(l["id"])][2] or 100)*.42+(s["price"][str(l["id"])][3] or 100)*.58)/10 for l in L], float) if p else np.zeros(len(L))
            c = lambda x: x-(n*x).sum()/n.sum()
            nz = np.maximum(n, 1)
            if p: ra = c(-700*t("Ra")/nz); fip = c(-700/9*(13*t("HRa")+3*(t("BBa")+t("HPa"))-2*t("Ka"))/nz)
            else: ra = c(700*np.array([woba(l["c"], l["pa"]) for l in L])/WS); fip = ra
            m, b = c(pr), c(pb)
            for i, l in enumerate(L):
                h = hist.setdefault((p, l["id"]), [])
                if h and n[i] >= 20: 
                    a = np.array(h); d = .5**((r["run"]-a[:, 0])/HL) if HL else np.ones(len(a)); w = a[:, 1]*d
                    P[p].append((s["s"], l["id"], n[i], m[i], b[i], ra[i], w.sum(), *[(w*a[:, j]).sum()/w.sum() for j in (2, 3, 4)], fip[i]))
                if n[i] > 0: h.append((r["run"], n[i], fip[i]-m[i], ra[i]-m[i], b[i]))
def rep(p, name):
    X = P[p]; w = np.array([x[2] for x in X]); m, b, y, hn, hf, hr, hb, fy = [np.array([x[j] for x in X], float) for j in (3, 4, 5, 6, 7, 8, 9, 10)]
    g = np.unique([x[0] for x in X], return_inverse=True)[1]
    r = lambda q, t=y: (w*q*t).sum()/np.sqrt((w*q*q).sum()*(w*t*t).sum()); se = lambda q, t=y: (w*(t-q)**2).sum()/w.sum()
    print(f"\n{name}: {len(X)} card-runs with earlier play, {w.sum():.0f} faced; ratings alone r {r(m):.4f}, mse {se(m):.1f}")
    kb = (w*(fy-m)*b).sum()/(w*b*b).sum(); 
    if p: print(f"  FIP gap per +10 pBABIP {kb:+.2f}; runs-allowed gap {(w*(y-m)*b).sum()/(w*b*b).sum():+.2f}")
    kinds = [("FIP record", hf), ("FIP record + pBABIP", hf-kb*hb), ("runs-allowed record", hr), ("half and half", .5*(hf-kb*hb)+.5*hr)] if p else [("record", hr)]
    for nm, h in kinds:
        print(f"  {nm:22}", " ".join(f"K{K}: {r(m+hn/(hn+K)*h):.4f}/{se(m+hn/(hn+K)*h):.0f}" for K in (900, 1300, 2500, 5000, 10000, 20000, 50000)))
        if p: print(f"  {'  judged on next FIP':22}", " ".join(f"K{K}: {r(m+hn/(hn+K)*h, fy):.4f}/{se(m+hn/(hn+K)*h, fy):.0f}" for K in (900, 1300, 2500, 5000, 10000, 20000, 50000)))
rep(1, "ARMS"); rep(0, "BATS")
