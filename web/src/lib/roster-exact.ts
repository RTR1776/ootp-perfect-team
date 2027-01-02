/**
 * The exact roster search (2026-12-31). The whole build (who is on the roster, both boards, the
 * rotation, the pen, the bench, under every rule the climb enforces) written as one integer
 * program and solved by HiGHS, which returns the best roster there is and a bound that says so.
 *
 * Why: the climb (roster-optimize.ts) tries one or two cards at a time from a handful of starts.
 * It took 18-22 minutes an event and still stopped short of the best board, by an amount nobody
 * could see. Everything roster-objective.ts scores is a sum over slots, except the range fit
 * between the staff's batted balls and the lineup's gloves (a product, worth about a run in all).
 * That one is written as its tangent at the last answer and solved again until the answer stays put.
 */
import {
  BACKUP_PENALTY, backupPositions, candidatesFor, groupOf, type BackupPosition,
} from "./roster-optimize";
import { posFloorAt, type PosFloor } from "./pos-floor";
import type { FillCard, FillResult, FillShape } from "./roster-fill";
import { LONG_MAN_STAMINA } from "./roster-audit";
import { tierCode, TIER_ORDER, type RosterRules } from "./roster-rules";
import { otherFormId, unitOf } from "./two-way";
import type { RosterObjective } from "./roster-objective";

/** What roster-exact needs of HiGHS: `solve` on an LP-format model. */
export interface Highs {
  solve: (lp: string, options?: Record<string, unknown>) => {
    Status: string; ObjectiveValue: number; Columns: Record<string, { Primal?: number; Dual?: number }>;
  };
}

export interface ExactOptions {
  minDefShare?: number;
  posFloor?: PosFloor;
  minCatchers?: number;
  minShortstops?: number;
  minLongMen?: number;
  backups?: boolean;
  /** Cards the roster must carry. */
  keep?: Iterable<number>;
  /** A two-way card's bat id: he holds a rotation or pen spot and a lineup or bench spot as one card. */
  dual?: number;
  /** The stamina a starter needs (the era's floor less its slack); arms under it only relieve while enough others clear it. */
  starterStamina?: number;
  /** A score to beat: a board already short of it by more than the range fit could move is not solved again. */
  beat?: number;
  /** Runs the answer may be short of the best there is (default 0.2). */
  gap?: number;
  /** Seconds for one solve; past it the best board found comes back with `proven` false. */
  timeLimit?: number;
  log?: (s: string) => void;
}

export interface ExactResult {
  slots: FillResult;
  /** The climb's own score: the objective less BACKUP_PENALTY for each missing backup and long man. */
  score: number;
  /** Solved to `gap`, and the board scores what the program said; false when the time ran out or it fell short. */
  proven: boolean;
  solves: number;
  ms: number;
}

/** Runs a card may cost, by the fractional solution's prices, and still be tried in the first whole solve. */
const REACH = 4;
/** How far under him the bench can be and still be told apart as a two-way starter's stand-in, in slot runs. */
const SUB_REACH = 80;
/** Runs the program may overstate the board it chose by and still count as proven (the range fit's straight lines). */
const PROGRAM_SLACK = 0.5;
/** The most the range fit is taken to move a board between one tangent and the next. */
const RANGE_SLACK = 2;
/** Where no card clears a position's floor, how far under the best glove there the search may go. */
const FLOOR_SLACK = 5;
const glove = (c: FillCard, p: string) => c.ratings[`Pos Rating ${p}`] ?? 0;

/**
 * Drop cards that can never be on the best roster: `need` others beat them everywhere at no more
 * cost. `better(a, b)` says a is at least as good as b in every slot b can hold, under every rule.
 */
function prune<T extends { card: FillCard; unit: number }>(list: T[], need: number, better: (a: T, b: T) => boolean): T[] {
  return list.filter((b) => {
    const seen = new Set<string | number>();
    for (const a of list) {
      if (a === b || a.unit === b.unit || !better(a, b)) continue;
      seen.add(a.card.player ?? a.unit);
      if (seen.size >= need) return false;
    }
    return true;
  });
}

