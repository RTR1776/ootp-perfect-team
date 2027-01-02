/**
 * THE OBJECTIVE — what a roster is worth, in runs, the same way everywhere.
 *
 * env-roster.ts had this inline; /build's auto-fill used the percentile
 * composite and stopped at the greedy fill, so the two disagreed on what a
 * good roster was and only the CLI priced gloves in runs. This is the one
 * function both call, pure and dependency-free, so a roster scored on the
 * page and a roster scored in the terminal get the same number.
 *
 * Per board, each lineup slot contributes the card's runs on that board plus
 * his defence at the slot's position (fielding.ts, runs per 700 PA). Boards
 * are weighted by how much of the field's pitching is left-handed — measured
 * per series (series_meta.lhp_bf_share) and 0.30 when nothing is on record.
 * Starters count in full, relief arms at RP_WEIGHT (0.31: a relief arm faces
 * 0.31 of a starter's batters in the archive), bench bats at a tenth. The pen
 * tilts to CL by each slot's share of the batters times its leverage (penTilt). The
 * rotation tilts to SP1 by each slot's measured share of the starts
 * (ROTATION_SHARE), and with no DH a two-way starter's bat counts for his
 * plate appearances (STARTER_PA_SHARE). The catcher rests: 30% of the C slot
 * goes to the second catcher (CATCHER_REST_SHARE).
 *
 * The staff's innings are fixed, not per arm: a series' weights are measured
 * per starter / reliever at the field's own staff size (fieldSp / fieldRp), so
 * a roster carrying more relievers than the field splits the same bullpen
 * innings more ways (L.J. 10-11: "spending too much in bullpen"). Without the
 * field's counts each arm keeps the measured weight, as before.
 *
 * Every number the objective adds is a run on the same calibrated scale
 * (env-fit `calibrate`), which is what makes a bat-for-glove trade honest.
 */
import { fieldingRuns, framingRuns } from "@/lib/analytics/fielding";
import { STAMINA_CENTER, STAMINA_RUNS_PER_POINT } from "@/lib/analytics/calibration";
import type { FillCard, FillResult, FillShape } from "@/lib/roster-fill";
import { otherFormId, startDayLoss } from "@/lib/two-way";
import { LJ_FLOOR, posFloorAt, type PosFloor } from "@/lib/pos-floor";

export const RP_WEIGHT_DEFAULT = 0.31;
export const BENCH_WEIGHT_DEFAULT = 0.1;
/**
 * A bench's PA are fixed too: across the tournament exports (penshare.mts,
 * 10-11) the bats who came off the bench took 0.33 of one lineup slot's PA a
 * team in all, 2.3 bats at 0.144 each. A bench bat counts at most
 * BENCH_WEIGHT_DEFAULT and at most its share of that total, so a seven-bat
 * bench is not credited with twice the PA a bench gets.
 */
export const BENCH_SLOTS = 0.33;
/**
 * A reserve who plays is in the field: over 2,820 teams in the 42 tournament
 * exports (scripts/model-v2/benchfield.py, 12-31) the bench bats who aren't
 * catchers took 0.276 of a lineup slot's PA a team and 0.262 of a position's
 * innings. The bench used to be priced on the bat alone once every position
 * had one backup at the floor, so a last seat went to the best 40-point bat
 * with no glove (L.J. 12-30: "I keep seeing Jay Partridge show up ... it is a
 * shit card"). So on each board this share, split evenly over the seven
 * positions, goes to the best glove off that board's fielders at each
 * (benchRuns). His bat is already paid by the bench slot; the catcher's
 * backup is paid by CATCHER_REST_SHARE. Reserves with no glove at 60+ still
 * bat 0.116 of a slot against 0.147 for the ones who cover three spots, so
 * the bat's credit stands.
 */
export const BENCH_FIELD_SLOTS = 0.262;
/**
 * Who throws the pen's innings: each reliever's share of the pen's batters
 * faced, best card first, by relievers who pitched (penshare.mts over the
 * tournament exports, 10-11; 127-1,442 teams a row). The tilt to the best arm
 * is mild: a five-man pen runs 0.27 to 0.15.
 */
