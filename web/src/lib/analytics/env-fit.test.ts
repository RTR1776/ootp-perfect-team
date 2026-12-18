import { v2Adjustment } from "./challenger-v2";
import { test } from "node:test";
import assert from "node:assert/strict";
import { armReads, envFitMaps, PITCH_LHB_SHARE, pitchLhbShareFor } from "./env-fit";
import { armEraSpread, armRatingFix, eraBand, eraCorrectionPerPoint, powerCurveRuns } from "./calibration";
import { FIELDING_CALIBRATION, FIELDING_FIT, LEAGUE_FIELDING_CALIBRATION, fieldingRuns, leagueFieldingRuns } from "./fielding";
import { eraTable } from "./tournament-env";

const bat = (id: number, over: Record<string, number>) => {
  const r: Record<string, number> = {};
  for (const k of ["Avoid Ks", "Eye", "Power", "Gap", "BABIP"]) for (const s of ["", " vL", " vR"]) r[(s ? k.replace("Avoid Ks", "Avoid K") : k) + s] = 110;
  for (const [k, v] of Object.entries(over)) { r[k] = v; r[k.replace("Avoid Ks", "Avoid K") + " vL"] = v; r[k.replace("Avoid Ks", "Avoid K") + " vR"] = v; }
  return { cardId: id, isPitcher: false, bats: "R", throws: null, ratings: r };
};

test("the era correction pays BABIP what play returned, leaves an average card alone, and widens arms only by the era spread", () => {
  const era = eraTable["1975"] ?? eraTable["0"];
  const pool = [bat(1, { BABIP: 150 }), bat(2, { Power: 150 }), bat(3, {}), { cardId: 4, isPitcher: true, bats: null, throws: null, role: "SP", ratings: { Stuff: 120, Control: 120, pHR: 120, pBABIP: 120, "Stuff vL": 120, "Control vL": 120, "pHR vL": 120, "pBABIP vL": 120, "Stuff vR": 120, "Control vR": 120, "pHR vR": 120, "pBABIP vR": 120 } }];
  const plain = envFitMaps(pool, { era: era.rates, park: null });
  const opts = { era: era.rates, park: null, eraYear: 1975 };
  const fixed = envFitMaps(pool, { ...opts, challengerV2: false });
  const challenger = envFitMaps(pool, { ...opts, challengerV2: true });
  for (const c of pool) {
    const delta = challenger.runsR.get(c.cardId)! - fixed.runsR.get(c.cardId)!;
    assert.ok(Math.abs(delta - v2Adjustment(c, 1975, "R")) < 1e-9);
  }
  const gain = (id: number) => fixed.runsR.get(id)! - plain.runsR.get(id)!;
  assert.ok(gain(1) > 2, `BABIP card gains ${gain(1)}`);
  assert.ok(gain(1) > gain(2), "BABIP is the under-priced rating in 1961-76 play");
  assert.ok(Math.abs(gain(3)) < 1e-9, "an average card is the zero");
  assert.ok(Math.abs(fixed.runsR.get(4)! - (armEraSpread(1975) * plain.runsR.get(4)! + armRatingFix(1975, pool[3].ratings))) < 1e-9, "arms get the era spread and the rating fix, nothing else");
  assert.ok(armRatingFix(1975, pool[3].ratings) > 0, "a 120 Stuff / 120 pHR arm gains in 1975");
  assert.equal(armRatingFix(1975, { Stuff: 92, pHR: 100 }), 0, "an average arm is the zero");
  assert.equal(armRatingFix(null, pool[3].ratings), 0);
  assert.equal(armEraSpread(1975), 1.5);
  assert.equal(armEraSpread(1985), 1.3);
  assert.equal(armEraSpread(2010), 1);
  assert.equal(armEraSpread(1930), 1);
  assert.equal(armEraSpread(null), 1);
  assert.equal(eraBand(1975)?.band, "Expansion");
  assert.equal(eraBand(null), null);
  const pp = eraCorrectionPerPoint(1975, { Power: 1.58, BABIP: 1.06 })!;
  assert.ok(Math.abs(pp.BABIP - 0.099) < 1e-3 && Math.abs(pp.Power - 0.055) < 1e-3);
  const off = envFitMaps(pool, { era: era.rates, park: null, eraYear: 1975, calibrate: false });
  assert.equal(off.runsR.get(1), envFitMaps(pool, { era: era.rates, park: null, calibrate: false }).runsR.get(1), "calibrate:false switches the correction off too");
});

