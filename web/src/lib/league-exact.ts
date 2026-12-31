/**
 * The best hitters for the league roster out of everyone owned (2026-12-31): which men, and both
 * lineups, solved as one integer program (HiGHS) instead of trying one swap at a time from the
 * roster he has. The runs are league-lineup.ts's own, a season at the league's left-hander share.
 */
import type { Highs } from "./roster-exact";

export interface LeagueBat {
  id: number;
  /** One card a player: his bref id, or anything that tells two players apart. */
  player: string;
  ratings: Record<string, number>;
}
export interface LeagueBatsOptions {
  /** Hitters carried. */
  size: number;
  /** Positions needing a second man, and the rating he needs there. */
  cover?: readonly string[];
  coverFloor?: number;
  /** Men the roster must carry. */
  keep?: Iterable<number>;
}

export function bestLeagueBats(
  highs: Highs, bats: readonly LeagueBat[], slots: readonly string[], lhp: number,
  cell: (id: number, slot: string, board: "vR" | "vL") => number, o: LeagueBatsOptions,
): { ids: number[]; runs: number } | null {
  const cover = o.cover ?? ["C", "1B", "2B", "3B", "SS", "CF"], floor = o.coverFloor ?? 60;
  const goal: string[] = [], rows: string[] = [], bins: string[] = [];
  const row = (xs: string[], rel: string, rhs: number) => { if (xs.length) rows.push(` r${rows.length}: ${xs.join("\n ")} ${rel} ${rhs}`); return xs.length > 0; };
  const at = new Map<string, string[]>();
  const on = (b: LeagueBat) => `o${b.id}`;
  for (const b of bats) {
    bins.push(on(b));
    for (const h of ["vR", "vL"] as const) {
      const mine: string[] = [];
      slots.forEach((s, i) => {
        const v = cell(b.id, s, h);
        if (!Number.isFinite(v)) return;
        const x = `${h}${i}_${b.id}`, w = (h === "vR" ? 1 - lhp : lhp) * v;
        bins.push(x); mine.push(x);
        goal.push(` ${w < 0 ? "-" : "+"} ${Math.abs(w).toFixed(5)} ${x}`);
        const k = `${h}${i}`; const l = at.get(k); if (l) l.push(`+ ${x}`); else at.set(k, [`+ ${x}`]);
      });
      if (mine.length) row([...mine.map((x) => `+ ${x}`), `- ${on(b)}`], "<=", 0);
    }
  }
  for (const h of ["vR", "vL"]) for (let i = 0; i < slots.length; i++) if (!row(at.get(`${h}${i}`) ?? [], "=", 1)) return null;
  row(bats.map((b) => `+ ${on(b)}`), "=", o.size);
  const by = new Map<string, LeagueBat[]>();
  for (const b of bats) { const l = by.get(b.player); if (l) l.push(b); else by.set(b.player, [b]); }
  for (const l of by.values()) if (l.length > 1) row(l.map((b) => `+ ${on(b)}`), "<=", 1);
  // Nobody for a position is no answer, not a rule to drop.
  for (const p of cover) if (!row(bats.filter((b) => (b.ratings[`Pos Rating ${p}`] ?? 0) >= floor).map((b) => `+ ${on(b)}`), ">=", 2)) return null;
  for (const id of o.keep ?? []) row([`+ o${id}`], "=", 1);
  const r = highs.solve(`Maximize\n obj:\n${goal.join("\n")}\nSubject To\n${rows.join("\n")}\nBinary\n ${bins.join("\n ")}\nEnd\n`, { output_flag: false, mip_rel_gap: 0, mip_abs_gap: 0.01, time_limit: 60 });
  if (!/optimal/i.test(r.Status)) return null;
  return { ids: bats.filter((b) => (r.Columns[on(b)]?.Primal ?? 0) > 0.5).map((b) => b.id), runs: r.ObjectiveValue };
}
