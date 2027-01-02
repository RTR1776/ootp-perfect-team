import { V4, rangeRuns } from "@/lib/analytics/challenger-v4";
import { V5 } from "./challenger-v5";
import { v3Adjustment } from "./challenger-v3";
import { v2Adjustment } from "./challenger-v2";
/**
 * Environment-aware fit maps — the same `FitMaps` shape `roster-fill.ts`
 * consumes, but with the offence term coming from the /runenv model instead of
 * the fixed league composite.
 *
 * WHY. `fitMaps()` scores hitters EYE·30 / K-avoid·22 / POW·21 / GAP·10 /
 * DEF·17. Those weights came from the August league study — one run environment
 * (2010, neutral park) — and they do not move when the event does. In a 1935
 * event there are no strikeouts left to avoid; in a homer park power is worth
 * half again as much. This module re-derives the offence half per event and
 * leaves the 17% defence term exactly where it was, so the fill, the cap search
 * and every rule check stay identical.
 *
 * THE HANDEDNESS POINT. A ballpark's factors are chosen by the BATTER's hand,
 * not the pitcher's, and that is a different axis from the vL/vR split ratings:
 *   vs-RHP board — L and S bat left, R bats right
 *   vs-LHP board — L bats left, S and R bat right
 * A switch hitter therefore gets the friendly side of a platoon park on the
 * board that matters most. At 2026 Louisville Slugger Field that is worth about
 * a run a game across the lineup, which is more than any rating on the card.
 */

import {
  applyPark, blendPark, linearWeights, runsPerPa, type EraRates, type ParkFactors,
} from "@/lib/analytics/run-env";
import { posFloorAt, type PosFloor } from "@/lib/pos-floor";
import { cardRuns, envFor, hitterRates, marginalRatings, pitcherRates, roleRuns, trustedSplit, type Env } from "@/lib/analytics/card-value";
import { HIT_POS, bestDef, percentileMap, type FitMaps } from "@/lib/roster-fill";
import type { ParkRow } from "@/lib/analytics/tournament-env";
import { armEraSpread, armRatingFix, calibratedHitRuns, PARK_HAND_TRUST, SPEED_CENTER, SPEED_RUNS_PER_POINT, STAMINA_CENTER, STAMINA_RUNS_PER_POINT, CALIBRATION, calibrationSlope, eraCorrectionPerPoint, ERA_AVERAGE_RATING, ERA_SPLIT_KEY, OBS_K_DEFAULT, powerCurveRuns, type ObsK } from "@/lib/analytics/calibration";

import { CARD_TERMS, NO_TERMS, cardTermRuns, type CardTerms } from "@/lib/analytics/card-terms";
import { pitchLhbShareFor } from "@/lib/analytics/pitcher-platoon";

export { CALIBRATION };
export { PITCH_LHB_SHARE, pitchLhbShareFor } from "@/lib/analytics/pitcher-platoon";

export interface EnvFitInput {
  cardId: number;
  isPitcher: boolean;
  bats: string | null;
  ratings: Record<string, number>;
  /** SP / RP / CL. Relief arms beat their ratings — see roleRuns(). */
  role?: string | null;
  /** "L" or "R". Sets how an arm's vL and vR lines are blended — see pitchLhbShareFor(). */
  throws: string | null;
  /** These are a variant copy's ratings. Left out, a negative id is the variant — see cardTermRuns(). */
  variant?: boolean | null;
}

/** How far an arm's split moves off his both-hands read (see runsOf in envFitMaps). */
const SPLIT_TRUST = 0.66;

/**
 * An arm's three reads from envFitMaps' two. runsR is the one number a roster
 * prices him on (his vL and vR lines blended by `pl`, pitchLhbShareFor his
 * throwing hand unless the caller set pitchLhbShare); runsL is his vs-left
 * read at the split trust. The vs-right read is the same trust on the other
 * side, R - pl / (1 - pl) x (L - R): /cards shows all three.
 */
export function armReads(runsR: number, runsL: number, pl: number): { all: number; vL: number; vR: number } {
  return { all: runsR, vL: runsL, vR: pl < 1 ? runsR - (pl / (1 - pl)) * (runsL - runsR) : runsR };
}