test("observed play moves a variant by the base card's deviation, not back to the base card's level", () => {
  const era = eraTable["2010"] ?? eraTable["0"];
  const base = bat(10, { Power: 120, Eye: 115 });
  const variant = { ...bat(10, { Power: 129, Eye: 124 }) }; // same card id, the owned variant's ratings
  const plainBase = envFitMaps([base], { era: era.rates, park: null });
  const plainVar = envFitMaps([variant], { era: era.rates, park: null });
  const both = (f: typeof plainBase) => 0.7 * f.runsR.get(10)! + 0.3 * f.runsL.get(10)!;
  const model = both(plainBase);
  const boost = both(plainVar) - model;
  assert.ok(boost > 1, `a +9 Power / +9 Eye variant is worth runs (${boost.toFixed(2)})`);

  // 50,000 PA of play, 4 runs better than the base card's ratings say.
  const obs = { runs: model + 4, n: 50_000 };
  const w = obs.n / (obs.n + 5000);

  // Base card: with or without the reference, the same shift as the old level blend.
  const old = (obs.n * obs.runs + 5000 * model) / (obs.n + 5000);
  const b1 = envFitMaps([base], { era: era.rates, park: null, observedK: 5000, observed: new Map([[10, obs]]) });
  const b2 = envFitMaps([base], { era: era.rates, park: null, observedK: 5000, observed: new Map([[10, { ...obs, model }]]) });
  assert.ok(Math.abs(both(b1) - old) < 1e-9 && Math.abs(both(b2) - old) < 1e-9, "base card unchanged");

  // Variant: its own model plus the base card's +4, weighted. The level blend kept only (1 - w) of the boost.
  const v = envFitMaps([variant], { era: era.rates, park: null, observedK: 5000, observed: new Map([[10, { ...obs, model }]]) });
  assert.ok(Math.abs(both(v) - (model + boost + w * 4)) < 1e-9, "variant keeps its boost");
  const vOld = envFitMaps([variant], { era: era.rates, park: null, observedK: 5000, observed: new Map([[10, obs]]) });
  assert.ok(Math.abs(both(vOld) - (model + (1 - w) * boost + w * 4)) < 1e-9, "without the reference, the level blend (the old behaviour)");
});

test("Power's log curve: more for big power, less for none, nothing in deadball or for an average card", () => {
  const pool = [bat(1, { Power: 220 }), bat(2, { Power: 1 }), bat(3, {})];
  const era = eraTable["2010"] ?? eraTable["0"];
  const plain = envFitMaps(pool, { era: era.rates, park: null, eraYear: 2010 });
  assert.ok(Math.abs(powerCurveRuns(2010, 220) - 3.8 * Math.log(2)) < 1e-9);
  assert.equal(powerCurveRuns(2010, 1), powerCurveRuns(2010, 20), "floored at 20");
  assert.equal(powerCurveRuns(1915, 220), 0, "deadball is left alone");
  assert.equal(powerCurveRuns(2010, 110), 0);
  assert.equal(powerCurveRuns(null, 220), 0);
  const lin = (id: number) => plain.runsR.get(id)!;
  assert.ok(lin(1) - lin(3) > powerCurveRuns(2010, 220) - 1e-9, "the curve adds to what the era line already pays");
});

test("glove runs carry the per-position calibration: tournament prices in fieldingRuns, the old ones in league play", () => {
  const cf = FIELDING_FIT.positions.CF;
  const raw = (cf.mean + 20 - cf.mean) * cf.slope * FIELDING_FIT.runsPerZR;
  assert.ok(Math.abs(fieldingRuns("CF", cf.mean + 20) - raw * FIELDING_CALIBRATION.CF) < 1e-9, "tournaments price gloves on FIELDING_CALIBRATION");
  assert.ok(Math.abs(leagueFieldingRuns("CF", cf.mean + 20) - raw * LEAGUE_FIELDING_CALIBRATION.CF) < 1e-9);
  assert.equal(LEAGUE_FIELDING_CALIBRATION.CF, 2 * FIELDING_CALIBRATION.CF, "league CF is doubled (held out 38/40 on runs allowed)");
  assert.ok(Math.abs(LEAGUE_FIELDING_CALIBRATION.SS - 0.7 * FIELDING_CALIBRATION.SS) < 1e-9, "every other league spot at 0.7 of the old price (league compression)");
  assert.equal(FIELDING_CALIBRATION["1B"], 1);
  assert.equal(fieldingRuns("CF", cf.mean), 0, "the field mean is still the zero");
});

