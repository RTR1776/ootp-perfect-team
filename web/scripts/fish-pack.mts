/**
 * Merry Fishmas pop-up: rank one round's 12-card pack, read off L.J.'s screenshot.
 *
 *   node --env-file=.env.local --import tsx scripts/fish-pack.mts \
 *     --picks "Emil Morales,Joe Tinker" --pack "Name,Name,…(12)" [--format merryfishmas]
 *
 * --sim N: also average N simulated finishes of the draft (see below); --seed, --armw (weight on arms), --penw (on the pen alone).
 * --picks: the cards drafted after the fixed ten, in order (names, or #cardId).
 * --pack:  the 12 cards on screen. Names resolve inside the round's tier pool; when two match, add the value ("Mike Trout 102") or use #cardId.
 * The round is the next screen after --picks. Prints the best keep-2 pair (second pick re-scored with the
 * first on the team), the full ranking, and where each card would play.
 */
import { loadDraft } from "@/lib/draft/load";
import { advise, makeEngine, poolOf, quickGain, spotOf, takenOf, teamPlan, type Engine } from "@/lib/draft/engine";
import { playFor } from "@/lib/draft/prep";
import type { Remaining } from "@/lib/draft/formats";

const argv = process.argv.slice(2);
const val = (k: string) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : undefined; };
const list = (s?: string) => (s ?? "").split(",").map((x) => x.trim()).filter(Boolean);
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9#]/g, "");

const d = (await loadDraft(val("format") ?? "merryfishmas"))!;
d.ctx.rpW *= Number(val("penw") ?? 1); // --penw 0.6: the bullpen worth 60% of the model's price
if (val("cover") && d.ctx.benchBackups) d.ctx.benchBackups = { penalty: Number(val("cover")) }; // --cover 0: no charge for a spot without a backup
const f = d.format, E: Engine = makeEngine(d.cards, d.ctx);
const play = playFor(f);
const seed = (f.seed ?? []).map((s) => E.byId.get(s.id)).filter((i): i is number => i != null);
const screens = f.screens!;

