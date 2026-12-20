/**
 * Merry Fishmas pop-up: rank one round's 12-card pack, read off L.J.'s screenshot.
 *
 *   node --env-file=.env.local --import tsx scripts/fish-pack.mts \
 *     --picks "Emil Morales,Joe Tinker" --pack "Name,Name,…(12)" [--format merryfishmas]
 *
 * --picks: the cards drafted after the fixed ten, in order (names, or #cardId).
 * --pack:  the 12 cards on screen. Names resolve inside the round's tier pool; use #cardId when two match.
 * The round is the next screen after --picks. Prints the best keep-2 pair (second pick re-scored with the
 * first on the team), the full ranking, and where each card would play.
 */
import { loadDraft } from "@/lib/draft/load";
import { advise, makeEngine, poolOf, spotOf, takenOf, teamPlan, type Engine } from "@/lib/draft/engine";
import { playFor } from "@/lib/draft/prep";
import type { Remaining } from "@/lib/draft/formats";

const argv = process.argv.slice(2);
const val = (k: string) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : undefined; };
const list = (s?: string) => (s ?? "").split(",").map((x) => x.trim()).filter(Boolean);
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9#]/g, "");

const d = (await loadDraft(val("format") ?? "merryfishmas"))!;
const f = d.format, E: Engine = makeEngine(d.cards, d.ctx);
const play = playFor(f);
const seed = (f.seed ?? []).map((s) => E.byId.get(s.id)).filter((i): i is number => i != null);
const screens = f.screens!;

function resolve(name: string, pool: number[]): number {
  if (name.startsWith("#")) { const i = E.byId.get(Number(name.slice(1))); if (i == null) throw new Error(`no card ${name}`); return i; }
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
let t = [...team], left = [...pack], r: Remaining = { ...rem };
for (let k = 0; k < keep; k++) {
  const a = advise(E, { format: f, team: t, rem: r, round, pack: left, play });
  const plan = teamPlan(E, [...t, a.rows[0].idx]);
  console.log(`\npick ${k + 1}: ${tag(a.rows[0].idx)} → ${spotOf(E, plan, a.rows[0].idx) || "bench"}  (finished team ${a.rows[0].score.toFixed(1)})`);
  for (const row of a.rows) console.log(`   ${(row.delta >= 0 ? "+" : "") + row.delta.toFixed(1).padStart(5)}  ${tag(row.idx).padEnd(52)} ${row.use || "bench"}`);
  t = [...t, a.rows[0].idx]; left = left.filter((i) => i !== a.rows[0].idx); r = { ...r, [round.key]: r[round.key] - 1 };
}
process.exit(0);
