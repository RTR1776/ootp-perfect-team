"""Does a pricing change predict WINS better? An A/B of two builds of the team harness.

Build the harness twice, before and after the change, then compare:

  MV2_NO_LEAGUE=1 MV2_DIR=/tmp/h-a node --import tsx scripts/model-v2/teams.mts
  (make the change)
  MV2_NO_LEAGUE=1 MV2_DIR=/tmp/h-b node --import tsx scripts/model-v2/teams.mts
  python3 -I scripts/model-review/wins-ab.py /tmp/h-a /tmp/h-b

Add MV2_TOURDIR=Archive/Completed on the Mac to run it on every archived export; without it the
harness reads the exports in git (36 cap exports and six PTCS 7 Championship brackets, 3,580 team-events).

Both builds are scored with production's team weights by era band (the frame of endtoend.py), win% r
within each export, over 40 export half-samples. "off" is the first build, "on" the second. The bar
for a pricing change is 37 of 40 on the whole score.
--since=YYYY-MM-DD adds rows for events played before and since that day; --any-rules also keeps the exports whose
cap or slots rules are not on file (both builds price them on the straight bat line, some at a later format's year).

A change to bats can also widen or narrow the offence term, and the team weights were tuned beside
the old one, so two more reads separate shape from scale: (a) the new offence term rescaled to the old
spread, (b) each build given its own offence multiplier, fitted on one half of the exports and scored
on the other.

Run on the exports in git, 2026-11-13:
  - The curved bat calibration (calibration.ts hit.bend; set hit.bend.applied to true for build B):
    whole score +0.0003 r, better in 24 of 40. Not adopted.
  - Arms' vL/vR blend by throwing hand (env-fit.ts pitchLhbShareFor; MV2_PITCH_LHB=flat for build A):
    whole score +0.0006 r, better in 37 of 40. Adopted.
Docs/Improvement Plan 2026-11-12.md has both tables.
"""
import json, sys
import numpy as np

POS = ["C", "1B", "2B", "3B", "SS", "LF", "CF", "RF"]
SLOPE = {"C": .0362, "1B": .1407, "2B": .1744, "3B": .1501, "SS": .1562, "LF": .0895, "CF": .0643, "RF": .0973}
CAL = {"C": 1.61, "1B": 1.0, "2B": 1.29, "3B": 1.2, "SS": 1.64, "LF": 1.24, "CF": 1.69, "RF": 1.25}
PROD = (2, 1, 1.5, 2)  # gloves, framing, rotation, pen
W = {"<=1945": PROD, "1946-76": PROD, "1977-93": (1.25, .5, 1, 3), "1994-09": (1.25, .5, 1, 2.5), "2010+": PROD}


def band(y):
    return "<=1945" if y < 1946 else "1946-76" if y < 1977 else "1977-93" if y < 1994 else "1994-09" if y < 2010 else "2010+"


def load(d):
    return {(t["unit"], t["org"]): t for t in json.load(open(f"{d}/teams.json")) if t["kind"] == "tour" and t["W"] + t["L"] > 0}


args = [a for a in sys.argv[1:] if not a.startswith("--")]
if len(args) < 2:
    sys.exit(__doc__)
SINCE = next((a.split("=", 1)[1] for a in sys.argv[1:] if a.startswith("--since=")), None)
ANY_RULES = "--any-rules" in sys.argv[1:]
O, N = load(args[0]), load(args[1])
shared = sorted(set(O) & set(N))
def rule_key(t):
    return t.get("constraintFormat"), t.get("constraintSource"), t.get("runDay"), t["year"]

# Exclude entire exports with missing, conflicting or legacy rule metadata.
# Off/on must also score the same teams and games; partial overlap is not a
# control group. Since this is a team-level score, a changed field matters.
known = {"cap", "slots", "cap+slots", "neither"}
units_off, units_on = {}, {}
for k in O:
    units_off.setdefault(k[0], set()).add(k)
for k in N:
    units_on.setdefault(k[0], set()).add(k)
eligible = set()
unresolved, mismatched = 0, 0
for unit in sorted({k[0] for k in shared}):
    if units_off[unit] != units_on[unit]:
        mismatched += 1
        continue
    ro = {rule_key(O[k]) for k in units_off[unit]}
    rn = {rule_key(N[k]) for k in units_on[unit]}
    if ro != rn or len(ro) != 1 or any((O[k]["W"], O[k]["L"]) != (N[k]["W"], N[k]["L"]) for k in units_off[unit]):
        mismatched += 1
        continue
    if next(iter(ro))[0] not in known:
        unresolved += 1
        if not ANY_RULES:
            continue
    eligible.add(unit)
keys = [k for k in shared if k[0] in eligible]
not_paired = set(units_off) ^ set(units_on)
print(f"{len(keys)} comparable team-events in {len(eligible)} {'exports, rules known or not' if ANY_RULES else 'known-format exports'}; "
      f"{'kept' if ANY_RULES else 'excluded'} {unresolved} unresolved/legacy; excluded {mismatched} mismatched, {len(not_paired)} unpaired exports")
if not keys:
    sys.exit("No comparable known-format events. Rebuild both sides with archive-format metadata.")
print("Retrospective: final rosters, PA/BF and field handedness are from the completed events, "
      "not frozen forecasts. Repeated half-samples are not independent tests.")


def glove(t):
    return sum(SLOPE[p] * .887 * CAL[p] * (t.get("dpos") or {}).get(p, {}).get("lin", 0.0) for p in POS)


