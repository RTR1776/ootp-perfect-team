/**
 * The league arm model's fit (scripts/fit-arm-slope.ts writes it, and
 * scripts/arm-holdout.mts refits it at each cutoff to test it on later weeks).
 * Pure: takes the league rows and the tournament model's read of each card.
 */
import { leagueFamily, type LeagueFamily } from "@/lib/analytics/league-model";
import { ARM_PRIOR_IP, poolArmEdges, roleOf, type ArmEdge, type ArmRole, type ArmRow, type FamilyFit } from "@/lib/league-arms";

export const MIN_IP = 1000;
const FAMILIES: LeagueFamily[] = ["PEL", "HD", "LD"];
const FAMILY_MIN_CARDS = 30;
const W_GRID = [150, 300, 600, 1000, 1500, 2000, 3000, 4000, 6000];

export const sideOf = (e: ArmEdge | undefined, role: ArmRole) => (role === "SP" ? e?.asSP : e?.asRP) ?? null;
function ols(pts: { x: number; y: number }[]) {
  const n = pts.length, mx = pts.reduce((a, p) => a + p.x, 0) / n, my = pts.reduce((a, p) => a + p.y, 0) / n;
  const sxy = pts.reduce((a, p) => a + (p.x - mx) * (p.y - my), 0), sxx = pts.reduce((a, p) => a + (p.x - mx) ** 2, 0), syy = pts.reduce((a, p) => a + (p.y - my) ** 2, 0);
  return { a: my - (sxy / sxx) * mx, b: sxy / sxx, r: sxy / Math.sqrt(sxx * syy) };
}
/** A team-week's half for the split-half fit: fixed, so a rerun on the same data gives the same w. */
const half = (r: ArmRow) => { let h = 0; for (const c of `${r.snapshotId}|${r.org}`) h = (h * 31 + c.charCodeAt(0)) | 0; return h & 1; };

export interface ArmFit {
  k: number; intercept: number; app9League: number; n: number; r: number;
  families: Partial<Record<LeagueFamily, FamilyFit & { r: number | null; errs: string }>>;
  pts: { name: string; x: number; y: number; ip: number }[];
}

/**
 * `app9` is the tournament model's runs saved per 9 for a shop card in a role;
 * `shift` is strengthShift's, null to pool each edge against its own week.
 */
export function fitArmModel(rows: readonly ArmRow[], app9: (cid: number, role: ArmRole) => number | null, shift: ReadonlyMap<number, number> | null): ArmFit {
  const pool = (x: readonly ArmRow[]) => poolArmEdges(x, shift ?? undefined);
  // The league's average arm on the tournament model's scale, weighted by the innings each line pitched.
  let lgNum = 0, lgDen = 0;
  for (const r of rows) {
    if (r.cid == null || r.isVariant || !(r.ip > 0) || r.isFreeAgent) continue;
    const x = app9(r.cid, roleOf(r));
    if (x == null) continue;
    lgNum += x * r.ip; lgDen += r.ip;
  }
  const app9League = lgNum / lgDen;

  const pts: ArmFit["pts"] = [];
  for (const e of pool(rows).values()) {
    if (e.isVariant || e.cid == null) continue;
    const sp = e.asSP?.ip ?? 0, rp = e.asRP?.ip ?? 0;
    if (sp + rp < MIN_IP) continue;
    const role: ArmRole = sp >= rp ? "SP" : "RP";
    const side = role === "SP" ? e.asSP! : e.asRP!;
    const x = app9(e.cid, role);
    if (x == null) continue;
    pts.push({ name: e.name, x: x - app9League, y: side.edge9, ip: side.ip });
  }
  const { a: intercept, b: k, r } = ols(pts);

  // Per league family: the slope from the other families' edge, and the weight of that prior.
  const est = (cid: number, role: ArmRole) => { const x = app9(cid, role); return x == null ? null : intercept + k * (x - app9League); };
  const families: ArmFit["families"] = {};
  for (const f of FAMILIES) {
    const inF = rows.filter((x) => leagueFamily(x.league) === f);
    if (!inF.length) continue;
    const F = pool(inF), O = pool(rows.filter((x) => leagueFamily(x.league) !== f));
    const both: { x: number; y: number }[] = [];
    for (const [key, e] of F) for (const role of ["SP", "RP"] as const) {
      const a = sideOf(e, role), o = sideOf(O.get(key), role);
      if (a && o && a.ip >= MIN_IP && o.ip >= MIN_IP) both.push({ x: o.edge9, y: a.edge9 });
    }
    const line = both.length >= FAMILY_MIN_CARDS ? ols(both) : { a: 0, b: 1, r: null };
    const A = pool(inF.filter((x) => half(x) === 0)), B = pool(inF.filter((x) => half(x) === 1));
    let w = W_GRID[0], bestErr = Infinity;
    const errs: string[] = [];
    for (const W of W_GRID) {
      let se = 0, wt = 0;
      for (const [key, ea] of A) {
        if (ea.isVariant || ea.cid == null) continue;
        for (const role of ["SP", "RP"] as const) {
          const a = sideOf(ea, role), b = sideOf(B.get(key), role), o = sideOf(O.get(key), role), e0 = est(ea.cid, role);
          if (!a || !b || b.ip < ARM_PRIOR_IP || e0 == null) continue;
          const oIp = o?.ip ?? 0;
          const prior = line.a + line.b * ((oIp * (o?.edge9 ?? 0) + ARM_PRIOR_IP * e0) / (oIp + ARM_PRIOR_IP));
          se += b.ip * ((a.ip * a.edge9 + W * prior) / (a.ip + W) - b.edge9) ** 2; wt += b.ip;
        }
      }
      const err = se / wt;
      errs.push(`${W}: ${err.toFixed(5)}`);
      if (err < bestErr) { bestErr = err; w = W; }
    }
    families[f] = { a: line.a, b: line.b, w, n: both.length, r: line.r, errs: errs.join(", ") };
  }
  return { k, intercept, app9League, n: pts.length, r, families, pts };
}
