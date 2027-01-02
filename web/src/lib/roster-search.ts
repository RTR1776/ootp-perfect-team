/**
 * Since 2026-12-31 both buttons try the exact search first (runExact, roster-exact.ts), and the
 * climb described below is the fallback.
 *
 * The board search behind /build's Optimise and Search longer. It runs in a
 * Web Worker (optimize.worker.ts), so neither freezes the page and Stop works
 * in both: Optimise used to climb on the main thread, blocking it in 4–5 s
 * chunks for about 30 s with no way to stop it.
 *
 * STARTS. The board as it stands (holes filled from the greedy fill), the
 * greedy fill, then greedy fills under a rising value penalty λ, most
 * promising first so a time budget drops the long shots: λ 2 won on both
 * events measured 2026-09-26 (Negro Leagues Slots, Gold Rush). Distinct
 * rosters only: positions are re-solved inside the climb, so two starts with
 * the same cards are the same start. One climb stops at the first board no
 * one- or two-card move improves, and which board that is depends on where
 * it began (Negro Leagues Slots, 2026-09-26: from the greedy fill +39.5, from
 * a hand-built board +47.9).
 *
 * MODES.
 *   quick (Optimise)        up to 7 starts, each climbed once with the
 *                           narrow settings; no climb starts after the time
 *                           budget (45 s); then its 2 best boards polished
 *                           over the full pool (POLISH), even past the budget.
 *   deep  (Search longer)   up to 12 starts, each climbed under both
 *                           settings, then its 3 best polished. Several minutes.
 *
 * Wider is not simply better: the climb is steepest-ascent, so a different
 * candidate list takes a different path. On Saturday Bronze Cap (2026-09-26)
 * the full pool alone stopped at −21.8 and 300-per-slot at −21.1, where the
 * narrow setting reached −19.5 from the same start. Deep runs both settings
 * from a superset of quick's starts, so it can never do worse than Optimise.
 *
 * Prune width, measured on Gold Rush (3,321-card pool, 2026-09-17): greedy
 * 150.7 runs; top 30 per slot 170.1 in 16 s; top 60 173.8 in 14 s; top 120
 * 175.1 in 17 s; the full pool with 12 λ starts 179.4 in 4½ min. The width
 * barely moves the time (the pair search is bounded by aTop/bCheapest), so
 * 120 it is; the CLI stays the reference for a weekly event.
 *
 * Before each climb the best board so far is posted, so the page shows
 * progress and Stop keeps the best found. Everything arrives as plain data
 * (Maps as entry arrays) because functions and Maps are rebuilt here.
 */
import { BENCH_TIDY, optimizeRoster } from "./roster-optimize";
import { rosterObjective } from "./roster-objective";
import { solveRoster, type Highs } from "./roster-exact";
import { starterStaminaFloor, STAMINA_SLACK } from "./roster-audit";
import { bothRoles } from "./two-way";
import { EXACT_STEP } from "./search-step";
import { LJ_FLOOR } from "./pos-floor";
import { spendVariants } from "./card-copies";
import { fillOnce, fillRoster, isComplete, type FillCard, type FillResult, type FillShape, type FitMaps } from "./roster-fill";
import type { RosterRules } from "./roster-rules";

export const SETTINGS = [
  { candidateLimit: 120, aTop: 8, bCheapest: 10, maxPasses: 40, tag: "" },
  { candidateLimit: 300, aTop: 10, bCheapest: 12, maxPasses: 80, tag: ", wide" },
];
/**
 * POLISH. The narrow climbs stop where no move among each slot's top 120 helps;
 * a trade that needs a card outside that list (the cheap reliever that pays for
 * a bat under a tight cap) stays invisible. So the best boards found are climbed
 * once more over the full pool with the CLI's pair settings (env-roster, the
 * reference). From a board that is already good the full climb has few moves
 * left, so it is quick where a full climb from a cold start is not.
 * Measured 2026-09-30 on the CLI's inputs (env-roster --compare-search): see
 * Docs/Handoff 2026-09-30.md. Search longer's polish also gets the staff tier
 * (roster-optimize staffTier, 2026-11-07): the staff re-solved around a new arm,
 * as env-roster polishes its best boards. Optimise's does not: on Saturday Bronze
 * Cap, with the machine busy, it added 22 s to a 76 s search for 0.1 run.
 */