export interface EnvFitOptions {
  /** Neutral era rates for the event's run environment. */
  era: EraRates;
  /** The event's ballpark, unblended — the L/R split is applied per batter. */
  park: ParkRow | null;
  /** Defence weight, matching roster-fill's composite. */
  defWeight?: number;
  /** Share of opposing bats that hit left, used for the park a pitcher works in. */
  leagueLhbShare?: number;
  /**
   * Share of a pitcher's batters who hit left, for blending his vL and vR
   * lines, the same for every arm. Leave it unset and each arm gets the share
   * his throwing hand faces (pitchLhbShareFor). Set it when an event's field
   * is known to lean one way, e.g. the PTCS 7 Championship's right-handed
   * builds at 1971 Dodger Stadium (L.J. 2026-10-10).
   */
  pitchLhbShare?: number;
  /**
   * The event has a team value cap: bats stay on the straight calibration
   * slope, not the bend (calibration.ts calibratedHitRuns; the 11-22 win tests
   * tied under a cap, 20 of 40). Unset for everything else, cap events included
   * where the caller doesn't know the event.
   */
  capped?: boolean;
  /**
   * The event's run-environment year. When given, a bat's calibrated model
   * runs are moved by what play in that era band returned per rating point
   * above the model's own line (calibration.ts ERA_SLOPES: BABIP two to
   * three times the model everywhere, Power and Avoid Ks more before 1994).
   * Off when null/undefined or when `calibrate` is false. Arms are untouched.
   */
  eraYear?: number | null;
  /**
   * Absolute floor on a position rating before a card may be assigned there.
   *
   * The composite prices defence as a percentile at 17% of the score, which
   * lets a big enough bat drag a genuinely unplayable glove onto the field —
   * a 28 in right, a 36 behind the plate. L.J.'s rule is simpler and better:
   * nothing below 50 plays anywhere except first base, where the position
   * asks least. DH is exempt because there is no glove involved.
   *
   * CATCHERS ARE NOT A SPECIAL CASE, checked 2026-09-15. The worry was that
   * `Pos Rating C` ignores framing and arm. It does not: across the 380
   * catchers in the catalogue, Pos Rating C = -30 + 0.50*CatcherAbil +
   * 0.50*CatcherFrame + 0.42*Catcher Arm with R² 0.981 and an rmse of 2.8
   * points. The rating IS the composite. What let a 36 behind the plate was
   * the weight on defence, and this floor is the fix for that.
   */
  minPosRating?: PosFloor;
  /**
   * How much of the measured relief role bonus to believe, 0-1 (default 1).
   *
   * ROLE_RUNS was fitted on runs allowed, and runs allowed flatters a reliever:
   * across 327 archived tournament exports, relievers inherit 195k runners and
   * 30% of them score charged to the pitcher who left them. Correcting for that
   * alone erases the whole gap. Checked the other way — the SAME card, in the
   * same format, starting and relieving (1,442 paired card-formats) — moving to
   * the pen is worth -0.19 RA9 but +0.04 FIP. The RA9 gain is the accounting;
   * the FIP says the card does not get better.
   *
   * There is also no stamina gradient above ~55, which the relShare taper in
   * league-best assumes: STM 56-65 gains 0.12 RA9, STM 91+ gains 0.19. So the
   * effect, whatever is left of it, is not times-through-the-order.
   *
   * Left at 1 the optimiser sees a ~4.6-run wall between an RP card and an SP
   * card for the same bullpen slot, which is why a starter never wins one.
   */
  roleTrust?: number;
  /**
   * Observed play, already on the model's scale (observed-blend.ts), keyed by
   * card id, and the sample size K at which it earns equal weight with the
   * model. Applied to the both-hands figure and carried to each board as a
   * shift, since the tournament export has no platoon split.
   *
   * `model` is the BASE card's model runs on the same scale, the reference
   * the observed level was measured against. With it, what is blended in is
   * the card's deviation from its own ratings, n/(n+K) × (runs − model),
   * not its level. For a base card that is the same number as before. For a
   * variant copy it is the fix: the variant's boosted ratings keep their
   * value, plus the base card's over- or under-performance. Before this, a
   * variant of a much-played card was pulled back to the base card's
   * observed level. Kaelen Culpepper's FLF card has ~50k PA on record, so
   * the level blend dropped ~90% of a Level 5 variant's +8/+9 boost
   * (found 2026-09-26). Without `model` the level blend applies, as before.
   */
  observed?: Map<number, { runs: number; n: number; model?: number | null }>;
  /** One K for both sides, or { hit, pit } (calibration RECORD_K). */
  observedK?: ObsK;
  /**
   * Put the model's runs on the observed scale (default true).
   *
   * MEASURED 2026-09-17 (pnpm model:calibrate, src/data/model-calibration.json):
   * within a field, a card the model puts 10 runs above the field's model mean
   * produced 5.1 runs above the field for bats and 4.8 for arms, over 10.9M PA
   * and 11.5M BF of tournament play (5,046 / 4,342 card-series lines). The
   * ratings buy real runs — r .58 / .54 within-field, and the deciles climb
   * monotonically — but the curves overstate the SPREAD between cards by
   * half. Rankings on one scale are untouched by a rescale; what it corrects
   * is the exchange rate against the things measured in runs directly:
   * defence (fielding.ts, ZR × runs per ZR), observed play (a card's own
   * deviation from its field, blended in by precision), and the value points
   * a cap format trades between bat and arm. Left uncalibrated, a +9 bat
   * outbids a +7 glove that the game will actually pay more for.
   *
   * Off for the calibration script itself (it must not measure its own
   * previous output) and for anything that wants the raw curve number.
   */
  calibrate?: boolean;
  /** Override the opt-in V2 residual model for side-by-side scoring. */
  challengerV2?: boolean;
  /** Pitcher RA correction on top of V2. Explicit V2 calls stay on V2. */
  challengerV3?: boolean;
  challengerV4?: boolean;
  /**
   * Only the runs maps: skip the percentile boards (fitR/fitL, atR/atL come
   * back empty). About three times faster over the whole catalogue, for a
   * caller that reads runs only (Card Fit scores every card in every event).
   */
  runsOnly?: boolean;
  /**
   * Tournament-only terms fitted on tournament team results (calibration.ts):
   * Speed for bats and the staff-stamina share for arms. Off by default so the
   * league tools, whose own model takes these runs as an input, are unchanged.
   */
  tournamentTerms?: boolean;
  /**
   * The variant and hand terms (card-terms.ts). They go with tournamentTerms, and with referenceFits, whose prices the
   * record is measured from; set this to choose them outright. Everything else (the league tools, which add their own
   * hand term) goes without.
   */
  cardTerms?: CardTerms;
  /**
   * NOTE for cap formats: env-roster's --rp-weight (a reliever's innings as a
   * fraction of a starter's) defaults to 0.5. The exports say 0.31 in Gold
   * Floor Cap and 0.24 across all 12,019 team-events with 10+ games played:
   * 89.2 batters faced per starter against 27.7 per relief arm. At 0.5 the
   * optimiser buys roughly twice the bullpen the innings justify, which in a
   * capped format is points taken off the lineup.
   */
}