test("tournament team weights: gloves and pitching against a bat run", async () => {
  const { teamWeights } = await import("./calibration");
  for (const y of [2010, 2024, null]) assert.deepEqual(teamWeights(y), { def: 2, frm: 1, pit: 2, sp: 1.5, rp: 1.75 }, `2010+ in ${y}: pen = starters x pLi 1.17`);
  for (const y of [1920, 1970]) assert.deepEqual(teamWeights(y), { def: 2, frm: 1, pit: 2, sp: 1.5, rp: 1.73 }, `pre-1977 in ${y}: pen = starters x pLi 1.156`);
  assert.deepEqual(teamWeights(1985), { def: 1.25, frm: 0.5, pit: 2, sp: 1, rp: 1.21 }, "1977–93: pen = starters x pLi 1.209 (L.J. 12-17; card-level RP slope = SP slope)");
  assert.deepEqual(teamWeights(2000), { def: 1.25, frm: 0.5, pit: 2, sp: 1.25, rp: 1.4 }, "1994–2009: pen = starters x pLi 1.123 (12-17)");
});

test("park hand offset: a lefty loses and a righty gains where the park suppresses lefties, and nothing without a park", () => {
  const era = eraTable["1970"] ?? eraTable["0"];
  const lefty = { ...bat(21, {}), bats: "L" }, righty = { ...bat(22, {}), bats: "R" };
  const park = { team: null, avgL: 0.862, avgR: 1.025, hrL: 0.932, hrR: 1.009, d2: 1, d3: 1 };
  const withPark = envFitMaps([lefty, righty], { era: era.rates, park });
  const noPark = envFitMaps([lefty, righty], { era: era.rates, park: null });
  const gap = (f: typeof withPark) => f.runsR.get(22)! - f.runsR.get(21)!;
  assert.ok(gap(withPark) - gap(noPark) > 3, `the righty gains on the lefty at a lefty-suppressing park (${(gap(withPark) - gap(noPark)).toFixed(1)})`);
  const rawPark = envFitMaps([lefty, righty], { era: era.rates, park, calibrate: false });
  const rawNone = envFitMaps([lefty, righty], { era: era.rates, park: null, calibrate: false });
  assert.ok(Math.abs(gap(rawPark) - gap(rawNone)) < (gap(withPark) - gap(noPark)) / 2, "calibrate:false does not add the offset");
});

test("tournament terms: Speed for bats and staff stamina for arms, only when asked", async () => {
  const { SPEED_RUNS_PER_POINT, SPEED_CENTER, STAMINA_RUNS_PER_POINT, STAMINA_CENTER } = await import("./calibration");
  const era = eraTable["2010"] ?? eraTable["0"];
  const fast = { ...bat(31, {}), ratings: { ...bat(31, {}).ratings, Speed: SPEED_CENTER + 20 } };
  const arm = { cardId: 32, isPitcher: true, bats: null, throws: null, role: "SP", ratings: { Stuff: 100, Control: 100, pHR: 100, pBABIP: 100, "Stuff vL": 100, "Control vL": 100, "pHR vL": 100, "pBABIP vL": 100, "Stuff vR": 100, "Control vR": 100, "pHR vR": 100, "pBABIP vR": 100, Stamina: STAMINA_CENTER + 30 } };
  const on = envFitMaps([fast, arm], { era: era.rates, park: null, tournamentTerms: true });
  const off = envFitMaps([fast, arm], { era: era.rates, park: null });
  assert.ok(Math.abs(on.runsR.get(31)! - off.runsR.get(31)! - 20 * SPEED_RUNS_PER_POINT) < 1e-9);
  assert.ok(Math.abs(on.runsR.get(32)! - off.runsR.get(32)! - 30 * STAMINA_RUNS_PER_POINT) < 1e-9);
});

test("observedShift takes a per-side K", async () => {
  const { observedShift } = await import("./env-fit");
  const ob = { runs: 10, n: 1100, model: 0 };
  assert.ok(Math.abs(observedShift(0, 0, ob, { hit: 1300, pit: 1100 }, true) - 5) < 1e-9, "arms: 1100 BF is half weight");
  assert.ok(Math.abs(observedShift(0, 0, ob, { hit: 1300, pit: 1100 }, false) - 10 * 1100 / 2400) < 1e-9);
});