def rest(t):
    D, F, S, R = W[band(t["year"])]
    return D * glove(t) + F * t.get("frm", 0) + S * t["pitSP"] + R * t["pitRP"]


bat_off = np.array([O[k]["off"] for k in keys]); bat_on = np.array([N[k]["off"] for k in keys])
rest_off = np.array([rest(O[k]) for k in keys]); rest_on = np.array([rest(N[k]) for k in keys])
off, on = bat_off + rest_off, bat_on + rest_on
y = np.array([O[k]["W"] / (O[k]["W"] + O[k]["L"]) for k in keys])
w = np.array([O[k]["W"] + O[k]["L"] for k in keys], float)
units = np.array([k[0] for k in keys]); bands = np.array([band(O[k]["year"]) for k in keys])
print(f"offence term moved: mean |on - off| {np.abs(bat_on - bat_off).mean():.3f} runs a game; spread off {bat_off.std():.3f}, on {bat_on.std():.3f}")


# Each export as an integer, so a mean per export is one pass (np.bincount) whatever the number of exports.
# The first version looped over the exports inside every correlation: fine on the 42 in git, hours on 900.
unit_names, code = np.unique(units, return_inverse=True)
K = len(unit_names)


def centre(v, m):
    """v on the masked rows, less each export's games-weighted mean there."""
    c, ww, vv = code[m], w[m], v[m]
    sw = np.bincount(c, weights=ww, minlength=K); sv = np.bincount(c, weights=ww * vv, minlength=K)
    return vv - (sv / np.where(sw > 0, sw, 1.0))[c]


def r(s, m):
    a, b, ww = centre(s, m), centre(y, m), w[m]
    den = np.sqrt(np.sum(ww * a * a) * np.sum(ww * b * b))
    return np.sum(ww * a * b) / den if den > 0 else float("nan")


def halves(m):
    """The 40 half-samples of the exports under a mask: 20 random splits, both sides of each."""
    U = np.unique(code[m])  # in name order, as before, so the same seeds draw the same exports
    for seed in range(20):
        h = np.isin(code, np.random.default_rng(seed).choice(U, len(U) // 2, replace=False))
        yield h & m, ~h & m
        yield ~h & m, h & m


def compare(m, label, a, b):
    U = np.unique(code[m])
    if len(U) < 4:
        print(f"   {label:22} n {m.sum():5d}  {len(U):2d} exports: too few to split;  off {r(a, m):.4f}  on {r(b, m):.4f}  ({r(b, m) - r(a, m):+.4f})")
        return
    ro = np.array([r(a, part) for part, _ in halves(m)]); rn = np.array([r(b, part) for part, _ in halves(m)])
    print(f"   {label:22} n {m.sum():5d}  {len(U):2d} exports   off {ro.mean():.4f}   on {rn.mean():.4f}   {rn.mean() - ro.mean():+.4f}   better in {np.sum(rn > ro)}/40")


allm = np.ones(len(keys), bool)
champ = np.array(["champ" in u.lower() for u in units])
groups = [(allm, "ALL")] + [(bands == b, b) for b in W if (bands == b).any()]
if champ.any() and (~champ).any():
    groups += [(champ, "championship brackets"), (~champ, "everything else")]
# Structured catalogue rules resolved for the exact archive run, not the
# apparent format of its filename. Keep dual constraints in their own group.
formats = np.array([O[k]["constraintFormat"] for k in keys])
for form, label in (("cap", "cap events"), ("slots", "slots events"), ("cap+slots", "cap + slots events"), ("neither", "no cap, no slots")):
    m = formats == form
    if m.any():
        groups.append((m, label))

# A change fitted on results up to a date has only the events after it as a blind test.
if SINCE:
    days = np.array([O[k].get("runDay") or "" for k in keys])
    for m, label in (((days != "") & (days < SINCE), f"before {SINCE}"), (days >= SINCE, f"since {SINCE}"), (days == "", "no date on file")):
        if m.any():
            groups.append((m, label))

print("whole score (bats + gloves + framing + arms, production weights):")
for m, l in groups:
    compare(m, l, off, on)
print("the offence term alone:")
for m, l in groups:
    compare(m, l, bat_off, bat_on)

bend_eligible = (formats == "slots") | (formats == "neither")
eligible_spread = bat_on[bend_eligible].std() if bend_eligible.any() else 0
k = bat_off[bend_eligible].std() / eligible_spread if eligible_spread > 0 else 1.0
print(f"(a) shape without scale: the bend-eligible offence term times {k:.3f} to match its off spread; cap unchanged")
for m, l in groups:
    compare(m, l, off, rest_on + np.where(bend_eligible, k * bat_on, bat_on))

print("(b) each build's own offence multiplier, fitted on the other half of the exports")
GRID = np.arange(0.5, 1.61, 0.05)


def best(bat, other, m):
    return GRID[int(np.argmax([r(other + g * bat, m) for g in GRID]))]


for m, l in groups:
    if len(np.unique(code[m])) < 4:
        continue
    ro, rn, go, gn = [], [], [], []
    for fit, test in halves(m):
        a, b = best(bat_off, rest_off, fit), best(bat_on, rest_on, fit)
        go.append(a); gn.append(b)
        ro.append(r(rest_off + a * bat_off, test)); rn.append(r(rest_on + b * bat_on, test))
    ro, rn = np.array(ro), np.array(rn)
    print(f"   {l:22} off {ro.mean():.4f} (x{np.mean(go):.2f})   on {rn.mean():.4f} (x{np.mean(gn):.2f})   {rn.mean() - ro.mean():+.4f}   better in {np.sum(rn > ro)}/40")