export interface EnvFits extends FitMaps {
  shifts?: Map<number, number>;
  /** Modelled runs per 700 PA on each board, for reporting and sanity checks. */
  runsR: Map<number, number>;
  runsL: Map<number, number>;
  /** The three environments solved, so a caller can print the park read. */
  envLeft: Env; envRight: Env; envPitch: Env;
}

/** Which side of the park a batter stands on, per board. */
export const batsLeftOn = (bats: string | null, board: "R" | "L"): boolean =>
  board === "R" ? bats === "L" || bats === "S" : bats === "L";

const solveSide = (era: EraRates, park: ParkRow | null, lhbShare: number): Env => {
  const f: ParkFactors | null = park ? blendPark(park, lhbShare) : null;
  return envFor(era, f, linearWeights(f ? applyPark(era, f) : era));
};

/** Blend a percentile pair, then re-rank. Both inputs are already 0–99. */
const composite = (
  off: Map<number, number>, def: Map<number, number>, defWeight: number,
): Map<number, number> => {
  const raw = new Map<number, number>();
  for (const [id, o] of off) raw.set(id, (1 - defWeight) * o + defWeight * (def.get(id) ?? 0));
  return percentileMap(raw);
};

/**
 * How far observed play moves a card's two boards (both by the same amount).
 * Blended on the both-hands read, against the base card's model when given
 * (a variant keeps its boost), else against this form's own:
 * (n·obs + K·both)/(n+K) − both.
 */
export function observedShift(r: number, l: number, ob: { runs: number; n: number; model?: number | null }, K0: ObsK = OBS_K_DEFAULT, isPitcher = false): number {
  if (!(ob.n > 0)) return 0;
  const K = typeof K0 === "number" ? K0 : isPitcher ? K0.pit : K0.hit;
  const both = 0.7 * r + 0.3 * l;
  const ref = ob.model != null && Number.isFinite(ob.model) ? ob.model : both;
  return (ob.n / (ob.n + K)) * (ob.runs - ref);
}