function resolve(name: string, pool: number[]): number {
  if (name.startsWith("#")) { const i = E.byId.get(Number(name.slice(1))); if (i == null) throw new Error(`no card ${name}`); return i; }
  // "Mike Trout 102": the value picks between cards of one player.
  const v = name.match(/^(.*\D)\s+(\d{2,3})$/);
  if (v) { pool = pool.filter((i) => E.cards[i].val === Number(v[2])); name = v[1]; }
  const hits = pool.filter((i) => norm(E.cards[i].name) === norm(name));
  if (hits.length === 1) return hits[0];
  if (!hits.length) {
    const loose = pool.filter((i) => norm(E.cards[i].name).includes(norm(name)));
    if (loose.length === 1) return loose[0];
    throw new Error(`"${name}": ${loose.length ? `ambiguous (${loose.map((i) => `${E.cards[i].name} ${E.cards[i].val} #${E.cards[i].id}`).join(", ")})` : "not in this round's pool"}`);
  }
  throw new Error(`"${name}": ${hits.length} cards (${hits.map((i) => `${E.cards[i].val} ${E.cards[i].group} #${E.cards[i].id}`).join(", ")}); use #cardId`);
}

// Replay the picks screen by screen so each resolves in its own tier.
const team = [...seed];
const rem: Remaining = Object.fromEntries(f.rounds.map((r) => [r.key, r.count]));
let s = 0, inScreen = 0;
for (const p of list(val("picks"))) {
  const round = f.rounds.find((r) => r.key === screens[s].round)!;
  team.push(resolve(p, poolOf(E, round, round.groups, takenOf(E, team))));
  rem[round.key]--; inScreen++;
  if (inScreen === screens[s].keep) { s++; inScreen = 0; }
}
if (s >= screens.length) { console.log("draft complete"); process.exit(0); }
const round = f.rounds.find((r) => r.key === screens[s].round)!;
const keep = screens[s].keep - inScreen;
const pack = list(val("pack")).map((n) => resolve(n, poolOf(E, round, round.groups, takenOf(E, team))));
const tag = (i: number) => { const c = E.cards[i]; return `${c.name} ${c.val} ${c.group}${c.isPitcher ? "" : ` [${Object.entries(c.pos).map(([k, v]) => `${k}${v}`).join(" ")}]`}`; };

console.log(`${f.short} · round ${s + (f.firstRound ?? 1)} (${round.label}) · keep ${keep} of ${pack.length} · team now ${team.length}`);
// --sim N: finish the draft N times on random packs, every candidate meeting the same packs, picking by quickGain.
// The ranking below prices each later round off one expected card, so a stand-in can swing it (12-24, Books R2:
// Seaver went from outside the top 40 to first). This averages over real packs instead.
if (val("sim")) {
  const N = Number(val("sim")), seed0 = Number(val("seed") ?? 1), pw = Number(val("armw") ?? 1);
  const rng = (a: number) => () => { a = (a + 0x6d2b79f5) | 0; let x = Math.imul(a ^ (a >>> 15), 1 | a); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
  const todo = screens.slice(s + 1);
  const pools = todo.map((sc) => { const r0 = f.rounds.find((x) => x.key === sc.round)!; return poolOf(E, r0, r0.groups, new Set()); });
  const who = (i: number) => E.cards[i].player ?? E.cards[i].id;
  const val0 = (tm: number[]) => { const p = teamPlan(E, tm); return p.value + (pw - 1) * (p.parts.rotation + p.parts.pen); };
  const choose = (from: number[], k: number): number[][] => k === 0 ? [[]] : from.flatMap((a, x) => choose(from.slice(x + 1), k - 1).map((r) => [a, ...r]));
  const sets = choose(pack, keep); // every group you could keep; with no rounds left, --sim 1 is exact
  const res = sets.map(() => [] as number[]);
  // What the finished teams look like: starters rated, the last starter's runs, pen, holes in the lineup, spots with no backup.
  const shape = sets.map(() => ({ sp: 0, short: 0, pen: 0, hole: 0, unc: 0 }));
  for (let n = 0; n < N; n++) {
    const R = rng(seed0 * 100003 + n);
    const deals = pools.map((p) => { const q = [...p]; for (let k = 0; k < Math.min(40, q.length); k++) { const j = k + Math.floor(R() * (q.length - k)); [q[k], q[j]] = [q[j], q[k]]; } return q.slice(0, 40); });
    sets.forEach((set, c) => {
      const tm = [...team, ...set];
      deals.forEach((d0, k) => {
        const have = takenOf(E, tm);
        let pk = d0.filter((i) => !have.has(who(i))).slice(0, f.packSize);
        for (let g = 0; g < todo[k].keep; g++) {
          const plan = teamPlan(E, tm);
          const b = pk.map((i) => ({ i, g: quickGain(E, i, plan) * (E.cards[i].isPitcher ? pw : 1) })).sort((x, y) => y.g - x.g)[0].i;
          tm.push(b); pk = pk.filter((i) => who(i) !== who(b));
        }
      });
      res[c].push(val0(tm));
      const p = teamPlan(E, tm), h = shape[c];
      h.sp += p.rotation.length; h.short += p.rotation.length < d.ctx.sp ? 1 : 0; h.pen += p.pen.length;
      h.hole += (p.R.filter((x) => x < 0).length + p.L.filter((x) => x < 0).length) / 2; h.unc += (p.uncovered.R.length + p.uncovered.L.length) / 2;
    });
  }
  const mean = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length;
  const order = sets.map((_, c) => c).sort((a, b) => mean(res[b]) - mean(res[a]));
  const top = res[order[0]];
  console.log(`simulated ${N} drafts: average finished team, and runs behind the best (± standard error)`);
  for (const c of order.slice(0, 15)) {
    const d = res[c].map((v, n) => v - top[n]), m = mean(d), se = Math.sqrt(mean(d.map((v) => (v - m) ** 2)) / N);
    console.log(`  ${mean(res[c]).toFixed(1)}  ${m.toFixed(1).padStart(6)} ± ${se.toFixed(1)}  ${sets[c].map((i) => `${E.cards[i].name} ${E.cards[i].val} ${E.cards[i].group}`).join(" + ")}   [SP ${(shape[c].sp / N).toFixed(1)}, under ${E.ctx.sp} in ${Math.round(100 * shape[c].short / N)}%; pen ${(shape[c].pen / N).toFixed(1)}; holes ${(shape[c].hole / N).toFixed(1)}; no backup ${(shape[c].unc / N).toFixed(1)}]`);
  }
}
let t = [...team], left = [...pack], r: Remaining = { ...rem };
for (let k = 0; k < keep; k++) {
  const a = advise(E, { format: f, team: t, rem: r, round, pack: left, play });
  const plan = teamPlan(E, [...t, a.rows[0].idx]);
  console.log(`\npick ${k + 1}: ${tag(a.rows[0].idx)} → ${spotOf(E, plan, a.rows[0].idx) || "bench"}  (finished team ${a.rows[0].score.toFixed(1)})`);
  for (const row of a.rows) console.log(`   ${(row.delta >= 0 ? "+" : "") + row.delta.toFixed(1).padStart(5)}  ${tag(row.idx).padEnd(52)} ${row.use || "bench"}`);
  t = [...t, a.rows[0].idx]; left = left.filter((i) => i !== a.rows[0].idx); r = { ...r, [round.key]: r[round.key] - 1 };
}
process.exit(0);