export const POLISH = { candidateLimit: undefined as number | undefined, aTop: 10, bCheapest: 12, maxPasses: 80, tag: ", full pool" };
export const QUICK = { maxStarts: 7, lambdas: [2, 8, 1, 4, 0.5], budgetMs: 45_000, polish: 2, staffTier: false };
export const DEEP = { maxStarts: 12, lambdas: [2, 1, 4, 0.5, 8, 3, 1.5, 6, 0.25, 0.75, 5], polish: 3, staffTier: true };

type Entries = [number, number][];
/** FitMaps as entry arrays, to cross postMessage. */
export interface PlainFits { fitR: Entries; fitL: Entries; atR: Record<string, Entries>; atL: Record<string, Entries> }

export const toPlainFits = (f: FitMaps): PlainFits => ({
  fitR: [...f.fitR], fitL: [...f.fitL],
  atR: Object.fromEntries(Object.entries(f.atR).map(([k, m]) => [k, [...m]])),
  atL: Object.fromEntries(Object.entries(f.atL).map(([k, m]) => [k, [...m]])),
});
export const fromPlainFits = (p: PlainFits): FitMaps => ({
  fitR: new Map(p.fitR), fitL: new Map(p.fitL),
  atR: Object.fromEntries(Object.entries(p.atR).map(([k, e]) => [k, new Map(e)])),
  atL: Object.fromEntries(Object.entries(p.atL).map(([k, e]) => [k, new Map(e)])),
});

/**
 * The ratings the objective reads besides the positions: stamina, the catcher's framing, the range
 * behind the staff's batted balls (challenger-v4 rangeRuns, contactProfile). Until 2026-12-31 only
 * Stamina crossed, so Optimise searched with every catcher's framing and every glove's range at 0
 * while the page scored its answer with them.
 */
const SCORED = new Set(["Stamina", "CatcherFrame", "Infield Range", "OF Range", "GB", "Stuff", "Stuff vL", "Stuff vR"]);

/**
 * Only what the fills, the rules and the search read: the owned copies, the
 * value, year and set, the role, and the ratings above. The page's cards
 * carry every rating and the projections; this keeps the copy to the worker
 * small (2,080 cards on Daily Open Slots).
 */
export function searchCard(c: FillCard): FillCard {
  const ratings: Record<string, number> = {};
  for (const k in c.ratings) if (k.startsWith("Pos Rating ") || SCORED.has(k)) ratings[k] = c.ratings[k];
  return {
    cardId: c.cardId, name: c.name, val: c.val, year: c.year, isPitcher: c.isPitcher, role: c.role, cardType: c.cardType ?? null,
    ratings, baseOwned: c.baseOwned, variantOwned: c.variantOwned, variant: c.variant, player: c.player ?? null,
  };
}

export interface SearchRequest {
  /** The event's run-environment year, for framing (fielding.ts framingRate). */
  challengerV4?: boolean;
  format?: string | null;
  shifts?: [number,number][];
  eraYear?: number | null;
  mode: "quick" | "deep";
  /** Quick mode: no climb starts after this many ms (the first always runs). Default QUICK.budgetMs. */
  budgetMs?: number;
  /** The board as it stands, on the shape's slots; holes are filled from the greedy fill. */
  board: FillResult;
  /** The pool the search may use: the chosen sets, no banned card. */
  pool: FillCard[];
  rules: RosterRules;
  shape: FillShape;
  fits: PlainFits;
  runsR: Entries;
  runsL: Entries;
  lhpShare: number;
  /** The series' measured starter / reliever weights (field-construction.ts); defaults when absent. */
  spWeight?: number;
  rpWeight?: number;
  /** The field's starters / relievers per team: the staff's innings are split over the arms carried (roster-objective). */
  fieldSp?: number | null;
  fieldRp?: number | null;
  gloveScale?: number;
  /** Catcher framing × this (calibration.ts teamWeights `frm`). */
  framingWeight?: number;
  /** The runs maps carry env-fit's staff-stamina term: pen slots take it back out (roster-objective staminaTerm). */
  staminaTerm?: boolean;
  /** Weight the pen's slots by leverage (roster-objective penLeverage); default true. */
  penLeverage?: boolean;
  /** Locked cards the pool holds: every board must carry them (1000 runs off each one missing). */
  locks: number[];
  minCatchers: number;
  /** Shortstops to carry (a backup SS); 0 turns it off. */
  minShortstops?: number;
  /** Pen arms with a long man's stamina to carry; 0 turns it off. */
  minLongMen?: number;
  /** A backup at every fielding position the pool can cover twice. */
  backups?: boolean;
}
export interface SearchBest { slots: FillResult; score: number; moves: number; from: string }
export interface SearchMessage {
  type: "progress" | "done";
  /** Climbs finished, and how many there are. */
  done: number;
  total: number;
  /** The best legal board so far; its score is the search's (with the must-carry penalty). */
  best: SearchBest | null;
  /** The climb about to run, e.g. "λ 2" or "your board, wide". */
  current?: string | null;
  /** Quick mode stopped starting climbs at its time budget. */
  cut?: boolean;
  /** The exact search proved `best` the best roster for these prices and rules. */
  proven?: boolean;
}