test("the observed blend leaves Speed and Stamina whole when the reference is referenceFits", async () => {
  const { referenceFits, tournamentTermRuns } = await import("./env-fit");
  const era = eraTable["2010"] ?? eraTable["0"];
  const speedy = (id: number, speed: number) => ({ ...bat(id, {}), ratings: { ...bat(id, {}).ratings, Speed: speed } });
  const armOf = (id: number, stamina: number) => {
    const r: Record<string, number> = { Stamina: stamina };
    for (const k of ["Stuff", "Control", "pHR", "pBABIP"]) for (const s of ["", " vL", " vR"]) r[k + s] = 100;
    return { cardId: id, isPitcher: true, bats: null, throws: null, role: "SP", ratings: r };
  };
  // Alike but for the one rating play cannot see.
  const bats = [speedy(41, 20), speedy(42, 60), speedy(43, 120)];
  const arms = [armOf(51, 10), armOf(52, 70), armOf(53, 104)];
  const pool = [...bats, ...arms];
  const o = { era: era.rates, park: null, roleTrust: 0.25, tournamentTerms: true };
  const K = { hit: 1300, pit: 900 }, n = 3000;

  // Every card played exactly at its field's level, as observed-blend builds it:
  // runs = the reference's mean over the field, model = the card's own reference.
  const blendedOn = (ref: { runsR: Map<number, number>; runsL: Map<number, number> }) => {
    const both = (id: number) => 0.7 * ref.runsR.get(id)! + 0.3 * ref.runsL.get(id)!;
    const observed = new Map<number, { runs: number; n: number; model: number }>();
    for (const field of [bats, arms]) {
      const level = field.reduce((s, c) => s + both(c.cardId), 0) / field.length;
      for (const c of field) observed.set(c.cardId, { runs: level, n, model: both(c.cardId) });
    }
    return envFitMaps(pool, { ...o, observed, observedK: K });
  };
  const right = blendedOn(referenceFits(pool, o));
  const wrong = blendedOn(envFitMaps(pool, o)); // the reference env-roster and Card Fit built until 2026-11-12

  const termGap = (a: (typeof pool)[number], b: (typeof pool)[number]) => tournamentTermRuns(a) - tournamentTermRuns(b);
  const gap = (f: typeof right, a: number, b: number) => f.runsR.get(a)! - f.runsR.get(b)!;
  assert.ok(termGap(bats[2], bats[0]) > 3 && termGap(arms[2], arms[0]) > 10, "the terms are worth runs here");
  // Right: the whole term rides on top of the blend, whatever the sample.
  assert.ok(Math.abs(gap(right, 43, 41) - termGap(bats[2], bats[0])) < 1e-9, "Speed is kept whole");
  assert.ok(Math.abs(gap(right, 53, 51) - termGap(arms[2], arms[0])) < 1e-9, "Stamina is kept whole");
  // Wrong: with the terms in the reference, n/(n+K) of each card's term was blended away.
  assert.ok(Math.abs(gap(wrong, 43, 41) - (1 - n / (n + K.hit)) * termGap(bats[2], bats[0])) < 1e-9);
  assert.ok(Math.abs(gap(wrong, 53, 51) - (1 - n / (n + K.pit)) * termGap(arms[2], arms[0])) < 1e-9);
  // The reference itself carries no term and no blend.
  const ref = referenceFits(pool, { ...o, observed: new Map([[41, { runs: 50, n: 9999, model: 0 }]]), observedK: K });
  assert.ok(Math.abs(ref.runsR.get(41)! - ref.runsR.get(43)!) < 1e-9, "alike bats read alike in the reference");
  assert.ok(Math.abs(ref.runsR.get(51)! - ref.runsR.get(53)!) < 1e-9, "alike arms read alike in the reference");
});

test("an arm's vL and vR lines are blended by the hand he throws with", () => {
  const era = eraTable["2010"];
  // Strong against left-handed bats, ordinary against right-handed ones.
  const split = (id: number, throws: string | null) => ({
    cardId: id, isPitcher: true, bats: null, throws, role: "SP",
    ratings: { Stuff: 110, Control: 110, pHR: 110, pBABIP: 110, "Stuff vL": 140, "Control vL": 140, "pHR vL": 140, "pBABIP vL": 140, "Stuff vR": 95, "Control vR": 95, "pHR vR": 95, "pBABIP vR": 95, Stamina: 70 },
  });
  const pool = [split(1, "L"), split(2, "R"), split(3, null)];
  const o = { era: era.rates, park: null, roleTrust: 0.25, calibrate: false } as const;
  const byHand = envFitMaps(pool, o).runsR;
  // The same ratings are worth least in a left hand: he sees the fewest left-handed bats.
  assert.ok(byHand.get(1)! < byHand.get(3)! && byHand.get(3)! < byHand.get(2)!, "LHP < unknown < RHP for an arm better against lefties");
  // Each hand's price is the one-share price at that hand's share.
  const at = (share: number) => envFitMaps(pool, { ...o, pitchLhbShare: share }).runsR;
  assert.ok(Math.abs(byHand.get(1)! - at(PITCH_LHB_SHARE.L).get(1)!) < 1e-9);
  assert.ok(Math.abs(byHand.get(2)! - at(PITCH_LHB_SHARE.R).get(2)!) < 1e-9);
  assert.ok(Math.abs(byHand.get(3)! - at(0.45).get(3)!) < 1e-9);
  assert.equal(pitchLhbShareFor("L"), 0.35); assert.equal(pitchLhbShareFor("R"), 0.5); assert.equal(pitchLhbShareFor(undefined), 0.45);
  // An event's own share, when it is set, is the same for every arm.
  const set = at(0.3);
  assert.ok(Math.abs(set.get(1)! - set.get(2)!) < 1e-9 && Math.abs(set.get(2)! - set.get(3)!) < 1e-9);
});