/**
 * The tournament-only term env-fit adds to a card with `tournamentTerms`
 * (calibration.ts): Speed for a bat, the staff-stamina share for an arm. The
 * same on both boards. 0 where the card has no such rating.
 */
export function tournamentTermRuns(c: Pick<EnvFitInput, "isPitcher" | "ratings">): number {
  if (c.isPitcher) {
    const st = c.ratings["Stamina"];
    return st != null ? STAMINA_RUNS_PER_POINT * (st - STAMINA_CENTER) : 0;
  }
  const sp = c.ratings["Speed"];
  return sp != null ? SPEED_RUNS_PER_POINT * (sp - SPEED_CENTER) : 0;
}

/**
 * The model the observed blend is read against: env-fit on the same options
 * with the tournament-only terms left out and nothing blended in.
 *
 * Observed play is wOBA for a bat and FIP for an arm. Neither can see Speed or
 * the staff-stamina share, so those terms must sit outside the blend: the
 * reference sets each series' level (the model's mean over the field) and each
 * card's own zero, and with the terms in both, a card's term came out as
 * (1 - w)·its own + w·the field's mean, w = n/(n+K). At the own-series K
 * (1,300 PA / 900 BF) a card with 3,000 on record kept 30% of its own term.
 * /build's reference never carried the terms; env-roster's and Card Fit's did,
 * so the two priced the same card differently (found 2026-11-12: Evan Phillips,
 * Stamina 10, +0.4 on the CLI and -4.1 on /build; Dizzy Trout, Stamina 104,
 * 3.4 and 7.5; Trea Turner, Speed 120, 1.9 and 5.7). It also undid part of
 * the 11-01 pen fix: the objective takes the full stamina term back out of a
 * pen slot, and the map held a shrunken one. Every caller that blends builds
 * its reference here.
 */
export function referenceFits(pool: readonly EnvFitInput[], o: EnvFitOptions): EnvFits {
  return envFitMaps(pool, { ...o, tournamentTerms: false, cardTerms: o.cardTerms ?? CARD_TERMS, observed: undefined, runsOnly: true });
}