export const PEN_SHARE: Record<number, number[]> = {
  3: [0.44, 0.30, 0.25],
  4: [0.33, 0.26, 0.22, 0.19],
  5: [0.27, 0.21, 0.20, 0.17, 0.15],
  6: [0.21, 0.18, 0.17, 0.16, 0.15, 0.13],
  7: [0.17, 0.16, 0.15, 0.15, 0.14, 0.13, 0.10],
  8: [0.15, 0.14, 0.14, 0.13, 0.12, 0.12, 0.11, 0.09],
  9: [0.13, 0.11, 0.11, 0.11, 0.11, 0.10, 0.10, 0.10, 0.08],
};
/**
 * How much each pen slot's batters matter: the BF-weighted average leverage
 * index (OOTP's pLi, 1 = an average plate appearance) of each reliever, best
 * card first, by relievers who pitched (scripts/model-v2/leverage.mts over the
 * 42 tournament exports, 11-01; 4,032 teams, 130-1,441 a row, 9 RP 72).
 * Starters work at 1.005, the pen at 1.20: the best arm sits at 1.6-1.8 (the
 * closer), the second at 1.3, the back of the pen at 0.75-1.0. Ranked by role
 * (pLi) rather than card value the top slot reads 2.1-2.4, so this is the
 * field's usage, not the ceiling of a pen set strictly best-to-worst.
 *
 * L.J. 11-01 (Sunday Open #547): Andrew Miller, B.J. Ryan and Zack Britton,
 * the best relievers per batter at Truist, lost pen slots to Sabathia, Stieb
 * and Beckett because a run saved by the closer counted the same as one saved
 * in the sixth inning of a blowout.
 */
export const PEN_LEVERAGE: Record<number, number[]> = {
  3: [1.64, 1.12, 0.73],
  4: [1.70, 1.21, 1.01, 0.74],
  5: [1.76, 1.28, 1.13, 1.01, 0.76],
  6: [1.69, 1.36, 1.07, 1.01, 0.91, 0.87],
  7: [1.62, 1.33, 1.16, 1.11, 1.01, 1.00, 0.99],
  8: [1.74, 1.38, 1.17, 1.09, 1.01, 0.94, 0.89, 0.93],
  9: [1.65, 1.26, 1.18, 1.14, 1.14, 0.93, 0.93, 0.94, 0.91],
};
/**
 * The pen's slots (CL first) as multiples of an average reliever's weight: mean 1.
 *
 * With `leverage` (the default) each slot's share of the pen's batters is
 * multiplied by its leverage (PEN_LEVERAGE), then the row is put back to mean
 * 1, so the pen as a whole weighs what it did and only the split changes: a
 * seven-man pen runs 1.61 at CL to 0.58 at the back, against 1.19 to 0.70 on
 * batters alone. The pen's total is left alone on purpose: the team weights
 * (calibration.ts TEAM_WEIGHTS, pen 2 against starters 1.5) were fitted on
 * win% and already carry the pen's average leverage of 1.2, along with the
 * model's own per-role scale: the fitted pen / starter ratio runs 1.33–3 by
 * era against a measured leverage of 1.1–1.2, so it is not a leverage number
 * (Docs/Pen Weight vs Leverage 2026-12-17.md). A slot is never
 * weighted above the one before it (a running minimum), so the best arm
 * always belongs at CL. Under three relievers the slots are equal.
 */
export function penTilt(n: number, leverage = true): number[] {
  if (n <= 0) return [];
  const k = Math.min(Math.max(n, 3), 9);
  const row = PEN_SHARE[k], lev = PEN_LEVERAGE[k];
  const at = (r: number[], i: number) => r[Math.min(i, r.length - 1)];
  let raw = n < 3 ? Array(n).fill(1) : Array.from({ length: n }, (_, i) => at(row, i) * (leverage ? at(lev, i) : 1));
  if (leverage && n >= 3) { let m = Infinity; raw = raw.map((x) => (m = Math.min(m, x))); }
  const mean = raw.reduce((a, b) => a + b, 0) / n;
  return raw.map((x) => x / mean);
}
/**
 * Who makes the starts: each rotation slot's share of a team's starts, SP1
 * first, by how many starters a team used (teams with 15+ starts in the
 * 309 cap/slot and control exports of the 2026-10-24 backtest; 5,983 teams
 * used five). The rotation carries across a bracket's series, but a team
 * that goes out early never reaches SP5, so SP5 makes 0.16 of the starts to
 * SP1's 0.23. Rows sum to 1.
 */
