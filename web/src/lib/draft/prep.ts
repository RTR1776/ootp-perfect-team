/**
 * Draft prep for a pop-up (Merry Fishmas, Jelly of the Month): before the
 * draft, what the fixed cards already cover, how much is left at each
 * position in each tier the rounds deal, and each round's board along the
 * expected path. Pure; the /draft/prep page and scripts run the same code.
 *
 * Nothing here is new scoring. Every number is engine.ts's:
 * - a card's gain is quickGain against the seeded team (what it adds over the
 *   man it displaces, glove and both boards in), so a filled position prices
 *   low and an open one high;
 * - a board row's score is advise's: what the card adds to the finished team,
 *   the rounds left dealt and drafted many times. That is where scarcity
 *   lives: a 3B taken in Gold is scored against the Silver, Bronze and Iron
 *   3B the rounds after bring.
 * What this adds is the table that shows it (scarcity) and the path.
 */
import { ALL_GROUPS, allRounds, pricedPack, type DraftFormat, type DraftGroup, type Remaining } from "@/lib/draft/formats";
import { TIER_ORDER } from "@/lib/tiers";
import { advise, DEALS, projectedFinish, poolOf, quickGain, spotOf, takenOf, teamPlan, type Candidate, type Engine, type PlayOptions } from "@/lib/draft/engine";

export interface ScarcityCell {
  /** Cards of this position in the tier's pool (players not on the team). */
  n: number;
  /** Chance a 12-card mixed pack shows at least one. */
  pShow: number;
  /** Best, 3rd- and 8th-best at the position itself: runs over the event's replacement there (glove, both boards); an arm's rotation or pen value. */
  top: number;
  third: number;
  eighth: number;
  /** Best gain to the seeded team (quickGain): low where the ten fixed cards already cover him. */
  gain: number;
  best: number | null;
}

export interface PrepRound {
  /** The game's round number. */
  no: number;
  key: string;
  label: string;
  keep: number;
  /** The expected picks of the rounds before it, on the team this board is read against. */
  before: number[];
  rows: Candidate[];
  /** The two picks this round is expected to give along the path. */
  expected: number[];
}

export interface Prep {
  seed: number[];
  seedSpots: string[];
  seedValue: number;
  finish: { value: number; team: number[]; expected: { idx: number; round: string; ev: number }[] };
  groups: DraftGroup[];
  tiers: { key: string; label: string }[];
  /** scarcity[group][roundKey]. */
  scarcity: Record<string, Record<string, ScarcityCell>>;
  rounds: PrepRound[];
  ms: number;
}

/** P(at least one of k marked cards in a pack of n from P), drawn without replacement. */
export function pShow(P: number, k: number, n: number): number {
  if (k <= 0 || P <= 0) return 0;
  if (n >= P || P - k < n) return 1;
  let none = 1;
  for (let j = 0; j < n; j++) none *= (P - k - j) / (P - j);
  return 1 - none;
}

/** A bat at one lineup slot over the event's replacement there, both boards; 0 where he can't play it. */
export function atSlot(E: Engine, i: number, slot: string): number {
  const k = E.lineup.indexOf(slot);
  if (k < 0 || E.cards[i].isPitcher) return 0;
  const r = E.cR[i][k], l = E.cL[i][k];
  return Number.isNaN(r) || Number.isNaN(l) ? 0 : (1 - E.ctx.lhp) * r + E.ctx.lhp * l;
}

/** A card at its listed position over the event's replacement there; an SP in the rotation, an RP in the pen. */
export function ownValue(E: Engine, i: number): number {
  const c = E.cards[i];
  if (c.isPitcher) return c.role === "SP" && E.rotKey[i] > 0 ? E.rotKey[i] : E.ctx.rpW * E.penC[i];
  return atSlot(E, i, c.group === "DH" && !E.ctx.dh ? "1B" : c.group);
}

export function playFor(f: DraftFormat, screenSize = f.packSize): PlayOptions {
  return { packSize: pricedPack(screenSize, f.keep ?? 1), screenSize: f.screens ? screenSize : undefined, deals: DEALS };
}

export function draftPrep(E: Engine, f: DraftFormat, opts: { rowsPerRound?: number; screenSize?: number } = {}): Prep {
  const t0 = Date.now();
  const play = playFor(f, opts.screenSize);
  const seed = (f.seed ?? []).map((s) => E.byId.get(s.id)).filter((i): i is number => i != null);
  const plan = teamPlan(E, seed);
  const taken = takenOf(E, seed);
  const rem0 = allRounds(f);
  const finish = projectedFinish(E, f, seed, rem0, play);

  const groups = ALL_GROUPS.filter((g) => g !== "DH" || E.ctx.dh);
  const scarcity: Prep["scarcity"] = {};
  for (const r of f.rounds) {
    const pool = poolOf(E, r, r.groups, taken);
    const P = pool.length;
    for (const g of groups) {
      // With a DH any bat can take it: that row is every bat's runs at DH, not the few cards listed there.
      const anyBat = g === "DH" && E.ctx.dh;
      const mine = pool.filter((i) => (anyBat ? !E.cards[i].isPitcher : E.cards[i].group === g));
      const own = mine.map((i) => ({ i, v: anyBat ? atSlot(E, i, "DH") : ownValue(E, i) })).sort((a, b) => b.v - a.v);
      const gain = mine.reduce((m, i) => Math.max(m, quickGain(E, i, plan)), 0);
      (scarcity[g] ??= {})[r.key] = {
        n: mine.length, pShow: pShow(P, mine.length, f.packSize),
        top: own[0]?.v ?? 0, third: own[2]?.v ?? 0, eighth: own[7]?.v ?? 0, gain, best: own[0]?.i ?? null,
      };
    }
  }

  // Each round's board along the expected path: the picks before it are the play-out's stand-ins.
  const rounds: PrepRound[] = [];
  const screens = f.screens ?? f.rounds.flatMap((r) => Array.from({ length: r.count }, () => ({ round: r.key, keep: 1 })));
  let pathAt = 0;
  const rem: Remaining = { ...rem0 };
  for (const [k, sc] of screens.entries()) {
    const round = f.rounds.find((r) => r.key === sc.round);
    if (!round) continue;
    const before = finish.expected.slice(0, pathAt).map((e) => e.idx);
    const a = advise(E, { format: f, team: [...seed, ...before], rem: { ...rem }, round, play, exactCount: opts.rowsPerRound ?? 24 });
    rounds.push({
      no: k + (f.firstRound ?? 1), key: round.key, label: round.label, keep: sc.keep, before,
      rows: a.rows.filter((r) => r.exact).slice(0, opts.rowsPerRound ?? 24),
      expected: finish.expected.slice(pathAt, pathAt + sc.keep).map((e) => e.idx),
    });
    pathAt += sc.keep;
    rem[round.key] = Math.max(0, (rem[round.key] ?? 0) - sc.keep);
  }

  return {
    seed, seedSpots: seed.map((i) => spotOf(E, plan, i)), seedValue: plan.value,
    finish: { value: finish.value, team: finish.team, expected: finish.expected },
    groups, tiers: [...f.rounds].sort((a, b) => TIER_ORDER[a.tier] - TIER_ORDER[b.tier]).map((r) => ({ key: r.key, label: r.label })), scarcity, rounds, ms: Date.now() - t0,
  };
}
