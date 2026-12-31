/**
 * The best league team from a set of cards: the hitters and both lineups solved together
 * (league-exact.ts), then the staff (league-arms.ts staffSolve). Behind "Best team I own" on
 * /league-card and scripts/league-exact.mts, so the page and the script can't disagree.
 */
import { bestLeagueBats } from "./league-exact";
import type { Highs } from "./roster-exact";
import { staffSolve, type Staff, type StaffArm, type StaffLocks } from "./league-arms";

export interface BestArm { player: string; arm: StaffArm }
export interface BestTeamInput {
  bats: readonly { id: number; player: string; ratings: Record<string, number> }[];
  lineups: { slots: readonly string[]; lhp: number; cell: (id: number, slot: string, board: "vR" | "vL") => number };
  batCount: number;
  /** Hitters who stay whatever they score (his locks). */
  keepBats?: Iterable<number>;
  arms: readonly BestArm[];
  armCount: number;
  ip: { sp: number; rp: number };
  armLocks?: StaffLocks;
}

/** One card a player: the one he locked, else the player's best. */
export function oneCardEach(arms: readonly BestArm[], locks: StaffLocks = {}): StaffArm[] {
  const locked = new Set([...(locks.SP ?? []), ...(locks.RP ?? [])]);
  const worth = (a: StaffArm) => (locked.has(a.entry) ? Infinity : Math.max(a.sp ?? -Infinity, a.rp ?? -Infinity));
  const by = new Map<string, StaffArm>();
  for (const { player, arm } of arms) {
    const had = by.get(player);
    if (!had || worth(arm) > worth(had)) by.set(player, arm);
  }
  return [...by.values()];
}

export function bestLeagueTeam(highs: Highs, o: BestTeamInput): { bats: { ids: number[]; runs: number } | null; staff: Staff | null } {
  const bats = bestLeagueBats(highs, o.bats, o.lineups.slots, o.lineups.lhp, o.lineups.cell, { size: o.batCount, keep: o.keepBats });
  // A player bats or pitches, not both: his other card is off the list.
  const taken = new Set(bats?.ids.map((id) => o.bats.find((b) => b.id === id)!.player));
  const arms = oneCardEach(o.arms.filter((a) => !taken.has(a.player)), o.armLocks);
  return { bats, staff: o.armCount && arms.length ? staffSolve(arms, o.ip, o.armLocks, o.armCount) : null };
}
