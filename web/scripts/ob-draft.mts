/**
 * How a pack's cards did in a draft series since a day, against what the model expects: runs above that day's
 * field per 700 PA/BF (by_day; bats only, no glove), the model fitted to every card with 800+, and the part of the
 * miss to believe (shrunk by sample). ob-draft.mts <series> <YYYY-MM-DD> "Name 65,Name 66"
 */
import { db } from "@/db/client"; import { sql } from "drizzle-orm";
import { loadDraft } from "@/lib/draft/load";
const [series, since, names] = process.argv.slice(2);
const day = Math.floor(Date.parse(since) / 864e5);
const d = (await loadDraft(series))!;
const rows = ((await db.execute(sql`select o.card_id id, o.is_pitcher p, sum((e->>1)::float) n, sum((e->>2)::float) v from observed_card_stats o, jsonb_array_elements(o.by_day) e where o.series=${series} and not o.is_variant and (e->>0)::int>=${day} group by 1,2`)) as unknown as { rows: { id: number; p: boolean; n: number; v: number }[] }).rows;
const ob = new Map(rows.map((r) => [`${r.id}|${r.p}`, { n: +r.n, o: (700 * +r.v) / +r.n }]));
const model = (c: (typeof d.cards)[number]) => (c.isPitcher ? 0.55 * c.runsR + 0.45 * c.runsL : (1 - d.ctx.lhp) * c.runsR + d.ctx.lhp * c.runsL);
const NOISE = 700 * 700 * 0.16; // variance of a 700-scale rate from one PA (sd ~0.4 runs)
const fit = (p: boolean) => {
  const xs = d.cards.filter((c) => c.isPitcher === p).map((c) => ({ m: model(c), ...(ob.get(`${c.id}|${p}`) ?? { n: 0, o: 0 }) })).filter((x) => x.n >= 800);
  const W = xs.reduce((s, x) => s + x.n, 0), mm = xs.reduce((s, x) => s + x.n * x.m, 0) / W, mo = xs.reduce((s, x) => s + x.n * x.o, 0) / W;
  let a = 0, b = 0, c = 0; for (const x of xs) { a += x.n * (x.m - mm) * (x.o - mo); b += x.n * (x.m - mm) ** 2; c += x.n * (x.o - mo) ** 2; }
  const k = a / b, exp = (m: number) => mo + k * (m - mm);
  const tau2 = Math.max(0, xs.reduce((s, x) => s + x.n * ((x.o - exp(x.m)) ** 2 - NOISE / x.n), 0) / W);
  console.log(`${p ? "arms" : "bats"}: ${xs.length} cards, r ${(a / Math.sqrt(b * c)).toFixed(2)}, slope ${k.toFixed(2)}, real miss sd ${Math.sqrt(tau2).toFixed(1)}`);
  return { exp, tau2 };
};
const F = { true: fit(true), false: fit(false) };
for (const q of names.split(",")) {
  const [, n, v] = q.trim().match(/(.*) (\d+)$/)!;
  for (const c of d.cards.filter((x) => x.name === n && x.val === +v)) {
    const o = ob.get(`${c.id}|${c.isPitcher}`), f = F[`${c.isPitcher}`], e = f.exp(model(c));
    console.log(`${q.trim().padEnd(24)} ${c.hand} expected ${e.toFixed(1)}`, o ? `| did ${o.o.toFixed(1)} in ${o.n} | believe ${(((o.o - e) * f.tau2) / (f.tau2 + NOISE / o.n)).toFixed(1)}` : "| never drafted");
  }
}
process.exit(0);
