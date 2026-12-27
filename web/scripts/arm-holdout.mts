/**
 * Does moving old edges to today's league (lib/league-arms strengthShift) predict later weeks better?
 * Rolling: for each league week from --from on, refit the arm model on the weeks before it, score every
 * card that pitched in it, and compare with the edge it went on to earn against that week's league.
 * Three models: pooled against each edge's own week (the old way), with strengthShift, and with neither
 * but only the last 28 days of rows (is recency alone enough?). Read-only.
 *
 *   node --import tsx scripts/arm-holdout.mts [--from 2026-10-25] [--rows cached.json --app app.json]
 *
 * err = innings-weighted mean squared error per 9 (it includes the week's own luck, the same for every
 * model); bias = predicted less earned; r = innings-weighted correlation. "stale" = cards with under a third of their
 * earlier innings in the last 28 days before the cutoff; "new" cards had under 150 innings before it, so
 * they are scored on their ratings (k) and are left out of the other lines.
 */
import { readFileSync } from "node:fs";
import { leagueFamily, type LeagueFamily } from "@/lib/analytics/league-model";
import { fitArmModel, sideOf } from "@/lib/league-arm-fit";
import { ARM_PRIOR_IP, armKey, blendArm, loadArmRows, poolArmEdges, roleOf, strengthShift, type ArmRole, type ArmRow } from "@/lib/league-arms";

const argv = process.argv.slice(2);
const val = (k: string) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : undefined; };
const FROM = val("from") ?? "2026-10-25", MIN_TEST_IP = 100;
const rows: ArmRow[] = val("rows") ? JSON.parse(readFileSync(val("rows")!, "utf8")) : await loadArmRows({ family: "all", split: "all" });
const app: Record<ArmRole, Record<string, number>> = val("app") ? JSON.parse(readFileSync(val("app")!, "utf8")) : await (async () => {
  const [{ db }, { cards }, { envFitMaps }, { eraTable }] = await Promise.all([import("@/db/client"), import("@/db/schema"), import("@/lib/analytics/env-fit"), import("@/lib/analytics/tournament-env")]);
  const arms = (await db.select({ cardId: cards.cardId, isPitcher: cards.isPitcher, throws: cards.throws, ratings: cards.ratings }).from(cards)).filter((c) => c.isPitcher);
  const one = (role: ArmRole) => Object.fromEntries(envFitMaps(arms.map((c) => ({ cardId: c.cardId, isPitcher: true, bats: null, throws: c.throws, role, ratings: (c.ratings ?? {}) as Record<string, number> })), { era: eraTable["0"].rates, park: null, roleTrust: 0.25 }).runsR);
  return { SP: one("SP"), RP: one("RP") };
})();
const bfPerIp = rows.reduce((a, r) => a + (r.stats.BF ?? 0), 0) / rows.reduce((a, r) => a + r.ip, 0);
const app9 = (cid: number, role: ArmRole) => { const x = app[role][cid]; return x == null ? null : (x * bfPerIp * 9) / 700; };
const day = (s: string) => Date.parse(`${s}T00:00:00Z`) / 864e5;