export const ROTATION_SHARE: Record<number, number[]> = {
  3: [0.399, 0.363, 0.238],
  4: [0.278, 0.262, 0.245, 0.214],
  5: [0.233, 0.218, 0.203, 0.189, 0.158],
  6: [0.229, 0.216, 0.199, 0.184, 0.122, 0.05],
};
/** The rotation's slots (SP1 first) as multiples of an average starter's weight: mean 1. Equal outside 3-6. */
export function rotationTilt(n: number): number[] {
  const row = ROTATION_SHARE[n];
  if (!row) return Array(Math.max(n, 0)).fill(1);
  const sum = row.reduce((a, b) => a + b, 0);
  return row.map((x) => (x * n) / sum);
}
/**
 * A two-way starter's bat with no DH (L.J. 10-24, Ed Rile in Sunday Open
 * Slots). Without a DH the starter bats in his starts: 2.90 PA a start
 * against 4.35 for a lineup slot a game (the 74 no-DH exports of the
 * backtest), so over a season a starter bats for that share of a lineup slot
 * times his share of the starts. Everyone else's starter hits like a
 * pitcher, -61.9 runs per 700 PA in the same exports, so that is what the
 * two-way bat is credited over. Pinch hitters and relievers take the rest of
 * the pitcher's spot, the same on every roster, so it is left out.
 */
export const STARTER_PA_SHARE = 2.9 / 4.35;
export const PITCHER_BAT_RUNS = -61.9;
export const LHP_SHARE_DEFAULT = 0.3;
/**
 * A catcher's rest days (L.J. 12-05, Daily Gold Cap: "is variant Buck Rodgers
 * really the best we can do, seems super weak"). The lineup slot at C used to
 * count its starter every game and the second catcher as one more bench bat,
 * but the game rests catchers: across the cap exports (scripts/.scratch/
 * backup-c-share.py), on teams with exactly two catchers, a starter valued 60+
 * and a backup at 50 or less, same hand or one a switch hitter (so not a
 * platoon), the backup started 30% of the catcher games (1,143 starts over 41
 * team-runs; quartiles 26-34%; 24% on teams carrying Buck Rodgers). So on
 * each board, CATCHER_REST_SHARE of the C slot goes to the best catcher off
 * that board's lineup (catcherRestLoss): his bat and glove at C replace the
 * starter's. The same goes for each board of a platoon (a different starter
 * at C against each hand), whose rest days the other catcher covers: the
 * share was measured on non-platoon pairs, so a platoon is charged as if each
 * catcher rested as often on his own board. Exempting platoons instead would
 * let the builder start a weak catcher against left-handers just to dodge the
 * charge wherever the field's LHP share is under the rest share.
 */
export const CATCHER_REST_SHARE = 0.3;
/** The staff-stamina runs env-fit adds to an arm with `tournamentTerms` (calibration.ts); 0 for a bat or no Stamina. */
export function staffStaminaRuns(c: { isPitcher?: boolean | null; ratings?: Record<string, number> | null } | undefined): number {
  const st = c?.isPitcher ? c.ratings?.["Stamina"] : undefined;
  return st != null ? STAMINA_RUNS_PER_POINT * (st - STAMINA_CENTER) : 0;
}
const FIELD_POS = /^(C|1B|2B|3B|SS|LF|CF|RF)$/;

import { V5 } from "./analytics/challenger-v5";
import { contactProfile, rangeRuns, penPlan } from "./analytics/challenger-v4";