test("armReads recovers an arm's vs-right read from the both-hands and vs-left reads", () => {
  const sides = ["", " vL", " vR"], r: Record<string, number> = { Stamina: 60 };
  for (const [k, v] of Object.entries({ Stuff: 120, Control: 95, pHR: 110, pBABIP: 100 })) for (const s of sides) r[k + s] = s === " vL" ? v - 25 : v;
  const arm = { cardId: 1, isPitcher: true, bats: null, throws: "R", role: "SP", ratings: r };
  const era = eraTable["0"];
  const at = (pl: number) => envFitMaps([arm], { era: era.rates, park: null, pitchLhbShare: pl });
  // pl 1 and pl 0 read the pure vs-left and vs-right lines; the split trust (0.66) pulls each side toward the blend.
  const rL = at(1).runsR.get(1)!, rR = at(0).runsR.get(1)!, pl = pitchLhbShareFor("R");
  const fit = at(pl), blend = pl * rL + (1 - pl) * rR;
  assert.ok(Math.abs(fit.runsR.get(1)! - blend) < 1e-9, "runsR is the blend");
  const reads = armReads(fit.runsR.get(1)!, fit.runsL.get(1)!, pl);
  assert.equal(reads.all, fit.runsR.get(1));
  assert.ok(Math.abs(reads.vL - (blend + 0.66 * (rL - blend))) < 1e-9);
  assert.ok(Math.abs(reads.vR - (blend + 0.66 * (rR - blend))) < 1e-9, `vR ${reads.vR}`);
  assert.ok(reads.vR > reads.all && reads.all > reads.vL, "weaker against lefties here");
});

test("an arm works both sides of the park: in a right-handed park a right-hander gains on a left-hander with the same ratings", async () => {
  const { parkRow } = await import("./runenv-view");
  const park = parkRow("Fenway Park", 1945)!;
  assert.ok(park, "1945 Fenway on file");
  const flat: Record<string, number> = { Stamina: 80 };
  for (const k of ["Stuff", "Control", "pHR", "pBABIP"]) for (const s of ["", " vL", " vR"]) flat[k + s] = 110;
  const arm = (id: number, throws: string) => ({ cardId: id, isPitcher: true, bats: null, throws, role: "SP", ratings: flat });
  const pool = [arm(1, "L"), arm(2, "R")];
  const era = eraTable["1948"] ?? eraTable["0"];
  const o = { era: era.rates, park, leagueLhbShare: 0.35, roleTrust: 0.25 } as const;
  const fit = envFitMaps(pool, o);
  const gap = fit.runsR.get(2)! - fit.runsR.get(1)!;
  assert.ok(gap > 0.5 && gap < 2, `right-hander's edge ${gap}`);
  // No park, no edge: the hands differ only by the park they work in.
  const none = envFitMaps(pool, { ...o, park: null });
  assert.ok(Math.abs(none.runsR.get(2)! - none.runsR.get(1)!) < 1e-9);
  // A left-hander sees the mix (35% lefties), so his offset is about nil: he prices as every arm does at that one share.
  const atMix = envFitMaps(pool, { ...o, pitchLhbShare: 0.35 });
  assert.ok(Math.abs(fit.runsR.get(1)! - atMix.runsR.get(1)!) < 0.05, `left-hander moved ${fit.runsR.get(1)! - atMix.runsR.get(1)!}`);
  // The right-hander is better against lefties here (their side of the park is the pitcher's), and armReads still holds.
  const reads = armReads(fit.runsR.get(2)!, fit.runsL.get(2)!, pitchLhbShareFor("R"));
  assert.ok(reads.vL > reads.vR, `vL ${reads.vL} vR ${reads.vR}`);
});
