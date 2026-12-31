/**
 * One round of a screened draft: every pair (or card) in the pack, finished many times on packs dealt the way the game deals them.
 *   draft-pick.mts --format 5ldeadball --since 2026-11-15 --picks "A 65,B 66" --seen "C 1,SP 2,..." --pack "A 65,...(12)" --n 150 --seed 1 [--top 14]
 * Against fish-pack.mts --sim (5L round 1, 12-31: it put Trevor May first):
 *  - packs follow the draft screen's "Positions Seen/Total" (12 of each fielding spot, 30 SP, 30 RP over 13 packs); drawing evenly
 *    from the card pool dealt 48 SP and 16 RP. --seen is the screen's count INCLUDING this pack.
 *  - card runs are re-scaled to what the event's own results show (slope, then each card's believable miss), as ob-draft.mts reads them.
 */
import { db } from "@/db/client"; import { sql } from "drizzle-orm";
import { loadDraft } from "@/lib/draft/load";
import { makeEngine, poolOf, quickGain, spotOf, takenOf, teamPlan, type Engine } from "@/lib/draft/engine";
const argv = process.argv.slice(2); const val = (k: string) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : undefined; };
const list = (s?: string) => (s ?? "").split(",").map((x) => x.trim()).filter(Boolean);
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9#]/g, "");
const series = val("format")!, since = Math.floor(Date.parse(val("since") ?? "2026-11-15") / 864e5);
const d = (await loadDraft(series))!, f = d.format, screens = f.screens!;
const rows = ((await db.execute(sql`select o.card_id id, o.is_pitcher p, sum((e->>1)::float) n, sum((e->>2)::float) v from observed_card_stats o, jsonb_array_elements(o.by_day) e where o.series=${series} and not o.is_variant and (e->>0)::int>=${since} group by 1,2`)) as unknown as { rows: { id: number; p: boolean; n: number; v: number }[] }).rows;
const ob = new Map(rows.map((r) => [`${r.id}|${r.p}`, { n: +r.n, o: (700 * +r.v) / +r.n }]));
// by_day scores an arm on FIP (strikeouts, walks, homers), which leaves out hits: most of 1908. Arms are read on runs allowed instead.
const ra = ((await db.execute(sql`select card_id id, (counters->>'Ra')::float r, (counters->>'BF')::float n from observed_card_stats where series=${series} and is_pitcher and not is_variant and (counters->>'BF')::float > 0`)) as unknown as { rows: { id: number; r: number; n: number }[] }).rows;
const lg = ra.reduce((x, r) => x + r.r, 0) / ra.reduce((x, r) => x + r.n, 0);
for (const r of ra) ob.set(`${r.id}|true`, { n: +r.n, o: 700 * (lg - r.r / r.n) });
const model = (c: any) => (c.isPitcher ? 0.55 * c.runsR + 0.45 * c.runsL : (1 - d.ctx.lhp) * c.runsR + d.ctx.lhp * c.runsL);
const NOISE = 700 * 700 * 0.16, rec = new Map<number, string>(), raw = new Map(d.cards.map((c) => [c.id, model(c)]));
for (const p of [true, false]) {
  const xs = d.cards.filter((c) => c.isPitcher === p).map((c) => ({ m: model(c), ...(ob.get(`${c.id}|${p}`) ?? { n: 0, o: 0 }) })).filter((x) => x.n >= 800);
  const W = xs.reduce((s, x) => s + x.n, 0), mm = xs.reduce((s, x) => s + x.n * x.m, 0) / W, mo = xs.reduce((s, x) => s + x.n * x.o, 0) / W;
  let a = 0, b = 0; for (const x of xs) { a += x.n * (x.m - mm) * (x.o - mo); b += x.n * (x.m - mm) ** 2; }
  const k = a / b; if (argv.includes("--fit")) console.error(p ? "arms" : "bats", xs.length, "slope", k.toFixed(2)); const tau2 = Math.max(0, xs.reduce((s, x) => s + x.n * ((x.o - mo - k * (x.m - mm)) ** 2 - NOISE / x.n), 0) / W);
  for (const c of d.cards.filter((x) => x.isPitcher === p)) {
    const o = ob.get(`${c.id}|${p}`), m = model(c), e = k * (m - mm);
    const miss = o ? ((o.o - mo - e) * tau2) / (tau2 + NOISE / o.n) : 0, shift = mm + e + miss - m;
    c.runsR += shift; c.runsL += shift; if (o) rec.set(c.id, `${o.o >= 0 ? "+" : ""}${o.o.toFixed(0)} in ${Math.round(o.n)}`);
  }
}
const E: Engine = makeEngine(d.cards, d.ctx);
const resolve = (q: string, pool: number[]) => {
  const v = q.match(/^(.*\D)\s+(\d{2,3})$/), nm = v ? v[1] : q;
  const h = q.startsWith("#") ? [E.byId.get(+q.slice(1))!] : pool.filter((i) => norm(E.cards[i].name) === norm(nm) && (!v || E.cards[i].val === +v[2]));
  if (h.length !== 1) throw new Error(`"${q}": ${h.length} cards ${h.map((i) => `#${E.cards[i].id} ${E.cards[i].group}`).join(" ")}`);
  return h[0];
};
const team: number[] = []; let s = 0, inS = 0;
for (const p of list(val("picks"))) { const r = f.rounds.find((x) => x.key === screens[s].round)!; team.push(resolve(p, poolOf(E, r, r.groups, takenOf(E, team)))); if (++inS === screens[s].keep) { s++; inS = 0; } }
const round = f.rounds.find((x) => x.key === screens[s].round)!, keep = screens[s].keep;
const pool = poolOf(E, round, round.groups, takenOf(E, team)), pack = list(val("pack")).map((q) => resolve(q, pool));
const run = (i: number) => model(E.cards[i]);
const quota: Record<string, number> = { C: 12, "1B": 12, "2B": 12, "3B": 12, SS: 12, LF: 12, CF: 12, RF: 12, SP: 30, RP: 30 };
for (const q of list(val("seen"))) { const [g, n] = q.split(" "); quota[g] -= +n; }
const todo = screens.slice(s + 1), labels = Object.entries(quota).flatMap(([g, n]) => Array(Math.max(0, n)).fill(g) as string[]);
const pools = todo.map((sc) => { const r = f.rounds.find((x) => x.key === sc.round)!, by: Record<string, number[]> = {}; for (const i of poolOf(E, r, r.groups, new Set())) (by[E.cards[i].group === "DH" ? "1B" : E.cards[i].group] ??= []).push(i); return by; });
const who = (i: number) => E.cards[i].player ?? E.cards[i].id;
const choose = (from: number[], k: number): number[][] => (k === 0 ? [[]] : from.flatMap((a, x) => choose(from.slice(x + 1), k - 1).map((r) => [a, ...r])));
const sets = choose(pack, keep), res = sets.map(() => [] as number[]), N = +(val("n") ?? 100), seed = +(val("seed") ?? 1);
const rng = (a: number) => () => { a = (a + 0x6d2b79f5) | 0; let x = Math.imul(a ^ (a >>> 15), 1 | a); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
for (let n = 0; n < N; n++) {
  const R = rng(seed * 100003 + n), l = [...labels]; for (let k = l.length - 1; k > 0; k--) { const j = Math.floor(R() * (k + 1)); [l[k], l[j]] = [l[j], l[k]]; }
  const deals = pools.map((by, k) => { const used = new Set<number>(); return l.slice(k * 12, k * 12 + 12).flatMap((g) => { const p = by[g] ?? []; for (let t = 0; t < 8; t++) { const i = p[Math.floor(R() * p.length)]; if (i != null && !used.has(i)) { used.add(i); return [i]; } } return []; }); });
  // Finish the draft once without this pack, then see what each choice adds to that team: a card nobody would use adds about nothing.
  const tm = [...team]; const inPack = new Set(pack.map(who));
  deals.forEach((dl, k) => { const have = takenOf(E, tm); let pk = dl.filter((i) => !have.has(who(i)) && !inPack.has(who(i))); for (let g = 0; g < todo[k].keep && pk.length; g++) { const plan = teamPlan(E, tm), b = pk.map((i) => ({ i, g: quickGain(E, i, plan) })).sort((x, y) => y.g - x.g)[0].i; tm.push(b); pk = pk.filter((i) => who(i) !== who(b)); } });
  const v0 = teamPlan(E, tm).value;
  sets.forEach((set, c) => res[c].push(teamPlan(E, [...tm, ...set]).value - v0));
}
const base = Array(N).fill(0);
if (argv.includes("--json")) console.log(JSON.stringify({ sets: sets.map((x) => x.map((i) => `${E.cards[i].name} ${E.cards[i].val}`)), d: res.map((r) => r.map((v, n) => +(v - base[n]).toFixed(2))), cards: pack.map((i) => { const c = E.cards[i], g = pool.filter((x) => E.cards[x].group === c.group).sort((a, b) => run(b) - run(a)); return { n: `${c.name} ${c.val} ${c.group}`, rk: `${g.indexOf(i) + 1}/${g.length}`, over: +(run(i) - run(g[g.length >> 1])).toFixed(0), R: +c.runsR.toFixed(0), L: +c.runsL.toFixed(0), rec: rec.get(c.id) ?? "none", x: c.isPitcher ? `stm ${c.stamina}` : Object.entries(c.pos).map(([k, v]) => k + v).join(" ") + (c.pos.C ? ` fr${c.frame}` : "") }; }) }));
process.exit(0);
