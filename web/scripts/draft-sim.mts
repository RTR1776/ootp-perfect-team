/**
 * Whole drafts, dealt the way the game deals them, drafted by different rules on the same packs: which rule ends with the best team?
 *   draft-sim.mts --format 5ldeadball --n 12 --seed 1 [--m 40] [--rules old,greedy,live]
 * old = the live helper before 12-31, greedy = the card that adds most to the team as it stands, live = the live helper (the draft
 * finished --m times on dealt packs). 12-31: live over old +28 runs a team on the 5L (16 drafts), +31 ± 4 on Put it in the Books (15). A team is worth its plan's value (engine teamPlan), so this tests the choosing, not the card prices.
 */
import { loadDraft } from "@/lib/draft/load";
import { advise, dealChances, makeEngine, poolOf, quickGain, takenOf, teamPlan, type Engine } from "@/lib/draft/engine";
import type { Remaining } from "@/lib/draft/formats";
const val = (k: string) => { const i = process.argv.indexOf(`--${k}`); return i >= 0 ? process.argv[i + 1] : undefined; };
const d = (await loadDraft(val("format")!))!, f = d.format, E: Engine = makeEngine(d.cards, d.ctx), N = +(val("n") ?? 10), seed = +(val("seed") ?? 1), rules = (val("rules") ?? "old,greedy,live").split(",");
const rng = (a: number) => () => { a = (a + 0x6d2b79f5) | 0; let x = Math.imul(a ^ (a >>> 15), 1 | a); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
const screens = f.screens!, who = (i: number) => E.cards[i].player ?? E.cards[i].id;
const start = (f.seed ?? []).map((s) => E.byId.get(s.id)!).filter((i) => i != null);
const M = +(val("m") ?? 40);
const out: Record<string, number[]> = Object.fromEntries(rules.map((r) => [r, []]));
for (let t = 0; t < N; t++) {
  const R = rng(seed * 1009 + t);
  const packs = screens.map((s) => { const r = f.rounds.find((x) => x.key === s.round)!, pool = poolOf(E, r, r.groups, new Set()); if (r.pack !== "mixed") { const p = [...pool]; for (let k = p.length - 1; k > 0; k--) { const j = Math.floor(R() * (k + 1)); [p[k], p[j]] = [p[j], p[k]]; } return p.slice(0, f.packSize); }
    const w = dealChances(E, pool, f.packSize), pick: number[] = [], left = new Set(pool.keys()); while (pick.length < Math.min(f.packSize, pool.length)) { let tot = 0; for (const k of left) tot += w[k]; let x = R() * tot; for (const k of left) { x -= w[k]; if (x <= 0) { pick.push(pool[k]); left.delete(k); break; } } } return pick; });
  for (const rule of rules) {
    const team = [...start], rem: Remaining = Object.fromEntries(f.rounds.map((r) => [r.key, r.count]));
    screens.forEach((s, k) => { const round = f.rounds.find((x) => x.key === s.round)!; let pack = [...packs[k]];
      for (let g = 0; g < s.keep; g++) { const have = takenOf(E, team); pack = pack.filter((i) => !have.has(who(i))); if (!pack.length) break;
        const best = rule === "greedy" ? (() => { const p = teamPlan(E, team); return pack.map((i) => ({ i, g: quickGain(E, i, p) })).sort((a, b) => b.g - a.g)[0].i; })()
          : advise(E, { format: f, team, rem, round, pack, play: { packSize: f.packSize, screenSize: f.packSize, evenDeal: rule === "old", ...(rule === "live" ? { deals: M } : {}) } }).rows[0].idx;
        team.push(best); rem[s.round]--; } });
    out[rule].push(teamPlan(E, team).value);
  }
}
console.log(JSON.stringify(out)); process.exit(0);