export interface ObjectiveOptions {
  challengerV4?: boolean;
  challengerV5?: boolean;
  format?: string | null;
  /** The event's run-environment year: framing pays by era (fielding.ts framingRate). */
  eraYear?: number | null;
  shape: FillShape;
  runsR: Map<number, number>;
  runsL: Map<number, number>;
  /** Share of plate appearances against left-handed pitching in this field. */
  lhpShare?: number;
  rpWeight?: number;
  benchWeight?: number;
  /**
   * A starter's batters faced as a multiple of a lineup slot's PA (default 1).
   * It depends on the format: in Daily All-Star Hardware Slots (Bo7, ~11
   * games a team) a starter faced 55 batters to a lineup slot's 45 PA (1.22).
   */
  spWeight?: number;
  /**
   * The field's starters / relievers per team, the staff size spWeight and
   * rpWeight were measured at (field-construction staffPerTeam). Given, each
   * slot's weight is scaled by field count / this roster's count, so the
   * rotation's and the pen's total innings stay what the field throws.
   */
  fieldSp?: number | null;
  fieldRp?: number | null;
  /** Glove runs × this: the environment's balls in play against the fit's archive (fielding.ts gloveScale). */
  gloveScale?: number;
  /** Catcher framing runs × this: the era's framing team weight (calibration.ts teamWeights `frm`); 1 when absent. */
  framingWeight?: number;
  /** Cards the roster must carry; a missing one costs 1000 runs. */
  mustIds?: ReadonlySet<number>;
  /**
   * The runs maps carry env-fit's staff-stamina term for arms (`tournamentTerms`).
   * That term is a STARTER effect — starters who go deep keep the weakest arms out
   * of the game (calibration.ts STAMINA_RUNS_PER_POINT; a high-stamina arm is not
   * better per batter). Set, a pen slot takes it back out, so a reliever is priced
   * on what he does to the batters he faces. Before this (L.J. 2026-11-01, Sunday
   * Open Main), Andrew Miller (Stamina 10) carried -7.3 runs/700 and Orel Hershiser
   * (100) +3.5 in the pen, and the builder filled the pen with starters while
   * leaving the event's best relievers out. The pen's innings are still covered by
   * the long-man rule (minLongMen, two arms with Stamina 45+).
   *
   * Checked at team level (scripts/model-v2/penstamina.mts, 11-01): over 3,779
   * team-events in the 42 tournament exports, runs allowed per 9 fall 0.10 per
   * +10 of the rotation's BF-weighted stamina and move +0.01 per +10 of the
   * pen's, with each side's card value held, in all five folds by export.
   */
  staminaTerm?: boolean;
  /** Weight the pen's slots by their leverage (penTilt, PEN_LEVERAGE); default true. False is the batters-only split. */
  penLeverage?: boolean;
  /** The C slot's share that goes to the backup catcher on rest days (CATCHER_REST_SHARE); 0 turns it off. */
  catcherRest?: number;
  /** The share of the seven non-catcher positions' innings a bench fields (BENCH_FIELD_SLOTS); 0 turns it off. */
  benchField?: number;
  /** Who may catch on a rest day: a C rating at this floor (posFloorAt; default LJ_FLOOR, 60). */
  posFloor?: PosFloor | null;
}

export interface RosterObjective {
  /** Higher is better; called on complete rosters by the optimiser. */
  objective: (slots: FillResult) => number;
  /** Runs a card would contribute in a slot — orders the pair-move search. */
  rank: (key: string, c: FillCard) => number;
  /** Defence in runs for a card at a position (0 for DH and pitchers). */
  defAt: (cardId: number, pos: string) => number;
  /**
   * What `objective` adds for this card in this slot, exactly — the lineup
   * slots with their board weight, the pen and bench at theirs. The objective
   * is the sum of these over the board, plus the must-carry penalty and three
   * roster-wide terms (a two-way starter's start days, the catcher's rest
   * days, the bench's gloves and its bats against left-handers), which is what lets the optimiser solve a board's positions as an
   * assignment and then score the whole roster.
   */
  slotValue: (key: string, cardId: number) => number;
  /** The roster-wide terms in parts, for the exact search (roster-exact.ts), which has to write them as rows. */
  terms: ObjectiveTerms;
}

export interface ObjectiveTerms {
  /** Share of PA against left-handers: the L board's weight, and 1 - lhp the R board's. */
  lhp: number;
  /** The catcher's rest days: 0 when off. */
  restShare: number;
  /** A hitter as the rest-day catcher on each board, and whether he clears the C floor; null for an arm. */
  rest: (id: number) => { R: number; L: number; ok: boolean } | null;
  /** The positions the bench covers, the share of each it fields, and each hitter's glove runs there. */
  coverPos: readonly string[];
  coverShare: number;
  cover: (id: number) => Float64Array | null;
  /** The staff's batted balls against the lineup's range (defenseFit): each arm's share per slot, each man's range runs. */
  staffMix: (key: string, id: number) => { inf: number; out: number };
  rangeAt: (pos: string, id: number) => number;
  rangeScale: number;
  /** A two-way starter off his spot on the days he pitches (dualCorrection): a rotation slot's share of the starts, and whether the pitcher bats. */
  starts: (key: string) => number;
  noDh: boolean;
}