const shapeKeys = (s: FillShape) => [
  ...s.lineupPos.map((p) => `R:${p}`), ...s.lineupPos.map((p) => `L:${p}`), ...s.spKeys, ...s.rpKeys, ...s.benchKeys,
];

/** The distinct complete starts, in the order they are climbed. */
export function searchStarts(d: SearchRequest): { label: string; slots: FillResult }[] {
  const plan = d.mode === "quick" ? QUICK : DEEP;
  const locks = new Set(d.locks);
  const fits = fromPlainFits(d.fits);
  const greedy = fillRoster(d.pool, d.rules, d.shape, fits, locks).slots;
  // The search needs a complete board to score; fill the holes greedily first.
  const current: FillResult = {};
  for (const k of shapeKeys(d.shape)) { const id = d.board[k] ?? greedy[k]; if (id != null) current[k] = id; }
  const starts: { label: string; slots: FillResult }[] = [];
  const seen = new Set<string>();
  const add = (label: string, b: FillResult) => {
    if (starts.length >= plan.maxStarts || !isComplete(b, d.shape)) return;
    const key = [...new Set(Object.values(b))].sort((x, y) => x - y).join(",");
    if (seen.has(key)) return;
    seen.add(key);
    starts.push({ label, slots: b });
  };
  add("your board", current);
  add("the greedy fill", greedy);
  for (const lam of plan.lambdas) {
    if (starts.length >= plan.maxStarts) break;
    add(`λ ${lam}`, fillOnce(d.pool, d.rules, d.shape, fits, lam, locks));
  }
  return starts;
}

const objectiveOf = (d: SearchRequest, locks: ReadonlySet<number>, shape = d.shape) => rosterObjective(d.pool, {
  challengerV4: d.challengerV4, format: d.format, eraYear: d.eraYear, shape, runsR: new Map(d.runsR), runsL: new Map(d.runsL), lhpShare: d.lhpShare,
  spWeight: d.spWeight, rpWeight: d.rpWeight, fieldSp: d.fieldSp, fieldRp: d.fieldRp, gloveScale: d.gloveScale, framingWeight: d.framingWeight, staminaTerm: d.staminaTerm, penLeverage: d.penLeverage,
  mustIds: locks.size ? locks : undefined,
});

/** The board with variants in the room the cap still has (card-copies spendVariants): the same cards, so its rules stand. */
const withSpareVariants = (b: SearchBest, d: SearchRequest, objective: (s: FillResult) => number): SearchBest => {
  const slots = spendVariants(b.slots, d.pool, d.rules, objective);
  return slots === b.slots ? b : { ...b, slots, score: b.score + objective(slots) - objective(b.slots) };
};

/** Seconds a solve may take before the best board found so far is handed back. */
export const EXACT_SECONDS = { quick: 45, deep: 300 };

/**
 * The exact search (roster-exact.ts), tried before any climb: the best board there is, usually in
 * under half a minute. False when it can't answer (a board already using two two-way cards in both
 * roles, or rules no roster in the pool meets), and the climb below runs instead.
 */
export function runExact(d: SearchRequest, solver: Highs, post: (m: SearchMessage) => void): boolean {
  const locks = new Set(d.locks);
  const both = bothRoles(d.board);
  if (both.length > 1) return false;
  post({ type: "progress", done: 0, total: 1, best: null, current: EXACT_STEP });
  const obj = objectiveOf(d, locks);
  const common = { minDefShare: 0.6, posFloor: LJ_FLOOR, minCatchers: d.minCatchers, minShortstops: d.minShortstops ?? 0, minLongMen: d.minLongMen ?? 0, backups: d.backups ?? false };
  const r = solveRoster(solver, d.pool, d.rules, d.shape, obj, {
    ...common, keep: locks, dual: both[0], timeLimit: EXACT_SECONDS[d.mode],
    starterStamina: d.eraYear != null ? starterStaminaFloor(d.eraYear) - STAMINA_SLACK : undefined,
  });
  if (!r) return false;
  let best: SearchBest = { slots: r.slots, score: r.score, moves: 0, from: "exact" };
  const t = optimizeRoster(r.slots, d.pool, d.rules, d.shape, { objective: obj.objective, slotValue: obj.slotValue, ...common, keep: locks, maxPasses: 0, benchTidy: BENCH_TIDY });
  if (!t.startLegal) return false;
  if (t.legal && t.moves) best = { ...best, slots: t.slots, score: t.score, moves: t.moves };
  best = withSpareVariants(best, d, obj.objective);
  post({ type: "done", done: 1, total: 1, best, cut: !r.proven, proven: r.proven });
  return true;
}

