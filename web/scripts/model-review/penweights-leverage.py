"""Starter / pen team weights, 2026-12-17: leverage-consistent pairs against the 10-25 band weights.

Input: teams.json from scripts/model-v2/teams.mts (MV2_TOURDIR=Archive/Completed MV2_NO_LEAGUE=1).
Same scoring as scripts/model-review/teamweights-oldprices.py: score = bats + D gloves + F framing
+ S starters + R pen (model runs per game, centred within each export), held-out r with win%
(G-weighted), 20 random export halvings = 40 half-samples.
  A. fixed candidates against the band's current weights, same halves
  B. a grid that reaches down to pen 1.2, chosen on one half and scored on the other
  C. profile: r over the whole band as the pen weight moves (D, F, S at the band's)
  D. OLS of win% on the five terms, export-cluster bootstrap: R/S, S/bat, R/bat
  E. runs allowed per game on the starters' and pen's model runs (does a pen run arrive at par?)
Switches: FIXSHARE=1 puts every team's starters / pen at the export's mean starter BF share (the
objective's fixed shares) instead of the batters each actually faced; CENTREQ=1 keeps the actual
shares but centres each team's per-batter quality within the export first (both remove the leak in
raw pitSP / pitRP: pens run below par per batter and a bigger pen share goes with losing, which
inflates the pen weight); BYSERIES=1 halves by series (slug) instead of by export. Docs/Pen Weight vs Leverage 2026-12-17.md.
  python3 -I scripts/model-review/penweights-leverage.py MV2_DIR
"""
import json, sys, os, itertools, numpy as np
D_ = sys.argv[1]
POS = ["C","1B","2B","3B","SS","LF","CF","RF"]
SLOPE = {"C":.0362,"1B":.1407,"2B":.1744,"3B":.1501,"SS":.1562,"LF":.0895,"CF":.0643,"RF":.0973}
CAL = {"C":1.61,"1B":1.0,"2B":1.29,"3B":1.2,"SS":1.64,"LF":1.24,"CF":1.69,"RF":1.25}
PRICE = {p: SLOPE[p] * 0.887 * CAL[p] for p in POS}
T = [t for t in json.load(open(f"{D_}/teams.json")) if t["kind"] == "tour" and t["W"] + t["L"] > 0]
def band(y): return "<=1945" if y < 1946 else "1946-76" if y < 1977 else "1977-93" if y < 1994 else "1994-09" if y < 2010 else "2010+"
units = sorted({t["unit"] for t in T}); ui = {u: i for i, u in enumerate(units)}
g = np.array([ui[t["unit"]] for t in T]); w = np.array([t["W"] + t["L"] for t in T], float)
y = np.array([t["W"] / (t["W"] + t["L"]) for t in T]); bands = np.array([band(t["year"]) for t in T])
ra = np.array([t["RA"] / t["G"] if t["G"] else 0 for t in T])
dp = lambda t, p: (t.get("dpos") or {}).get(p, {}).get("lin", 0.0)
cols = {"off": [t["off"] for t in T], "glove": [sum(PRICE[p] * dp(t, p) for p in POS) for t in T], "frm": [t.get("frm", 0.0) for t in T], "sp": [t["pitSP"] for t in T], "rp": [t["pitRP"] for t in T]}
if os.environ.get("FIXSHARE") or os.environ.get("CENTREQ"):
    # Each team's starters / pen at its own per-batter quality, but at the export's mean starter BF share
    # (the roster objective's fixed shares), so a shelled rotation no longer moves batters into the pen term.
    sh = np.array([t["tr"].get("starter BF share", np.nan) for t in T], float)
    ok = np.isfinite(sh) & (sh > 0.3) & (sh < 0.97)
    keep = ok
    T = [t for t, k in zip(T, keep) if k]; sh = sh[keep]
    units = sorted({t["unit"] for t in T}); ui = {u: i for i, u in enumerate(units)}
    g = np.array([ui[t["unit"]] for t in T]); w = np.array([t["W"] + t["L"] for t in T], float)
    y = np.array([t["W"] / (t["W"] + t["L"]) for t in T]); bands = np.array([band(t["year"]) for t in T])
    ra = np.array([t["RA"] / t["G"] for t in T])
    mean_sh = np.zeros(len(T))
    for u in np.unique(g):
        m_ = g == u; mean_sh[m_] = np.average(sh[m_], weights=w[m_])
    cols = {"off": [t["off"] for t in T], "glove": [sum(PRICE[p] * dp(t, p) for p in POS) for t in T], "frm": [t.get("frm", 0.0) for t in T],
            "sp": [t["pitSP"] / s_ * ms for t, s_, ms in zip(T, sh, mean_sh)], "rp": [t["pitRP"] / (1 - s_) * (1 - ms) for t, s_, ms in zip(T, sh, mean_sh)]}
    if os.environ.get("CENTREQ"):
        # Actual shares, but each team's per-batter starter / pen quality centred within the export
        # before it is multiplied by the share: pens run below par per batter, so on raw pitRP a
        # shelled rotation (more pen batters) reads as a worse pen whatever the pen's quality.
        qs = np.array([t["pitSP"] / s_ for t, s_ in zip(T, sh)]); qr = np.array([t["pitRP"] / (1 - s_) for t, s_ in zip(T, sh)])
        qs_m = np.zeros(len(T)); qr_m = np.zeros(len(T))
        for u in np.unique(g):
            m_ = g == u; qs_m[m_] = np.average(qs[m_], weights=w[m_]); qr_m[m_] = np.average(qr[m_], weights=w[m_])
        cols["sp"] = list((qs - qs_m) * sh); cols["rp"] = list((qr - qr_m) * (1 - sh))
        print(f"CENTRED QUALITY: actual shares, per-batter quality centred within export; {len(T)} teams kept")
    else:
        print(f"FIXED SHARES: starter BF share fixed at each export's mean; {len(T)} teams kept")
