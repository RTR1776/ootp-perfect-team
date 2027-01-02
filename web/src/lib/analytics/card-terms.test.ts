import assert from "node:assert/strict";
import test from "node:test";
import { CARD_TERMS, NO_TERMS, VARIANT_RUNS, cardTermRuns, termNames } from "./card-terms";
import { envFitMaps, referenceFits, type EnvFitInput } from "./env-fit";
import { eraTable } from "./tournament-env";

const ALL = { variant: true, hand: true };
const bat = (cardId: number, bats: string, variant?: boolean): EnvFitInput => ({
  cardId, isPitcher: false, bats, throws: "R", variant,
  ratings: Object.fromEntries(["BABIP", "Gap", "Power", "Eye", "Avoid K"].flatMap((k) => [[k === "Avoid K" ? "Avoid Ks" : k, 90], [`${k} vL`, 90], [`${k} vR`, 90]])),
});
const arm: EnvFitInput = { cardId: -9, isPitcher: true, bats: "L", throws: "R", role: "SP", ratings: Object.fromEntries(["Stuff", "Control", "pHR", "pBABIP"].flatMap((k) => [[k, 90], [`${k} vL`, 90], [`${k} vR`, 90]])) };
const pool = [bat(1, "R"), bat(2, "L"), bat(3, "S"), bat(-4, "R"), bat(-5, "R", false), bat(6, "R", true), arm];
const o = { era: eraTable["2010"].rates, park: null, eraYear: 2010 };
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} v ${b}`);

test("off unless asked for", { skip: !!(process.env.NEXT_PUBLIC_OOTP_VARIANT_TERM || process.env.NEXT_PUBLIC_OOTP_HAND_TERM) }, () => {
  assert.deepEqual(CARD_TERMS, NO_TERMS);
  assert.deepEqual(termNames(ALL), ["variant", "hand"]);
});

test("the flag says which copy it is; without one a negative id is the variant", () => {
  const v = (c: EnvFitInput) => cardTermRuns(c, "R", { variant: true, hand: false });
  assert.equal(v(bat(-4, "R")), VARIANT_RUNS.hit);
  assert.equal(v(bat(-5, "R", false)), 0, "a base copy the builder carries under a negative id");
  assert.equal(v(bat(6, "R", true)), VARIANT_RUNS.hit);
  assert.equal(v(arm), VARIANT_RUNS.pit);
});

test("on the boards: the right runs, for tournaments and the record's reference, never for the league tools", () => {
  const off = envFitMaps(pool, { ...o, tournamentTerms: true, cardTerms: NO_TERMS }), on = envFitMaps(pool, { ...o, tournamentTerms: true, cardTerms: ALL });
  const ref0 = referenceFits(pool, { ...o, cardTerms: NO_TERMS }), ref = referenceFits(pool, { ...o, cardTerms: ALL });
  for (const c of pool) {
    for (const b of ["R", "L"] as const) {
      const m = b === "R" ? "runsR" : "runsL" as const, want = cardTermRuns(c, b, ALL);
      near(on[m].get(c.cardId)! - off[m].get(c.cardId)!, want);
      near(ref[m].get(c.cardId)! - ref0[m].get(c.cardId)!, want);
    }
  }
  near(on.runsR.get(2)! - on.runsR.get(1)!, 1.82); near(on.runsL.get(2)! - on.runsL.get(1)!, -1.58);
  // No tournamentTerms and no cardTerms: the league tools' call.
  const league = envFitMaps(pool, o), plain = envFitMaps(pool, { ...o, cardTerms: NO_TERMS });
  for (const c of pool) near(league.runsR.get(c.cardId)!, plain.runsR.get(c.cardId)!);
  const raw = envFitMaps(pool, { ...o, calibrate: false, cardTerms: ALL }), raw0 = envFitMaps(pool, { ...o, calibrate: false });
  near(raw.runsR.get(2)!, raw0.runsR.get(2)!);
});