export function solveRoster(
  highs: Highs, pool: readonly FillCard[], rules: RosterRules, shape: FillShape, obj: RosterObjective, o: ExactOptions = {},
): ExactResult | null {
  const t0 = Date.now();
  const rx = rules.restrictions;
  const { slotValue, terms } = obj;
  const byId = new Map(pool.map((c) => [c.cardId, c]));
  const keep = new Set(o.keep ?? []);
  const variantLimit = rx?.variantsAllowed === false ? 0 : rx?.variantCap ?? null;
  const cap = rx?.teamCap ?? null, slotRule = rx?.slots ?? null;
  const tierAt = (c: FillCard) => TIER_ORDER.indexOf(tierCode(c.val ?? 0));
  /** a costs no more than b under every rule that rations cards. */
  const noDearer = (a: FillCard, b: FillCard) => (cap == null || (a.val ?? 0) <= (b.val ?? 0))
    && (slotRule == null || tierAt(a) <= tierAt(b)) && (variantLimit == null || !a.variant || !!b.variant);
  const dualArm = o.dual != null ? otherFormId(o.dual) : null;
  // A kept card may be carried in either copy (card-copies: the negative id is his other one).
  const pinned = (id: number) => keep.has(id) || keep.has(-id) || id === o.dual || id === dualArm;

  /* ------------------------------------------------------------- the arms */
  const staffKeys = [...shape.spKeys, ...shape.rpKeys];
  const candidates = (k: string) => {
    let list = candidatesFor(k, pool, rules, o.minDefShare ?? 0, o.posFloor);
    const pos = k.slice(2);
    if (k.startsWith("R:") && !list.length) {
      // Nobody in the pool clears the floor there (no SS 85 among Live Iron cards): the best gloves there are.
      const any = candidatesFor(k, pool, rules, o.minDefShare ?? 0);
      const top = Math.max(0, ...any.map((c) => glove(c, pos)));
      list = any.filter((c) => glove(c, pos) >= top - FLOOR_SLACK);
      if (list.length) o.log?.(`exact: no card clears the floor at ${pos}; taking ${pos} ${top - FLOOR_SLACK} and up`);
    }
    if (/^SP\d/.test(k) && o.starterStamina) {
      const deep = list.filter((c) => (c.ratings.Stamina ?? 0) >= o.starterStamina!);
      if (new Set(deep.map((c) => c.player ?? unitOf(c.cardId))).size >= shape.spKeys.length) list = deep;
    }
    return new Set(list.map((c) => c.cardId));
  };
  const eligible = new Map([...shape.lineupPos.map((p) => `R:${p}`), ...staffKeys, "BN1"].map((k) => [k, candidates(k)]));
  const mayPlay = (k: string, id: number) => eligible.get(k.startsWith("L:") ? `R:${k.slice(2)}` : k.startsWith("BN") ? "BN1" : k)?.has(id) ?? false;
  type Arm = { card: FillCard; unit: number; v: number[]; long: boolean };
  let arms: Arm[] = pool.filter((c) => c.isPitcher && staffKeys.some((k) => mayPlay(k, c.cardId))).map((c) => ({
    card: c, unit: unitOf(c.cardId), v: staffKeys.map((k) => (mayPlay(k, c.cardId) ? slotValue(k, c.cardId) : -Infinity)), long: (c.ratings.Stamina ?? 0) >= LONG_MAN_STAMINA,
  }));
  const allArms = arms.length;
  // The range fit moves an arm by a few tenths, so an arm is only dropped behind men clearly better than him.
  const EDGE = 0.3;
  arms = prune(arms, staffKeys.length + (o.dual != null ? 1 : 0), (a, b) => (a.long || !b.long) && noDearer(a.card, b.card) && b.v.every((x, i) => a.v[i] >= x + (x > -Infinity ? EDGE : 0)))
    .concat(arms.filter((a) => pinned(a.card.cardId))).filter((a, i, l) => l.indexOf(a) === i);

  /* ----------------------------------------------------------- the hitters */
  const backupPos = o.backups ? backupPositions(pool, rules, o.posFloor) : [];
  const R = shape.lineupPos.map((p) => `R:${p}`), L = shape.lineupPos.map((p) => `L:${p}`);
  const benchKey = shape.benchKeys[0];
  type Bat = { card: FillCard; unit: number; v: number[]; g: number[] };
  const cFloor = Math.max(1, posFloorAt(o.posFloor, "C")), ssFloor = Math.max(1, posFloorAt(o.posFloor, "SS"));
  let bats: Bat[] = pool.filter((c) => !c.isPitcher && mayPlay("BN1", c.cardId)).map((c) => ({
    card: c, unit: unitOf(c.cardId),
    v: [...[...R, ...L].map((k) => (mayPlay(k, c.cardId) ? slotValue(k, c.cardId) : -Infinity)), benchKey ? slotValue(benchKey, c.cardId) : 0, slotValue("L:BN", c.cardId)],
    // What the rules and the roster-wide terms see of him: his backup spots, the catcher's rest days, the bench's innings in the field.
    g: [...backupPos.map((b) => (glove(c, b.pos) >= b.floor ? 1 : 0)), glove(c, "C") >= cFloor ? 1 : 0, glove(c, "SS") >= ssFloor ? 1 : 0,
      ...(terms.restShare > 0 ? [terms.rest(c.cardId)?.ok ? 1 : 0, terms.rest(c.cardId)?.R ?? 0, terms.rest(c.cardId)?.L ?? 0] : []),
      ...(terms.coverShare > 0 ? [...(terms.cover(c.cardId) ?? [])] : [])],
  }));
  const allBats = bats.length;
  bats = prune(bats, shape.bats, (a, b) => noDearer(a.card, b.card) && b.v.every((x, i) => a.v[i] >= x + (x > -Infinity ? EDGE * 0.1 : 0)) && b.g.every((x, i) => a.g[i] >= x))
    .concat(bats.filter((b) => pinned(b.card.cardId))).filter((b, i, l) => l.indexOf(b) === i);

  /* -------------------------------------------------------- the program */
  const nm = (() => { let n = 0; return () => `v${n++}`; })();
  const slotVar = new Map<string, Map<number, string>>();
  const coef = new Map<string, number>();
  const bins: string[] = [];
  const rows: { xs: [number, string][]; rel: string; rhs: number }[] = [];
  const conts: string[] = [];
  const row = (xs: [number, string][], rel: "<=" | ">=" | "=", rhs: number) => {
    if (!xs.length) return rel === "<=" || (rel === "=" && rhs === 0) || (rel === ">=" && rhs <= 0);
    rows.push({ xs, rel, rhs });
    return true;
  };
  const cont = (value: number) => { const x = nm(); coef.set(x, value); conts.push(x); return x; };
  const put = (key: string, id: number, value: number) => {
    const x = nm();
    coef.set(x, value); bins.push(x);
    let m = slotVar.get(key);
    if (!m) slotVar.set(key, (m = new Map()));
    m.set(id, x);
  };
  /** The bench is one key for the solver: its seats are worth the same. */
  const BENCH = "BN";
  for (const b of bats) {
    const id = b.card.cardId, sitsL = slotValue("L:BN", id);
    // On the roster means on the R board or the bench; the men who sit against left-handers are paid for it, starters there are not.
    for (const k of R) if (mayPlay(k, id)) put(k, id, slotValue(k, id) + sitsL);
    if (benchKey) put(BENCH, id, slotValue(benchKey, id) + sitsL);
    for (const k of L) if (mayPlay(k, id)) put(k, id, slotValue(k, id) - sitsL);
  }
  for (const a of arms) staffKeys.forEach((k, i) => { if (a.v[i] > -Infinity) put(k, a.card.cardId, a.v[i]); });

  let feasible = true;
  const all = (k: string) => [...(slotVar.get(k)?.values() ?? [])].map((x) => [1, x] as [number, string]);
  for (const k of [...R, ...L, ...staffKeys]) feasible &&= row(all(k), "=", 1);
  if (shape.benchKeys.length) feasible &&= row(all(BENCH), "=", shape.benchKeys.length);
  const at = (k: string, id: number) => slotVar.get(k)?.get(id);
  /** The terms that sum to 1 when the card is on the roster. */
  const on = (id: number, sign = 1): [number, string][] => [...R, BENCH, ...staffKeys].map((k) => at(k, id)).filter((x): x is string => x != null).map((x) => [sign, x]);
  const inField = (h: "R" | "L", id: number, sign = 1, dh = false): [number, string][] => (h === "R" ? R : L).filter((k) => dh || !k.endsWith(":DH")).map((k) => at(k, id)).filter((x): x is string => x != null).map((x) => [sign, x]);
  for (const b of bats) row([...inField("L", b.card.cardId, 1, true), ...on(b.card.cardId, -1)], "<=", 0);

  // One card a slot group, one card a player; a two-way card's two forms are one card only when `dual` says so.
  const groups = new Map<string, number[]>();
  for (const x of [...bats, ...arms]) {
    const g = x.card.player ?? `#${x.unit}`;
    const l = groups.get(g);
    if (l) l.push(x.card.cardId); else groups.set(g, [x.card.cardId]);
  }
  for (const ids of groups.values()) {
    const rest = ids.filter((id) => id !== dualArm);
    row(rest.flatMap((id) => on(id)), "<=", 1);
  }
  if (o.dual != null) {
    if (!byId.has(o.dual) || dualArm == null || !byId.has(dualArm)) return null;
    row(on(o.dual), "=", 1);
    feasible &&= row(on(dualArm), "=", 1);
    // A reliever only sits on the bench (two-way dualUseOk); a starter may hold a lineup spot too.
    const pen = shape.rpKeys.map((k) => at(k, dualArm)).filter((x): x is string => x != null).map((x) => [1, x] as [number, string]);
    for (const h of ["R", "L"] as const) row([...pen, ...inField(h, o.dual, 1, true)], "<=", 1);
  }
  for (const id of keep) feasible &&= row([...on(id), ...on(-id)], ">=", 1);
  // What a card costs: a two-way card in both roles pays once, for his bat.
  const paying = [...bats, ...arms].filter((x) => x.card.cardId !== dualArm);
  if (cap != null) row(paying.flatMap((x) => on(x.card.cardId, x.card.val ?? 0)), "<=", cap);
  if (variantLimit != null) feasible &&= row(paying.filter((x) => x.card.variant).flatMap((x) => on(x.card.cardId)), "<=", variantLimit);
  if (slotRule) {
    let room = 0;
    for (let t = TIER_ORDER.length - 1; t >= 0; t--) {
      room += slotRule[TIER_ORDER[t]] ?? 0;
      row(paying.filter((x) => tierAt(x.card) >= t).flatMap((x) => on(x.card.cardId)), "<=", room);
    }
  }
  const hitters = bats.filter((b) => b.card.cardId !== dualArm);
  const supply = (ok: (c: FillCard) => boolean) => new Set(hitters.filter((b) => ok(b.card)).map((b) => b.card.player ?? b.unit)).size;
  const count = (want: number, ok: (c: FillCard) => boolean) => {
    const n = Math.min(want, supply(ok));
    if (n > 0) row(hitters.filter((b) => ok(b.card)).flatMap((b) => on(b.card.cardId)), ">=", n);
  };
  count(o.minCatchers ?? 0, (c) => glove(c, "C") >= cFloor);
  count(o.minShortstops ?? 0, (c) => glove(c, "SS") >= ssFloor);
  // Long men and backups are a penalty each, as in the climb.
  if (o.minLongMen) {
    const short = Array.from({ length: o.minLongMen }, () => cont(-BACKUP_PENALTY));
    row([...arms.filter((a) => a.long).flatMap((a) => shape.rpKeys.map((k) => at(k, a.card.cardId)).filter((x): x is string => x != null).map((x) => [1, x] as [number, string])), ...short.map((x) => [1, x] as [number, string])], ">=", o.minLongMen);
  }
  const plays = (c: FillCard, b: BackupPosition) => glove(c, b.pos) >= b.floor;
  const FIELD = shape.lineupPos.filter((p) => p !== "DH");
  for (const h of ["R", "L"] as const) for (const b of backupPos) {
    const xs: [number, string][] = [[1, cont(-BACKUP_PENALTY)]];
    for (const c of hitters) if (plays(c.card, b)) xs.push(...on(c.card.cardId), ...inField(h, c.card.cardId, -1));
    // A starter covers too when the DH can take his spot (backupHitters).
    if (shape.lineupPos.includes("DH")) for (const s of FIELD) {
      const own = backupPos.find((x) => x.pos === s);
      if (s === b.pos || !own) continue;
      const slide = cont(0);
      row([[1, slide], ...hitters.filter((c) => plays(c.card, b)).map((c) => at(`${h}:${s}`, c.card.cardId)).filter((x): x is string => x != null).map((x) => [-1, x] as [number, string])], "<=", 0);
      row([[1, slide], ...hitters.filter((c) => plays(c.card, own)).map((c) => at(`${h}:DH`, c.card.cardId)).filter((x): x is string => x != null).map((x) => [-1, x] as [number, string])], "<=", 0);
      xs.push([1, slide]);
    }
    row(xs, ">=", 1);
  }
  // The catcher's rest days: that share of the C slot goes to the best catcher off the board's lineup.
  if (terms.restShare > 0) for (const h of ["R", "L"] as const) {
    for (const [id, x] of slotVar.get(`${h}:C`) ?? []) coef.set(x, coef.get(x)! - terms.restShare * slotValue(`${h}:C`, id));
    let none = Infinity;
    const xs: [number, string][] = [];
    for (const b of hitters) {
      const id = b.card.cardId, e = terms.rest(id);
      if (!e) continue;
      none = Math.min(none, e[h]);
      if (!e.ok) continue;
      const y = cont(terms.restShare * e[h]);
      row([[1, y], ...on(id, -1), ...inField(h, id, 1, true)], "<=", 0);
      xs.push([1, y]);
    }
    // Nobody who can catch is off the lineup: priced at the worst man there, catchers included, so the search never
    // plans on it and never takes it over a poor backup catcher he does carry.
    if (Number.isFinite(none)) xs.push([1, cont(terms.restShare * none)]);
    row(xs, "=", 1);
  }
  // The bench's innings in the field: each position's share to the best glove among the men not in the field.
  // Written as what he adds over the worst glove in play there, so the rest is a constant.
  let constant = 0;
  if (terms.coverShare > 0) for (const h of ["R", "L"] as const) {
    const w = (h === "R" ? 1 - terms.lhp : terms.lhp) * terms.coverShare;
    terms.coverPos.forEach((_, i) => {
      const xs: [number, string][] = [];
      let worst = Infinity;
      for (const b of hitters) worst = Math.min(worst, terms.cover(b.card.cardId)?.[i] ?? Infinity);
      for (const b of hitters) {
        const id = b.card.cardId, g = terms.cover(id)?.[i];
        if (g == null || g <= worst) continue;
        const z = cont(w * (g - worst));
        row([[1, z], ...on(id, -1), ...inField(h, id)], "<=", 0);
        xs.push([1, z]);
      }
      row(xs, "<=", 1);
      if (Number.isFinite(worst)) constant += w * worst;
    });
  }
  /*
   * With no DH, a two-way starter is off his spot on the days he pitches (roster-objective dualCorrection):
   * his starts' share of that slot goes from him to the best man on the bench. Slots that start equally often
   * are taken together. With a DH he bats for himself and the cost is small: left out here, and caught below,
   * where a board that scores short of the program isn't called proven.
   */
  if (o.dual != null && dualArm != null && terms.noDh) {
    const byShare = new Map<number, [number, string][]>();
    for (const k of shape.spKeys) {
      const x = at(k, dualArm), share = terms.starts(k);
      if (x == null) continue;
      const l = byShare.get(share);
      if (l) l.push([1, x]); else byShare.set(share, [[1, x]]);
    }
    for (const h of ["R", "L"] as const) for (const p of shape.lineupPos) {
      const key = `${h}:${p}`, his = at(key, o.dual);
      if (his == null) continue;
      const mine = slotValue(key, o.dual);
      const subs = hitters.filter((b) => b.card.cardId !== o.dual).map((b) => ({ x: at(BENCH, b.card.cardId), v: slotValue(key, b.card.cardId) })).filter((b): b is { x: string; v: number } => b.x != null && Number.isFinite(b.v) && b.v > mine - SUB_REACH);
      for (const [share, starts] of byShare) {
        const both = cont(-share * mine);
        row([[1, both], ...starts.map(([a, x]) => [-a, x] as [number, string])], "<=", 0);
        row([[1, both], [-1, his]], "<=", 0);
        row([[-1, both], ...starts, [1, his]], "<=", 1);
        // A bench with nobody near him is priced at the edge of the reach.
        const fill: [number, string][] = shape.benchKeys.length ? [[1, cont(share * (mine - SUB_REACH))]] : [];
        for (const s of subs) {
          const y = cont(share * s.v);
          row([[1, y], [-1, s.x]], "<=", 0);
          fill.push([1, y]);
        }
        if (fill.length) row([...fill, [-1, both]], "=", 0);
      }
    }
  }
  if (!feasible) return null;
  o.log?.(`exact: ${bats.length} of ${allBats} bats and ${arms.length} of ${allArms} arms in play, ${coef.size} variables, ${rows.length} rules`);

  /* ---------------------------------------------------------- solve it */
  const byKey = [...slotVar].flatMap(([k, m]) => [...m].map(([id, x]) => ({ k, id, x })));
  /** Where the range fit is taken at: the staff's share of balls to the infield and outfield, and the lineup's range runs. */
  let mix = { inf: 0, out: 0 }, range = { inf: 0, out: 0 };
  const read = (slots: FillResult) => {
    const m = { inf: 0, out: 0 }, g = { inf: 0, out: 0 };
    for (const k of staffKeys) { const f = terms.staffMix(k, slots[k]); m.inf += f.inf; m.out += f.out; }
    for (const h of ["R", "L"] as const) for (const p of shape.lineupPos) {
      const v = (h === "R" ? 1 - terms.lhp : terms.lhp) * terms.rangeAt(p, slots[`${h}:${p}`]);
      if (p.endsWith("F")) g.out += v; else g.inf += v;
    }
    return { m, g };
  };
  const scoreOf = (slots: FillResult, penalty: number) => obj.objective(slots) - penalty;
  /** The program in LP format, over the variables in `kept` (all of them when absent); `whole` asks for whole players. */
  const write = (value: ReadonlyMap<string, number>, whole: boolean, kept?: ReadonlySet<string>) => {
    const has = (x: string) => !kept || kept.has(x);
    const term = (a: number, x: string, d: number) => `${a < 0 ? "-" : "+"} ${Math.abs(a).toFixed(d)} ${x}`;
    // LP lines are capped in length: a term a line.
    const goal = [...value].filter(([x]) => has(x)).map(([x, v]) => ` ${term(v, x, 5)}`).join("\n");
    const rules = rows.map((r, i) => {
      const xs = r.xs.filter(([, x]) => has(x));
      return xs.length ? ` r${i}: ${xs.map(([a, x]) => term(a, x, 6)).join("\n ")} ${r.rel} ${r.rhs}\n` : "";
    }).join("");
    const b = bins.filter(has), c = conts.filter(has);
    return `Maximize\n obj:\n${goal}\nSubject To\n${rules}Bounds\n${(whole ? c : [...c, ...b]).map((x) => ` 0 <= ${x} <= 1`).join("\n")}\n${whole ? `Binary\n ${b.join("\n ")}\n` : ""}End\n`;
  };
  const deadline = t0 + 1000 * (o.timeLimit ?? 120);
  const gap = o.gap ?? 0.2;
  /**
   * The best whole roster for one set of prices, in two steps. With players allowed in fractions the
   * program solves in a second or two, and says of every card in every slot how many runs putting him
   * there costs at least (his reduced cost). So: solve for whole players over the cards that cost
   * under `reach`; if the answer is within `reach` of the fractional bound, no roster using a card
   * left out can beat it. Otherwise reach as far as the answer is short, and solve once more.
   */
  const solveWhole = (value: ReadonlyMap<string, number>, beat: number) => {
    const left = () => Math.max(1, (deadline - Date.now()) / 1000);
    const lp = highs.solve(write(value, false), { output_flag: false, time_limit: left() });
    if (!/optimal/i.test(lp.Status)) return null;
    const bound = lp.ObjectiveValue;
    if (bound < beat) return { hopeless: true as const, bound };
    const cost = (x: string) => ((lp.Columns[x]?.Primal ?? 0) > 1e-7 ? 0 : Math.abs(lp.Columns[x]?.Dual ?? 0));
    let reach = REACH;
    for (let tries = 0; ; tries++) {
      const kept = new Set([...conts, ...bins.filter((x) => cost(x) <= reach)]);
      const res = highs.solve(write(value, true, kept), { mip_abs_gap: gap, mip_rel_gap: 0, time_limit: left(), output_flag: false });
      solves++;
      const found = /optimal|time limit/i.test(res.Status) && Object.keys(res.Columns).length > 0 && Number.isFinite(res.ObjectiveValue);
      const short = found ? bound - res.ObjectiveValue : Infinity;
      if (found && (short <= reach || /time limit/i.test(res.Status) || tries >= 2)) return { hopeless: false as const, bound, res, kept: kept.size, proven: /optimal/i.test(res.Status) && short <= reach };
      if (!found && (reach === Infinity || Date.now() > deadline)) return null;
      reach = found ? short + 0.01 : reach < 60 ? reach * 4 : Infinity;
    }
  };
  let best: ExactResult | null = null;
  let solves = 0;
  const tried = new Set<string>();
  for (let pass = 0; pass < 4; pass++) {
    const extra = (k: string, id: number) => {
      if (!terms.rangeScale) return 0;
      if (staffKeys.includes(k)) { const f = terms.staffMix(k, id); return terms.rangeScale * (f.inf * range.inf + f.out * range.out); }
      if (k === BENCH) return 0;
      const p = k.slice(2), w = k[0] === "R" ? 1 - terms.lhp : terms.lhp;
      return terms.rangeScale * w * terms.rangeAt(p, id) * (p.endsWith("F") ? mix.out : mix.inf);
    };
    const add = new Map(byKey.map(({ k, id, x }) => [x, extra(k, id)]));
    const value = new Map([...coef].map(([x, c]) => [x, c + (add.get(x) ?? 0)]));
    const shift = constant - terms.rangeScale * (mix.inf * range.inf + mix.out * range.out);
    const run = solveWhole(value, best ? -Infinity : (o.beat ?? -Infinity) - RANGE_SLACK - shift);
    if (!run) { o.log?.("exact: no legal roster as written"); break; }
    if (run.hopeless) { o.log?.(`exact: at most ${(run.bound + shift).toFixed(1)} runs, short of ${o.beat!.toFixed(1)}`); return null; }
    const res = run.res;
    const slots: FillResult = {};
    const bench: number[] = [];
    for (const { k, id, x } of byKey) if ((res.Columns[x]?.Primal ?? 0) > 0.5) { if (k === BENCH) bench.push(id); else slots[k] = id; }
    if (staffKeys.some((k) => slots[k] == null) || R.some((k) => slots[k] == null)) { o.log?.(`exact: ${res.Status}, no board`); break; }
    bench.sort((a, b) => slotValue(benchKey, b) - slotValue(benchKey, a)).forEach((id, i) => { slots[shape.benchKeys[i]] = id; });
    // The penalties the program charged: whole units, whatever it left of them.
    const penalty = [...coef].reduce((n, [x, c]) => (c === -BACKUP_PENALTY && !add.has(x) ? n + BACKUP_PENALTY * Math.round(res.Columns[x]?.Primal ?? 0) : n), 0);
    const score = scoreOf(slots, penalty);
    const at2 = read(slots);
    o.log?.(`exact: pass ${pass + 1} ${res.Status} in ${((Date.now() - t0) / 1000).toFixed(1)} s, ${score.toFixed(2)} runs (program ${(res.ObjectiveValue + shift).toFixed(2)}, bound ${(run.bound + shift).toFixed(2)}, ${run.kept} variables)`);
    // The program must also be right about the board it chose: anything it left out shows as a shortfall here.
    const proven = run.proven && res.ObjectiveValue + shift - score <= gap + PROGRAM_SLACK;
    const was = best?.score ?? -Infinity;
    if (!best || score > best.score) best = { slots, score, proven, solves, ms: 0 };
    // The first pass has no range fit yet, so a later one that lands on the same score is the proof.
    else if (proven && score >= best.score - 1e-6) best.proven = true;
    const key = Object.entries(slots).map(([k, id]) => (groupOf(k) === "R" && k.startsWith("BN") ? "" : `${k}${id}`)).sort().join(",");
    if (!terms.rangeScale || tried.has(key) || score < was + 0.05 || score < (o.beat ?? -Infinity) - RANGE_SLACK) break;
    tried.add(key);
    mix = at2.m; range = at2.g;
  }
  if (best) { best.solves = solves; best.ms = Date.now() - t0; }
  return best;
}