/** Run the whole climb, posting progress before each start and "done" at the end. */

export function runSearch(d: SearchRequest, post: (m: SearchMessage) => void, now: () => number = () => performance.now()): void {
  const t0 = now();
  const quick = d.mode === "quick";
  const settings = quick ? SETTINGS.slice(0, 1) : SETTINGS;
  const budget = quick ? d.budgetMs ?? QUICK.budgetMs : Infinity;
  const locks = new Set(d.locks);
  const starts = searchStarts(d);
  const obj = objectiveOf(d, locks);
  const plan = quick ? QUICK : DEEP;
  const total = starts.length * settings.length + plan.polish;
  let best: SearchBest | null = null;
  let done = 0;
  let cut = false;
  const found: SearchBest[] = [];
  const climb = (slots: FillResult, cfg: { candidateLimit?: number; aTop: number; bCheapest: number; maxPasses: number; staffTier?: boolean }, from: string) => {
    const r = optimizeRoster(slots, d.pool, d.rules, d.shape, {
      objective: obj.objective, slotValue: obj.slotValue, minDefShare: 0.6, posFloor: LJ_FLOOR,
      pairMoves: { aTop: cfg.aTop, bCheapest: cfg.bCheapest, rank: obj.rank }, maxPasses: cfg.maxPasses,
      shifts: d.shifts ? new Map(d.shifts) : undefined, candidateLimit: cfg.candidateLimit, keep: locks, minCatchers: d.minCatchers, minShortstops: d.minShortstops ?? 0, minLongMen: d.minLongMen ?? 0, backups: d.backups ?? false,
      // The cap tier rides with the staff tier: Search longer's polish, not Optimise (roster-optimize capTier).
      staffTier: cfg.staffTier, capTier: cfg.staffTier,
    });
    // Only boards that pass every rule compete.
    if (r.legal) {
      const b = { slots: r.slots, score: r.score, moves: r.moves, from };
      found.push(b);
      if (!best || r.score > best.score + 1e-9) best = b;
    }
    done++;
  };
  climbs: for (const st of starts) {
    for (const cfg of settings) {
      if (done > 0 && now() - t0 > budget) { cut = true; break climbs; }
      post({ type: "progress", done, total, best, current: st.label + cfg.tag });
      climb(st.slots, cfg, st.label + cfg.tag);
    }
  }
  // The best distinct boards, polished over the full pool (quick: its one best, even past the budget).
  const seen = new Set<string>();
  const top = found.sort((a, b) => b.score - a.score).filter((b) => {
    const k = [...new Set(Object.values(b.slots))].sort((x, y) => x - y).join(",");
    return seen.has(k) ? false : (seen.add(k), true);
  }).slice(0, plan.polish);
  for (const b of top) {
    post({ type: "progress", done, total, best, current: b.from + POLISH.tag });
    climb(b.slots, { ...POLISH, staffTier: plan.staffTier }, b.from + POLISH.tag);
  }
  // The last bench seats are ties: settle them on who would do most as a starter (roster-optimize benchTidy).
  if (best) {
    const b: SearchBest = best;
    const r = optimizeRoster(b.slots, d.pool, d.rules, d.shape, {
      objective: obj.objective, slotValue: obj.slotValue, minDefShare: 0.6, posFloor: LJ_FLOOR, keep: locks, maxPasses: 0, benchTidy: BENCH_TIDY,
      minCatchers: d.minCatchers, minShortstops: d.minShortstops ?? 0, minLongMen: d.minLongMen ?? 0, backups: d.backups ?? false,
    });
    if (r.legal && r.moves) best = { ...b, slots: r.slots, score: r.score, moves: b.moves + r.moves };
  }
  if (best) best = withSpareVariants(best, d, obj.objective);
  // Fewer distinct boards than planned polishes: the count ends where the work did.
  post({ type: "done", done, total: done, best, cut });
}