type Pt = { ip: number; y: number; ra: number | null; p: Record<string, number>; stale: boolean; fresh: boolean; week: string };
/** Runs allowed per 9 better than each line's own league that week, per family, card and role: what the edge is for. */
function raEdges(R: readonly ArmRow[]): Map<string, number> {
  const ok = R.filter((r) => r.ip > 0 && !r.isFreeAgent && Number.isFinite(r.stats.Ra ?? NaN));
  const lg = new Map<number, { ra: number; ip: number }>(), out = new Map<string, { num: number; ip: number }>();
  for (const r of ok) { const a = lg.get(r.snapshotId) ?? { ra: 0, ip: 0 }; a.ra += r.stats.Ra; a.ip += r.ip; lg.set(r.snapshotId, a); }
  for (const r of ok) {
    const k = `${leagueFamily(r.league)}|${armKey(r)}|${roleOf(r)}`, L = lg.get(r.snapshotId)!, a = out.get(k) ?? { num: 0, ip: 0 };
    a.num += r.ip * (L.ra / L.ip) - r.stats.Ra; a.ip += r.ip; out.set(k, a);
  }
  return new Map([...out].map(([k, a]) => [k, (9 * a.num) / a.ip]));
}
const MODELS = ["own week", "strength", "last 28 days"] as const;
const pts: Pt[] = [];
for (const week of [...new Set(rows.map((r) => r.capturedOn))].filter((w) => w >= FROM).sort()) {
  const train = rows.filter((r) => r.capturedOn < week), test = rows.filter((r) => r.capturedOn === week);
  const recent = train.filter((r) => day(week) - day(r.capturedOn) <= 28);
  const use = { "own week": { rows: train, shift: null }, strength: { rows: train, shift: strengthShift(train) }, "last 28 days": { rows: recent, shift: null } } as const;
  const all = poolArmEdges(train), late = poolArmEdges(recent);
  const ra = raEdges(test);
  for (const f of new Set(test.map((r) => leagueFamily(r.league))) as Set<LeagueFamily>) {
    if (!recent.some((r) => leagueFamily(r.league) === f)) continue;
    const scorers = Object.fromEntries(MODELS.map((m) => {
      const { rows: R, shift } = use[m], fit = fitArmModel(R, app9, shift);
      const fam = poolArmEdges(R.filter((r) => leagueFamily(r.league) === f), shift ?? undefined), other = poolArmEdges(R.filter((r) => leagueFamily(r.league) !== f), shift ?? undefined);
      return [m, (key: string, cid: number, role: ArmRole) => {
        const est = fit.intercept + fit.k * (app9(cid, role)! - fit.app9League);
        return blendArm([{ fam: sideOf(fam.get(key), role), other: sideOf(other.get(key), role), shift: 0 }], est, fit.families[f]!).score;
      }];
    }));
    for (const [key, e] of poolArmEdges(test.filter((r) => leagueFamily(r.league) === f))) for (const role of ["SP", "RP"] as const) {
      const s = sideOf(e, role), before = sideOf(all.get(key), role);
      if (!s || s.ip < MIN_TEST_IP || e.cid == null || e.isVariant || app9(e.cid, role) == null) continue;
      pts.push({ ip: s.ip, y: s.edge9, ra: ra.get(`${f}|${key}|${role}`) ?? null, week, fresh: !before || before.ip < ARM_PRIOR_IP, stale: (sideOf(late.get(key), role)?.ip ?? 0) < (before?.ip ?? 0) / 3, p: Object.fromEntries(MODELS.map((m) => [m, scorers[m](key, e.cid!, role)])) });
    }
  }
}
const score = (P: Pt[], m: string, of: (p: Pt) => number = (p) => p.y) => {
  const W = P.reduce((a, p) => a + p.ip, 0), mean = (g: (p: Pt) => number) => P.reduce((a, p) => a + p.ip * g(p), 0) / W;
  const mx = mean((p) => p.p[m]), my = mean(of);
  return { err: mean((p) => (p.p[m] - of(p)) ** 2), bias: mx - my, r: mean((p) => (p.p[m] - mx) * (of(p) - my)) / Math.sqrt(mean((p) => (p.p[m] - mx) ** 2) * mean((p) => (of(p) - my) ** 2)) };
};
const line = (label: string, P: Pt[]) => P.length > 2 && console.log(`${label.padEnd(18)} n ${String(P.length).padStart(4)}  ` + MODELS.map((m) => { const s = score(P, m); return `${m}: err ${s.err.toFixed(4)} bias ${s.bias >= 0 ? "+" : ""}${s.bias.toFixed(3)} r ${s.r.toFixed(3)}`; }).join("  |  "));
for (const w of [...new Set(pts.map((p) => p.week))]) line(w, pts.filter((p) => p.week === w && !p.fresh));
console.log("");
const seen = pts.filter((p) => !p.fresh);
line("all weeks", seen); line("newest 4 weeks", seen.filter((p) => p.week >= "2026-11-29")); line("stale cards", seen.filter((p) => p.stale)); line("current cards", seen.filter((p) => !p.stale));
line("new cards", pts.filter((p) => p.fresh));
// The same predictions against runs allowed, which the models never see: noisier (gloves, park, luck), so read r and the gap in err.
const runs = seen.filter((p) => p.ra != null), byRuns = (label: string, P: Pt[]) => P.length > 2 && console.log(`${label.padEnd(18)} n ${String(P.length).padStart(4)}  ` + MODELS.map((m) => { const s = score(P, m, (p) => p.ra!); return `${m}: err ${s.err.toFixed(4)} bias ${s.bias >= 0 ? "+" : ""}${s.bias.toFixed(3)} r ${s.r.toFixed(3)}`; }).join("  |  "));
console.log("\nagainst runs allowed");
for (const w of [...new Set(runs.map((p) => p.week))]) byRuns(w, runs.filter((p) => p.week === w));
byRuns("all weeks", runs); byRuns("stale cards", runs.filter((p) => p.stale)); byRuns("current cards", runs.filter((p) => !p.stale));
process.exit(0);