export function rosterObjective(pool: readonly FillCard[], o: ObjectiveOptions): RosterObjective {
  const byId = new Map(pool.map((c) => [c.cardId, c]));
  const lhp = o.lhpShare ?? LHP_SHARE_DEFAULT;
  const { shape, runsR, runsL } = o;
  const share = (field: number | null | undefined, ours: number) => (field != null && field > 0 && ours > 0 ? field / ours : 1);
  const rpW = (o.rpWeight ?? RP_WEIGHT_DEFAULT) * share(o.fieldRp, shape.rpKeys.length);
  const bnW = Math.min(o.benchWeight ?? BENCH_WEIGHT_DEFAULT, shape.benchKeys.length > 0 ? BENCH_SLOTS / shape.benchKeys.length : Infinity);
  const final = o.challengerV5 ?? V5;
  const joint = o.challengerV4 === true || !!o.challengerV5;
  const premiums = new Map<string,Map<number,number>>();
  if (joint) for(const p of shape.lineupPos) {
    const cache = new Map<number,number>();
    for(const c of pool) if(!c.isPitcher)cache.set(c.cardId,rangeRuns(p,c.ratings,final));
    premiums.set(p,cache);
  }
  const n = shape.rpKeys.length;
  const shares = penTilt(n, false);
  const ordinary = penTilt(n, o.penLeverage ?? true);
  const plan = joint ? penPlan(o.format, shares, ordinary.map((v,i) => v / shares[i]),
    Math.min(85, Math.max(28, 150 * rpW * n / Math.max(1, rpW*n + (o.spWeight ?? 1)*(o.fieldSp || shape.spKeys.length))))) : null;
  const profiles = new Map(joint ? pool.filter(c => c.isPitcher).map(c => [c.cardId, contactProfile(c.ratings)] as const) : []);
  const tilt = new Map((plan?.tilt ?? ordinary).map((w, i) => [shape.rpKeys[i], w]));
  const spTilt = new Map(rotationTilt(shape.spKeys.length).map((w, i) => [shape.spKeys[i], w]));
  const spW = (o.spWeight ?? 1) * share(o.fieldSp, shape.spKeys.length);
  const noDh = !shape.lineupPos.includes("DH");
  /** What a two-way starter's bat adds over a pitcher's in his starts (0 with a DH, or for a pitcher with no bat form). */
  const starterBat = (key: string, id: number): number => {
    if (!noDh) return 0;
    const bat = otherFormId(id), r = runsR.get(bat), l = runsL.get(bat);
    if (r == null || l == null || byId.get(bat)?.isPitcher !== false) return 0;
    const starts = (spTilt.get(key) ?? 1) / Math.max(shape.spKeys.length, 1);
    return starts * STARTER_PA_SHARE * ((1 - lhp) * (r - PITCHER_BAT_RUNS) + lhp * (l - PITCHER_BAT_RUNS));
  };

  const defAt = (cardId: number, pos: string): number => {
    if (!FIELD_POS.test(pos)) return 0;
    const c = byId.get(cardId);
    if (!c || c.isPitcher) return 0;
    // Framing is not in ZR, so it is not scaled with balls in play (fielding.ts TOURNEY_FRAMING).
    return (o.gloveScale ?? 1) * (fieldingRuns(pos, c.ratings[`Pos Rating ${pos}`] ?? 0) + (premiums.get(pos)?.get(cardId) ?? 0)) + (pos === "C" ? (o.framingWeight ?? 1) * framingRuns(c.ratings.CatcherFrame, o.eraYear) : 0);
  };

  /** The staff-stamina runs inside an arm's runsR (env-fit `extra`), to take back out in the pen. */
  const fatigue = (key: string, id: number) => plan?.cost[shape.rpKeys.indexOf(key)]?.(byId.get(id)?.ratings.Stamina ?? 30) ?? 0;
  const penStamina = (id: number): number => (o.staminaTerm ? staffStaminaRuns(byId.get(id)) : 0);
  const spSet = new Set(shape.spKeys), rpSet = new Set(shape.rpKeys), bnSet = new Set(shape.benchKeys);
  const otherKeys = [...shape.spKeys, ...shape.rpKeys, ...shape.benchKeys];
  // A bench key holds a man who sits against right-handers, so it pays his bat for that board's games. Who
  // sits against left-handers is read off the other board and paid as "L:BN" (benchRuns). Until 12-31 the
  // bench was the vs-RHP bat at full weight, whatever the field threw: left-handed bats with no glove took
  // the last seats in Iron Cap, where 64% of the PA are against left-handers.
  const slotValue = (key: string, id: number): number => {
    if (key === "L:BN") return lhp * bnW * (runsL.get(id) ?? 0);
    if (key.startsWith("R:")) return (1 - lhp) * ((runsR.get(id) ?? 0) + defAt(id, key.slice(2)));
    if (key.startsWith("L:")) return lhp * ((runsL.get(id) ?? 0) + defAt(id, key.slice(2)));
    if (spSet.has(key)) return spW * (spTilt.get(key) ?? 1) * (runsR.get(id) ?? 0) + starterBat(key, id);
    if (rpSet.has(key)) return rpW * (tilt.get(key) ?? 1) * ((runsR.get(id) ?? 0) - penStamina(id) - fatigue(key,id));
    if (bnSet.has(key)) return (1 - lhp) * bnW * (runsR.get(id) ?? 0);
    return 0;
  };

  /**
   * A starter who also holds a lineup spot (two-way dualUseOk; Ed Rile at 1B and in the
   * rotation, L.J. 10-31) is off his position on the days he starts. The lineup slot
   * counted him every game, so his starts' share of what that costs is taken back
   * (two-way startDayLoss): with no DH the best bench card plays his spot and his bat
   * is the pitcher's (starterBat); with a DH he bats for himself (L.J. 11-14), so at DH
   * he costs nothing and at a field spot only what moving him to DH costs.
   */
  const dualCorrection = (r: FillResult): number => {
    let out = 0;
    const bench = shape.benchKeys.map((k) => r[k]).filter((x): x is number => x != null);
    for (const k of shape.spKeys) {
      const arm = r[k];
      if (arm == null) continue;
      const bat = otherFormId(arm);
      const starts = (spTilt.get(k) ?? 1) / Math.max(shape.spKeys.length, 1);
      for (const h of ["R", "L"] as const) for (const p of shape.lineupPos) {
        const key = `${h}:${p}`;
        if (r[key] !== bat) continue;
        const dhKey = `${h}:DH`, dhCard = noDh ? undefined : r[dhKey];
        out -= starts * startDayLoss({
          dh: !noDh, atDh: p === "DH", mine: slotValue(key, bat),
          subs: bench.filter((b) => b !== bat).map((b) => slotValue(key, b)),
          mineAtDh: noDh ? null : slotValue(dhKey, bat),
          dhNow: dhCard == null ? null : slotValue(dhKey, dhCard),
          dhAtSpot: dhCard == null || dhCard === bat ? null : slotValue(key, dhCard),
        });
      }
    }
    return out;
  };

  /**
   * The catcher's rest days (CATCHER_REST_SHARE): on each board, that share
   * of the C slot goes to the best catcher off the board's lineup, by his bat
   * and glove at C on that board.
   * Who may catch: a C rating at the floor (posFloor). With none on the roster
   * the best other bat off the lineup goes behind the plate, priced at his own
   * C rating, so a roster can't dodge the charge by carrying no backup.
   */
  const restShare = o.catcherRest ?? CATCHER_REST_SHARE;
  const cFloor = posFloorAt(o.posFloor === undefined ? LJ_FLOOR : o.posFloor, "C");
  // A card's value as the rest-day catcher on each board, and whether he clears the floor; null for an arm.
  // Memoised: the search calls the objective hundreds of thousands of times.
  const restCards = new Map<number, { R: number; L: number; ok: boolean } | null>();
  const restCard = (id: number) => {
    let e = restCards.get(id);
    if (e !== undefined) return e;
    const c = byId.get(id);
    if (!c || c.isPitcher) e = null;
    else {
      const rating = c.ratings["Pos Rating C"] ?? 0;
      // fieldingRuns reads a 0 rating as an average glove; a bat who can't catch at all is priced at the scale's bottom.
      const at = (h: "R" | "L") => slotValue(`${h}:C`, id) + (rating > 0 ? 0 : (h === "R" ? 1 - lhp : lhp) * ((o.gloveScale ?? 1) * fieldingRuns("C", 1) - defAt(id, "C")));
      e = { R: at("R"), L: at("L"), ok: rating >= cFloor && rating > 0 };
    }
    restCards.set(id, e);
    return e;
  };
  const lineKeys = { R: shape.lineupPos.map((p) => `R:${p}`), L: shape.lineupPos.map((p) => `L:${p}`) };
  const catcherRestLoss = (r: FillResult): number => {
    if (!(restShare > 0) || !shape.lineupPos.includes("C")) return 0;
    let out = 0;
    for (const h of ["R", "L"] as const) {
      const key = `${h}:C`, starter = r[key];
      if (starter == null) continue;
      let best = -Infinity, bestAny = -Infinity;
      for (const k in r) {
        const id = r[k];
        if (id == null) continue;
        const e = restCard(id);
        if (!e || lineKeys[h].some((lk) => r[lk] === id)) continue;
        const v = e[h];
        if (e.ok && v > best) best = v;
        if (v > bestAny) bestAny = v;
      }
      const sub = Number.isFinite(best) ? best : bestAny;
      if (Number.isFinite(sub)) out += restShare * (sub - slotValue(key, starter));
    }
    return out;
  };

  /**
   * The bench's innings in the field (BENCH_FIELD_SLOTS): on each board, each
   * non-catcher position's share goes to the best glove there among the
   * hitters not in the field on that board: the bench, the other hand's
   * platoon bats and the DH. Glove runs only; the bench slot pays the bat.
   * With it, the bats of the men who sit against left-handers ("L:BN").
   */
  const coverPos = shape.lineupPos.filter((p) => p !== "C" && FIELD_POS.test(p));
  const nBench = shape.benchKeys.length;
  // A one- or two-man bench plays its own share, not a whole bench's.
  const coverShare = nBench && coverPos.length && bnW > 0 ? ((o.benchField ?? BENCH_FIELD_SLOTS) / coverPos.length) * Math.min(1, (bnW * nBench) / BENCH_SLOTS) : 0;
  const covers = new Map<number, Float64Array | null>();
  const coverOf = (id: number): Float64Array | null => {
    let e = covers.get(id);
    if (e !== undefined) return e;
    const c = byId.get(id);
    // fieldingRuns reads a 0 rating as an average glove; a man who can't play there at all is priced at the scale's bottom.
    e = !c || c.isPitcher ? null : Float64Array.from(coverPos, (p) => ((c.ratings[`Pos Rating ${p}`] ?? 0) > 0 ? defAt(id, p) : (o.gloveScale ?? 1) * fieldingRuns(p, 1)));
    covers.set(id, e);
    return e;
  };
  const coverKeys = {
    R: { field: coverPos.concat(shape.lineupPos.includes("C") ? ["C"] : []).map((p) => `R:${p}`), off: [...shape.benchKeys, ...lineKeys.L, "R:DH"], w: 1 - lhp },
    L: { field: coverPos.concat(shape.lineupPos.includes("C") ? ["C"] : []).map((p) => `L:${p}`), off: [...shape.benchKeys, ...lineKeys.R, "L:DH"], w: lhp },
  };
  const sitL = [...shape.benchKeys, ...lineKeys.R];
  const coverBest = new Float64Array(coverPos.length);
  const benchRuns = (r: FillResult): number => {
    if (!nBench || !(bnW > 0)) return 0;
    let out = 0;
    const startL = lineKeys.L.map((k) => r[k]);
    if (startL.some((id) => id != null)) for (const k of sitL) { const id = r[k]; if (id != null && !startL.includes(id)) out += slotValue("L:BN", id); }
    if (!(coverShare > 0)) return out;
    for (const h of ["R", "L"] as const) {
      const { field, off, w } = coverKeys[h];
      const inField = field.map((k) => r[k]);
      coverBest.fill(-Infinity);
      for (const k of off) {
        const id = r[k];
        if (id == null || inField.includes(id)) continue;
        const g = coverOf(id);
        if (!g) continue;
        for (let i = 0; i < g.length; i++) if (g[i] > coverBest[i]) coverBest[i] = g[i];
      }
      for (const v of coverBest) if (v > -Infinity) out += w * coverShare * v;
    }
    return out;
  };

  // Price only the extra range exposure caused by this pitching mix.
  const defenseFit = (r: FillResult) => {
    let inf = 0, out = 0, weight = 0;
    for (const key of staff) {
      const profile = profiles.get(r[key]);
      if (!profile) continue;
      const w = spSet.has(key) ? spW * (spTilt.get(key) ?? 1) : rpW * (tilt.get(key) ?? 1);
      inf += w * profile.inf;
      out += w * profile.out;
      weight += w;
    }
    if (!weight) return 0;
    let value = 0;
    for (const p of shape.lineupPos) {
      const map = premiums.get(p)!;
      const range = (1-lhp)*(map.get(r["R:"+p]) ?? 0) + lhp*(map.get(r["L:"+p]) ?? 0);
      value += range * (p.endsWith("F") ? out : inf);
    }
    return (o.gloveScale ?? 1) * value / weight;
  };
  const staff = [...shape.spKeys, ...shape.rpKeys];
  const objective = (r: FillResult): number => {
    let total = 0;
    if (o.mustIds?.size) {
      const on = new Set(Object.values(r));
      for (const id of o.mustIds) if (!on.has(id) && !on.has(-id)) total -= 1000; // either copy (card-copies)
    }
    for (const p of shape.lineupPos) {
      const a = r[`R:${p}`], b = r[`L:${p}`];
      if (a != null) total += slotValue(`R:${p}`, a);
      if (b != null) total += slotValue(`L:${p}`, b);
    }
    for (const k of otherKeys) { const c = r[k]; if (c != null) total += slotValue(k, c); }
    return total + (joint ? defenseFit(r) : 0) + dualCorrection(r) + catcherRestLoss(r) + benchRuns(r);
  };

  /**
   * How candidates for a slot are ordered when the search prunes its lists and
   * builds the cap's downgrade frontier. A pen slot pays an arm's runs less the
   * staff-stamina term (slotValue), so it ranks on the same number: on raw runs
   * a Stamina-10 reliever sat 10.8 runs below a Stamina-100 arm of the same pen
   * value, and the short relievers were the ones the lists cut (2026-11-12).
   */
  const rank = (key: string, c: FillCard): number => {
    if (rpSet.has(key)) return (runsR.get(c.cardId) ?? -1e6) - penStamina(c.cardId) - fatigue(key,c.cardId);
    const pos = key.includes(":") ? key.split(":")[1] : "";
    const d = FIELD_POS.test(pos) ? defAt(c.cardId, pos) : 0;
    if (bnSet.has(key)) return (1 - lhp) * (runsR.get(c.cardId) ?? -1e6) + lhp * (runsL.get(c.cardId) ?? -1e6);
    return (key.startsWith("L:") ? (runsL.get(c.cardId) ?? -1e6) : (runsR.get(c.cardId) ?? -1e6)) + d;
  };

  let staffWeight = 0;
  const armWeight = (key: string) => (spSet.has(key) ? spW * (spTilt.get(key) ?? 1) : rpW * (tilt.get(key) ?? 1));
  for (const k of staff) staffWeight += armWeight(k);
  const terms: ObjectiveTerms = {
    starts: (key) => (spTilt.get(key) ?? 1) / Math.max(shape.spKeys.length, 1), noDh,
    lhp, restShare: shape.lineupPos.includes("C") ? Math.max(0, restShare) : 0, rest: restCard, coverPos, coverShare, cover: coverOf,
    staffMix: (key, id) => {
      const f = profiles.get(id), w = staffWeight ? armWeight(key) / staffWeight : 0;
      return f ? { inf: w * f.inf, out: w * f.out } : { inf: 0, out: 0 };
    },
    rangeAt: (pos, id) => premiums.get(pos)?.get(id) ?? 0,
    rangeScale: joint ? o.gloveScale ?? 1 : 0,
  };
  return { objective, rank, defAt, slotValue, terms };
}
