/**
 * The live helper's read of one pack from the command line, for a draft run from screenshots: the same engine and prices as /draft/live.
 *   draft-live.mts --format thursdaynightputbooks --picks "Name 101,Name 100" --pack "Name 95,...(12)" [--seen "C 1,SP 4,..."] [--n 80]
 * --seen is the draft screen's "Positions Seen" count INCLUDING this pack. Every pair is scored when the round keeps two; a round that
 * keeps more is filled greedily and then improved by swaps. With --board and no pack: the round's best cards.
 */
import { loadDraftFormat } from "@/lib/draft/load";
import { dealer, dealsLeft, finishOn, makeEngine, PACK_MIX, poolOf, seeded, spotOf, takenOf, teamPlan, type PlayOptions } from "@/lib/draft/engine";
import { allRounds, formatFor, replay, screenAt, type DraftGroup } from "@/lib/draft/formats";
const val = (k: string) => { const i = process.argv.indexOf(`--${k}`); return i >= 0 ? process.argv[i + 1] : undefined; };
const list = (s?: string) => (s ?? "").split(",").map((x) => x.trim()).filter(Boolean);
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9#]/g, "");
// --stadium "1915 Harrison Park": today's park when the catalogue still has last week's. --keep N: cards kept a screen, for a format whose screens aren't on file.
const onFile = formatFor(val("format")), keepN = +(val("keep") ?? 0);
const asked = onFile && { ...onFile, ...(val("stadium") ? { eventId: 0, stadium: val("stadium") } : {}), ...(keepN && onFile.rounds.length === 1 ? { keep: keepN, screens: Array.from({ length: onFile.rounds[0].count / keepN }, () => ({ round: onFile.rounds[0].key, keep: keepN })) } : {}) };
const d = (await loadDraftFormat(asked!))!, f = d.format, E = makeEngine(d.cards, d.ctx);
const find = (q: string, pool: number[]) => {
  const v = q.match(/^(.*\D)\s+(\d{2,3})$/), nm = norm(v ? v[1] : q);
  const h = q.startsWith("#") ? [E.byId.get(+q.slice(1))!] : pool.filter((i) => norm(E.cards[i].name) === nm && (!v || E.cards[i].val === +v[2]));
  if (h.length === 1) return h[0];
  const near = h.length ? h : pool.filter((i) => norm(E.cards[i].name).includes(nm.slice(-6))).slice(0, 8);
  throw new Error(`"${q}": ${h.length} cards. ${near.map((i) => `#${E.cards[i].id} ${E.cards[i].name} ${E.cards[i].val} ${E.cards[i].group} '${E.cards[i].year}`).join(" | ")}`);
};
const every = d.cards.map((_, i) => i), team = [...(f.seed ?? []).map((s) => E.byId.get(s.id)!), ...list(val("picks")).map((q) => find(q, every))];
const picks = team.length - (f.seed?.length ?? 0), at = screenAt(f, picks)!, round = f.rounds.find((r) => r.key === at.screen.round)!, keep = at.screen.keep - at.taken;
const { rem } = picks ? replay(f, team.slice(f.seed?.length ?? 0).map((i) => E.cards[i])) : { rem: allRounds(f) };
const mix: Partial<Record<DraftGroup, number>> = { ...PACK_MIX }, scale = (f.screens!.length * f.packSize) / 156;
for (const g of Object.keys(mix) as DraftGroup[]) mix[g] = mix[g]! * scale;
for (const q of list(val("seen"))) { const [g, n] = q.split(" "); mix[g as DraftGroup] = Math.max(0.5, mix[g as DraftGroup]! - +n); }
const play: PlayOptions = { packSize: f.packSize, screenSize: f.packSize, mix }, taken = takenOf(E, team), N = +(val("n") ?? 80);
const pool = poolOf(E, round, round.groups, taken, true), pack = list(val("pack")).map((q) => find(q, pool));
const lhp = d.ctx.lhp, run = (i: number) => (E.cards[i].isPitcher ? E.cards[i].runsR : (1 - lhp) * E.cards[i].runsR + lhp * E.cards[i].runsL);
const show = pack.length ? pack : [...pool].sort((a, b) => E.alone[b] - E.alone[a]).slice(0, +(val("board") ?? 40));
const gone = new Set([...taken, ...pack.map((i) => E.cards[i].player ?? E.cards[i].id)]), { deals } = dealsLeft(f, rem, play, round.key);
const ends = Array.from({ length: deals.length ? N : 1 }, (_, m) => finishOn(E, team, deals, dealer(E, play, gone, seeded(7919 * (m + 1))), play));
const base = ends.reduce((s, e) => s + e.plan.value, 0) / ends.length;
const worth = (set: number[]) => ends.map((e) => teamPlan(E, [...e.team, ...set]).value - e.plan.value), mean = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length;
const signed = (x: number) => `${x >= 0 ? "+" : ""}${x.toFixed(1)}`;
console.log(`${f.short} · round ${at.no} ${round.label}, keep ${keep} · ${team.length} picked · finished team about ${(base).toFixed(0)} without this pack · ${ends.length} finishes`);
const rows = show.map((i) => { const uses = new Map<string, number>(); for (const e of ends) { const u = spotOf(E, teamPlan(E, [...e.team, i]), i); uses.set(u, (uses.get(u) ?? 0) + 1); } return { i, v: mean(worth([i])), use: [...uses].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([u, n]) => `${u} ${Math.round((100 * n) / ends.length)}%`).join(", ") }; }).sort((a, b) => b.v - a.v);
for (const r of rows) {
  const c = E.cards[r.i], g = pool.filter((x) => E.cards[x].group === c.group).sort((a, b) => run(b) - run(a));
  console.log(`${signed(r.v).padStart(6)}  ${`${c.name} ${c.val} ${c.group} ${c.hand}`.padEnd(32)} ${c.isPitcher ? `saves ${signed(c.runsR)} stam ${c.stamina}` : `vR ${signed(c.runsR)} vL ${signed(c.runsL)}`}${" ".repeat(3)} #${g.indexOf(r.i) + 1}/${g.length} ${c.group}  here ${c.here ? `${signed(c.here.runs)} in ${Math.round(c.here.n)}` : "none"}  ${r.use}  ${c.isPitcher ? (c.batR != null ? `bat ${signed(c.batR)}` : "") : Object.entries(c.pos).map(([p, x]) => p + x).join(" ")}${c.pos.C ? ` frame ${c.frame}` : ""}`);
}
if (pack.length && keep > 1) {
  let sets: number[][] = [];
  if (keep === 2) for (let a = 0; a < pack.length; a++) for (let b = a + 1; b < pack.length; b++) sets.push([pack[a], pack[b]]);
  else { const go = (from: number, cur: number[]) => { if (cur.length === keep) { sets.push(cur); return; } for (let k = from; k < pack.length; k++) go(k + 1, [...cur, pack[k]]); }; go(0, []); if (ends.length > 1 && sets.length > 120) sets = sets.sort((x, y) => y.reduce((s, i) => s + rows.find((r) => r.i === i)!.v, 0) - x.reduce((s, i) => s + rows.find((r) => r.i === i)!.v, 0)).slice(0, 120); }
  const scored = sets.map((s) => ({ s, w: worth(s) })).map((x) => ({ ...x, v: mean(x.w) })).sort((a, b) => b.v - a.v);
  for (const x of scored.slice(0, 6)) { const df = x.w.map((v, k) => v - scored[0].w[k]), m = mean(df), se = Math.sqrt(mean(df.map((v) => (v - m) ** 2)) / df.length); console.log(`${signed(x.v).padStart(6)}  ${x.s.map((i) => `${E.cards[i].name} ${E.cards[i].val}`).join(" + ")}${m ? `  (${signed(m)} ± ${se.toFixed(1)} vs the best)` : ""}`); }
}
if (process.argv.includes("--team")) { const p = teamPlan(E, team), n = (i: number) => (i < 0 ? "—" : `${E.cards[i].name} ${E.cards[i].val}`); console.log(E.lineup.map((s, k) => `${s}: ${n(p.R[k])} / ${n(p.L[k])}`).join("\n"), "\nSP", p.rotation.map(n).join(", "), "\nRP", p.pen.map(n).join(", "), "\nBN", p.bench.map(n).join(", ")); }
process.exit(0);
