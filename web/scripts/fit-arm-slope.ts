/**
 * Fit k_arm: how much of a pitcher's ratings edge survives into league play.
 * Read-only on the database; writes src/data/league-arm-model.json.
 *
 *   node --env-file=.env.local --import tsx scripts/fit-arm-slope.ts [--dry]
 *
 * For every base card (not a variant) with 1,000+ league innings, pooled over
 * every complete league week (lib/league-arms.ts poolArmEdges), each week moved
 * to its family's league now (strengthShift):
 *   y = its edge per 9 against each week's league, in its main role
 *   x = the tournament model's runs saved per 9 for its shop ratings (PT
 *       default era, neutral park, that role), minus the league's average arm
 * and y = a + k·x by least squares. The Card Model uses k to estimate an arm
 * with no league sample (a shop variant no team has rostered).
 *
 * Then, per league family (PEL, HD, LD), how a card's edge there follows its
 * edge in the other families (0.73× in PEL while old weeks were pooled as
 * earned, about 0.96× since 2026-12-27: most of it was the league rising). For cards with 1,000+ IP in a
 * role both in the family and outside it, y = a + b·x (x the edge outside);
 * with under 30 such cards the family is read as the others are (a 0, b 1).
 * And w, how many innings of the family's own play the other leagues' line is
 * worth: the family's team-weeks are split in two, and w is the weight that
 * best predicts one half from the other half and that prior.
 */
import { writeFileSync } from "node:fs";
import { db } from "@/db/client";
import { cards } from "@/db/schema";
import { envFitMaps } from "@/lib/analytics/env-fit";
import { eraTable } from "@/lib/analytics/tournament-env";
import { fitArmModel, MIN_IP } from "@/lib/league-arm-fit";
import { loadArmRows, strengthShift, type ArmRole } from "@/lib/league-arms";

const DRY = process.argv.includes("--dry");
const OUT = new URL("../src/data/league-arm-model.json", import.meta.url);

async function main() {
  const rows = await loadArmRows({ family: "all", split: "all" });
  if (!rows.length) throw new Error("no complete league snapshots");
  const bf = rows.reduce((a, r) => a + (r.stats.BF ?? 0), 0), ip = rows.reduce((a, r) => a + r.ip, 0);
  const bfPerIp = bf / ip;

  // The tournament model's read of every arm's shop card, per role.
  const shop = await db.select({ cardId: cards.cardId, name: cards.name, isPitcher: cards.isPitcher, throws: cards.throws, ratings: cards.ratings }).from(cards);
  const arms = shop.filter((c) => c.isPitcher);
  const era = eraTable["0"];
  const fitAs = (role: ArmRole) => envFitMaps(
    arms.map((c) => ({ cardId: c.cardId, isPitcher: true, bats: null, throws: c.throws, role, ratings: (c.ratings ?? {}) as Record<string, number> })),
    { era: era.rates, park: null, roleTrust: 0.25 },
  );
  const byRole = { SP: fitAs("SP"), RP: fitAs("RP") };
  const app9 = (cid: number, role: ArmRole): number | null => {
    const r = byRole[role].runsR.get(cid);
    return r == null ? null : (r * bfPerIp * 9) / 700;
  };

  const { k, intercept, app9League, n, r, pts, families: fits } = fitArmModel(rows, app9, strengthShift(rows));
  const round = (x: number, d: number) => Math.round(x * d) / d;
  const families: Record<string, { a: number; b: number; w: number; n: number; r: number | null }> = {};
  for (const [f, x] of Object.entries(fits)) {
    families[f] = { a: round(x.a, 1e4), b: round(x.b, 1e4), w: x.w, n: x.n, r: x.r == null ? null : round(x.r, 1e3) };
    console.log(`${f}: edge ≈ ${families[f].a} + ${families[f].b} × edge elsewhere (${x.n} card-roles, r ${families[f].r ?? "—"}); w ${x.w} (split-half error by w: ${x.errs})`);
  }

  const out = {
    fittedAt: new Date().toISOString().slice(0, 10),
    source: `${n} base-card arms with ${MIN_IP}+ league IP, ${new Set(rows.map((r) => r.capturedOn)).size} weeks, pnpm fit:arms`,
    k: Math.round(k * 1e4) / 1e4, intercept: Math.round(intercept * 1e4) / 1e4, app9League: Math.round(app9League * 1e4) / 1e4,
    n, r: Math.round(r * 1000) / 1000, minIp: MIN_IP, bfPerIp: Math.round(bfPerIp * 1000) / 1000,
    families,
  };
  console.log(JSON.stringify(out, null, 2));
  const show = [...pts].sort((a, b) => b.y - a.y);
  console.log("\nbest and worst by league edge (edge per 9 · model runs per 9 over the league's arm · IP):");
  for (const p of [...show.slice(0, 5), ...show.slice(-5)]) console.log(`  ${p.name.padEnd(22)} ${p.y >= 0 ? "+" : ""}${p.y.toFixed(2)}  ${p.x >= 0 ? "+" : ""}${p.x.toFixed(2)}  ${Math.round(p.ip).toLocaleString()}`);
  if (!DRY) { writeFileSync(OUT, `${JSON.stringify(out, null, 2)}\n`); console.log(`\nwrote ${OUT.pathname}`); }
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