export function envFitMaps(pool: readonly EnvFitInput[], o: EnvFitOptions): EnvFits {
  const defWeight = o.defWeight ?? 0.17;
  const envLeft = solveSide(o.era, o.park, 1);
  const envRight = solveSide(o.era, o.park, 0);
  const envPitch = solveSide(o.era, o.park, o.leagueLhbShare ?? 0.35);

  const useV4 = o.challengerV4 ?? (o.challengerV2 == null && o.challengerV3 == null && V4);
  const shifts = new Map<number, number>();
  const useV3 = (useV4 || (o.challengerV3 ?? (o.challengerV2 == null && process.env.OOTP_CHALLENGER_V3 === "1")))
    && o.calibrate !== false && o.eraYear != null;
  const useV2 = useV3 || (o.challengerV2 ?? (process.env.OOTP_CHALLENGER_V2 === "1"));

  /** Runs above a league-average card per 700 PA, on one board. */
  const runsOf = (c: EnvFitInput, board: "R" | "L"): number | null => {
    if (c.isPitcher) {
      const vL = pitcherRates(c.ratings, envPitch.rates, "vL");
      const vR = pitcherRates(c.ratings, envPitch.rates, "vR");
      if (!vL || !vR) return null;
      const rL = -cardRuns(vL, envPitch), rR = -cardRuns(vR, envPitch);
      /**
       * How the arm is used, which no rating states. A reliever faces a lineup
       * once and never turns it over, and beats his ratings by ~4-5 runs per 700
       * batters faced where a starter misses by ~1 (roleRuns). cardRuns is runs
       * ALLOWED, these are runs SAVED, so the adjustment subtracts.
       */
      const role = -roleRuns(c.role, c.ratings["Stamina"]) * (o.roleTrust ?? (useV3 ? .25 : 1));
      // A starter faces both hands; the vs-LHP board is the pure-left read.
      const pl = o.pitchLhbShare ?? pitchLhbShareFor(c.throws);
      const blend = pl * rL + (1 - pl) * rR;
      /**
       * A PITCHER'S SPLIT IS MOSTLY NOISE, and acting on a small one is worse
       * than not acting. Checked against 3.3M league plate appearances with the
       * vL and vR lines kept separate (pnpm split:check): where the model puts a
       * pitcher's vL-vR gap under 10 runs per 700, it names the better side 46%
       * and 41% of the time — below chance. Only past 10 runs does it get there
       * (75%, then 100% on the 15-25 band).
       *
       * Hitters are a different story and are left alone: 75% overall, rising
       * cleanly to 100% above 25 runs, and their split is 87% as reliable as
       * their level — within noise of no shrinkage at all.
       *
       * So the pitcher's split is pulled toward the both-hands read by the ratio
       * of the two correlations, 0.382 / 0.577. That keeps a genuinely large
       * platoon arm large while flattening the small calls the data says carry
       * nothing.
       */
      return role + blend + SPLIT_TRUST * ((board === "L" ? rL : blend) - blend);
    }
    const env = batsLeftOn(c.bats, board) ? envLeft : envRight;
    const rates = hitterRates(c.ratings, env.rates, board === "R" ? "vR" : "vL");
    return rates ? cardRuns(rates, env) : null;
  };

  const runsR = new Map<number, number>(), runsL = new Map<number, number>();
  const K = o.observedK ?? OBS_K_DEFAULT;
  const slopeHit = o.calibrate === false ? 1 : calibrationSlope("hit");
  // Arms spread wider in mid-century environments than the 2010-frame slope allows (calibration.ts ARM_ERA_SPREAD).
  const slopePit = o.calibrate === false ? 1 : calibrationSlope("pit") * armEraSpread(o.eraYear);
  // Era correction for bats: per rating point, per board, from the model's own calibrated line here.
  const lineOf = (env: Env) => Object.fromEntries(marginalRatings(env, "hit").map((v) => [v.rating, v.runs * slopeHit]));
  const ppR = o.calibrate !== false && o.eraYear != null ? eraCorrectionPerPoint(o.eraYear, lineOf(envRight)) : null;
  const ppL = o.calibrate !== false && o.eraYear != null ? eraCorrectionPerPoint(o.eraYear, lineOf(envLeft)) : null;
  const eraFix = (c: EnvFitInput, board: "R" | "L"): number => {
    if (c.isPitcher) return o.calibrate === false ? 0 : armRatingFix(o.eraYear, c.ratings);
    const pp = board === "R" ? ppR : ppL;
    if (!pp) return 0;
    let d = 0;
    for (const r of Object.keys(pp)) {
      const v = trustedSplit(r, c.ratings[r], c.ratings[`${ERA_SPLIT_KEY[r]} v${board}`]) ?? c.ratings[r];
      if (v != null) d += pp[r] * (v - ERA_AVERAGE_RATING);
    }
    return d + powerCurveRuns(o.eraYear, c.ratings[`Power v${board}`] ?? c.ratings.Power);
  };
  // The park's hand offset against the field's mixed park, on one set of run weights (calibration.ts PARK_HAND_TRUST).
  const handOff = { L: 0, R: 0 };
  if (o.park && o.calibrate !== false) {
    const share = o.leagueLhbShare ?? 0.35;
    const w = linearWeights(applyPark(o.era, blendPark(o.park, share)));
    const at = (s: number) => runsPerPa(applyPark(o.era, blendPark(o.park!, s)), w);
    const mix = at(share);
    handOff.L = PARK_HAND_TRUST * (at(1) - mix) * 700;
    handOff.R = PARK_HAND_TRUST * (at(0) - mix) * 700;
  }
  const cardTerms = o.cardTerms ?? (o.tournamentTerms ? CARD_TERMS : NO_TERMS);
  const extra = (c: EnvFitInput, board: "R" | "L"): number => {
    if (o.calibrate === false) return 0;
    const term = (o.tournamentTerms ? tournamentTermRuns(c) : 0) + cardTermRuns(c, board, cardTerms);
    if (!c.isPitcher) return (batsLeftOn(c.bats, board) ? handOff.L : handOff.R) + term;
    /**
     * An arm works both sides of the park too. His lines are priced in the
     * field's mixed park (envPitch), so without this a right-hander, who sees
     * half his batters from the left, was charged the mixed park for all of
     * them. He gets the same hand offsets a bat does, at the same trust, blended
     * by the share of lefties his hand faces: a run a park gives the batter is a
     * run it takes from the pitcher facing him. At the default shares a
     * left-hander's offset is about nil (he sees 35% lefties, the mix), so the
     * change moves right-handers against left-handers. 1945 Fenway, 1948 RE
     * (0.94 R/G toward right-handed bats): a right-hander +1.0 runs per 700 on
     * a left-hander; 1911 Polo Grounds +1.9; 2026 PNC Field (toward left-handed
     * bats) -1.3. Raised by L.J. 2026-12-07 on Daily Low Gold Only.
     */
    const pl = o.pitchLhbShare ?? pitchLhbShareFor(c.throws);
    const both = pl * handOff.L + (1 - pl) * handOff.R;
    return term - (board === "R" ? both : both + SPLIT_TRUST * (handOff.L - both));
  };
  for (const c of pool) {
    let r = runsOf(c, "R"), l = runsOf(c, "L");
    if (c.isPitcher) { if (slopePit !== 1) { if (r != null) r *= slopePit; if (l != null) l *= slopePit; } }
    // Bats: the straight slope, or the bend when it is switched on (calibration.ts calibratedHitRuns).
    else if (o.calibrate !== false) {
      const co = { straight: o.capped === true };
      if (r != null) r = calibratedHitRuns(r, undefined, co); if (l != null) l = calibratedHitRuns(l, undefined, co);
    }
    if (r != null) r += eraFix(c, "R") + extra(c, "R");
    if (l != null) l += eraFix(c, "L") + extra(c, "L");
    if (useV2 && o.calibrate !== false && o.eraYear != null) {
      if (r != null) r += v2Adjustment(c, o.eraYear, "R", o.pitchLhbShare ?? undefined);
      if (l != null) l += v2Adjustment(c, o.eraYear, "L", o.pitchLhbShare ?? undefined);
    }
    if (useV3 && c.isPitcher) {
      const adjustment = v3Adjustment(c, o.park, o.pitchLhbShare ?? undefined) * (V5 && useV4 ? .35 : 1);
      if (r != null) r += adjustment;
      if (l != null) l += adjustment;
    }
    const ob = o.observed?.get(c.cardId);
    if (ob && r != null && l != null) { const shift = observedShift(r, l, ob, K, c.isPitcher); if (useV4) shifts.set(c.cardId, shift); r += shift; l += shift; }
    if (r != null) runsR.set(c.cardId, r);
    if (l != null) runsL.set(c.cardId, l);
  }

  /** Hitters and pitchers are ranked in their own populations, then merged. */
  const board = (runs: Map<number, number>): Map<number, number> => {
    const hit = new Map<number, number>(), pit = new Map<number, number>();
    for (const c of pool) {
      const v = runs.get(c.cardId);
      if (v == null) continue;
      (c.isPitcher ? pit : hit).set(c.cardId, v);
    }
    const defAll = new Map<number, number>();
    for (const c of pool) if (!c.isPitcher && hit.has(c.cardId)) defAll.set(c.cardId, bestDef(c.ratings));
    const hitPct = composite(percentileMap(hit), percentileMap(defAll), defWeight);
    return new Map([...hitPct, ...percentileMap(pit)]);
  };

  const at = (runs: Map<number, number>): Record<string, Map<number, number>> => {
    const out: Record<string, Map<number, number>> = {};
    for (const pos of [...HIT_POS, "DH"]) {
      const off = new Map<number, number>(), def = new Map<number, number>();
      for (const c of pool) {
        if (c.isPitcher) continue;
        const v = runs.get(c.cardId);
        if (v == null) continue;
        const posRating = c.ratings[`Pos Rating ${pos}`] ?? 0;
        if (pos !== "DH" && posRating <= 0) continue;
        if (posRating < posFloorAt(o.minPosRating, pos)) continue;
        off.set(c.cardId, v + (useV4 ? rangeRuns(pos,c.ratings) : 0));
        def.set(c.cardId, pos === "DH" ? 0 : posRating);
      }
      // DH is offence only, exactly as roster-fill scores it.
      out[pos] = pos === "DH"
        ? percentileMap(off)
        : composite(percentileMap(off), percentileMap(def), defWeight);
    }
    return out;
  };

  if (o.runsOnly) return { fitR: new Map(), fitL: new Map(), atR: {}, atL: {}, runsR, runsL, shifts, envLeft, envRight, envPitch };
  return {
    fitR: board(runsR), fitL: board(runsL),
    atR: at(runsR), atL: at(runsL),
    runsR, runsL, shifts, envLeft, envRight, envPitch,
  };
}