def centre(v):
    v = np.array(v, float).copy()
    for u in np.unique(g):
        m = g == u; v[m] -= np.average(v[m], weights=w[m])
    return v
X = {k: centre(v) for k, v in cols.items()}; yc = centre(y); rac = centre(ra)
def r(score, m):
    s, a, ww = score[m], yc[m], w[m]; sm, am = np.average(s, weights=ww), np.average(a, weights=ww)
    return np.sum(ww * (s - sm) * (a - am)) / np.sqrt(np.sum(ww * (s - sm) ** 2) * np.sum(ww * (a - am) ** 2))
def score(D, F, S, R): return X["off"] + D * X["glove"] + F * X["frm"] + S * X["sp"] + R * X["rp"]
CUR = {"1977-93": (1.25, 0.5, 1.0, 3.0), "1994-09": (1.25, 0.5, 1.0, 2.5), "<=1945": (2, 1, 1.5, 2), "1946-76": (2, 1, 1.5, 2), "2010+": (2, 1, 1.5, 2)}
import re as _re
slug_of = np.array([_re.sub(r"_\d+$", "", units[i]) for i in g])
def halves(mask, n=20):
    by_series = bool(os.environ.get("BYSERIES"))
    lab = slug_of if by_series else g
    U = np.unique(lab[mask]); out = []
    for seed in range(n):
        rng = np.random.default_rng(seed); half = set(rng.choice(U, len(U) // 2, replace=False)); h = np.array([x in half for x in lab])
        out.append((h & mask, ~h & mask)); out.append((~h & mask, h & mask))
    return out

print(f"{len(T)} team-events, {len(units)} exports")
for b in ("1977-93", "1994-09", "1946-76", "2010+"):
    m = bands == b
    if m.sum() < 500: continue
    cur = CUR[b]; D0, F0, S0, R0 = cur
    H = halves(m)
    print(f"\n===== {b}: {m.sum()} teams in {len(np.unique(g[m]))} exports; current D/F/S/R = {cur}")
    # spread of the two pitching terms
    sd = lambda v: np.sqrt(np.average(v[m] ** 2, weights=w[m]))
    print(f"  SD per game (centred): bats {sd(X['off']):.3f}  gloves {sd(X['glove']):.3f}  framing {sd(X['frm']):.3f}  starters {sd(X['sp']):.3f}  pen {sd(X['rp']):.3f};  corr(sp, rp) {np.corrcoef(X['sp'][m], X['rp'][m])[0,1]:.2f}")
    # A. fixed candidates
    base = np.array([r(score(*cur), te) for _, te in H])
    cands = [(D0, F0, 1.0, 1.25), (D0, F0, 1.0, 1.5), (D0, F0, 1.0, 2.0), (D0, F0, 1.0, 2.5), (D0, F0, 1.0, 3.0), (D0, F0, 1.25, 1.5), (D0, F0, 1.25, 2.0), (D0, F0, 1.5, 1.8), (D0, F0, 1.5, 2.0), (2, 1, 1.5, 2)]
    print(f"  A. held-out r, 40 half-samples; current {base.mean():.4f}")
    for c in cands:
        if c == cur: continue
        x = np.array([r(score(*c), te) for _, te in H])
        print(f"     D {c[0]:<4} F {c[1]:<4} S {c[2]:<4} R {c[3]:<4} (R/S {c[3]/c[2]:.2f}): {x.mean():.4f}  {x.mean() - base.mean():+.4f}  better in {np.sum(x > base)}/40")
    # B. grid incl. leverage-consistent pens
    GRID = list(itertools.product([1.0, 1.25, 1.5, 2.0], [0.5, 1.0], [1.0, 1.25, 1.5, 1.75, 2.0], [1.2, 1.5, 1.75, 2.0, 2.5, 3.0, 3.5, 4.0]))
    S_ = {k: score(*k) for k in GRID}
    picks, held = [], []
    for tr, te in H:
        best = max(GRID, key=lambda k: r(S_[k], tr)); picks.append(best); held.append(r(S_[best], te))
    held = np.array(held); pk = np.array(picks)
    full = max(GRID, key=lambda k: r(S_[k], m))
    print(f"  B. grid chosen on one half: held out {held.mean():.4f} ({held.mean() - base.mean():+.4f}, better {np.sum(held > base)}/40); full-band best {full} r {r(S_[full], m):.4f}")
    print(f"     fold picks: S median {np.median(pk[:,2])} (range {pk[:,2].min()}–{pk[:,2].max()}), R median {np.median(pk[:,3])} (range {pk[:,3].min()}–{pk[:,3].max()}), R/S median {np.median(pk[:,3]/pk[:,2]):.2f}; R counts {dict(zip(*np.unique(pk[:,3], return_counts=True)))}")
    # C. profile over the pen weight
    prof = [(R, r(score(D0, F0, S0, R), m)) for R in (1.0, 1.25, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0)]
    print("  C. whole-band r by pen weight (D, F, S at current): " + "  ".join(f"R {R}: {v:.4f}" for R, v in prof))
    prof = [(S, r(score(D0, F0, S, R0), m)) for S in (0.75, 1.0, 1.25, 1.5, 2.0)]
    print("     by starter weight (pen at current):               " + "  ".join(f"S {S}: {v:.4f}" for S, v in prof))
    # D. OLS on win% with export-cluster bootstrap
    keys = ["off", "glove", "frm", "sp", "rp"]
    def ols(mask, target):
        A = np.column_stack([X[k][mask] for k in keys]); sw = np.sqrt(w[mask])
        beta, *_ = np.linalg.lstsq(A * sw[:, None], target[mask] * sw, rcond=None); return beta
    U = np.unique(g[m]); rng = np.random.default_rng(1); bs = []
    idx = {u: np.where(g == u)[0] for u in U}
    def boot_mask():
        pick = rng.choice(U, len(U), replace=True); cnt = np.bincount(np.searchsorted(U, pick), minlength=len(U))
        return cnt
    bw = []
    for _ in range(400):
        cnt = boot_mask(); rows = np.concatenate([np.repeat(idx[u], c) for u, c in zip(U, cnt) if c])
        A = np.column_stack([X[k][rows] for k in keys]); sw = np.sqrt(w[rows])
        bwin, *_ = np.linalg.lstsq(A * sw[:, None], yc[rows] * sw, rcond=None)
        A2 = np.column_stack([X[k][rows] for k in ("glove", "frm", "sp", "rp")])
        bra, *_ = np.linalg.lstsq(A2 * sw[:, None], rac[rows] * sw, rcond=None)
        bw.append((bwin, bra))
    bwin = np.array([x[0] for x in bw]); bra = np.array([x[1] for x in bw])
    b0 = ols(m, yc)
    q = lambda v: f"{np.median(v):.2f} [{np.percentile(v, 5):.2f}, {np.percentile(v, 95):.2f}]"
    print(f"  D. OLS on win% (per bat run = 1), point / bootstrap median [90%]: gloves {b0[1]/b0[0]:.2f} {q(bwin[:,1]/bwin[:,0])}, framing {b0[2]/b0[0]:.2f}, starters {b0[3]/b0[0]:.2f} {q(bwin[:,3]/bwin[:,0])}, pen {b0[4]/b0[0]:.2f} {q(bwin[:,4]/bwin[:,0])};  pen/starters {b0[4]/b0[3]:.2f} {q(bwin[:,4]/bwin[:,3])}")
    A2 = np.column_stack([X[k][m] for k in ("glove", "frm", "sp", "rp")]); sw = np.sqrt(w[m])
    br0, *_ = np.linalg.lstsq(A2 * sw[:, None], rac[m] * sw, rcond=None)
    print(f"  E. runs allowed / G on model runs (−1 = a model run arrives in full): starters {br0[2]:.2f} {q(bra[:,2])}, pen {br0[3]:.2f} {q(bra[:,3])}; pen/starters {br0[3]/br0[2]:.2f} {q(bra[:,3]/bra[:,2])}")
