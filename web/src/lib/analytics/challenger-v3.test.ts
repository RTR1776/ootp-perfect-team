import { test } from "node:test";
import assert from "node:assert/strict";
import { v3Adjustment } from "./challenger-v3";
import { envFitMaps } from "./env-fit";
import { eraTable } from "./tournament-env";

const card = {cardId: 8, isPitcher: true, throws: "L", bats: "R", role: "RP",
  ratings: {GB: 2, Hold: 69, Stamina: 18, "Stuff vL": 119.3, "Stuff vR": 118.3,
    "Control vL": 83, "Control vR": 84, "pHR vL": 122.6, "pHR vR": 112.8,
    "pBABIP vL": 86, "pBABIP vR": 83}};
const park = {team: null, avgL: 1.019, avgR: 1.025, hrL: .955, hrR: .905, d2: 1, d3: 1};

test("V3 matches the fitted Python model and handles missing inputs", () => {
  assert.ok(Math.abs(v3Adjustment(card, park) - 5.5804839632) < 1e-6);
  assert.equal(v3Adjustment({...card, ratings: {}}, park), 0);
  assert.equal(v3Adjustment({...card, isPitcher: false}, null), 0);
});
test("V3 shifts both pitcher boards once above V2 at optimizer role trust", () => {
  const o = {era: eraTable["0"].rates, eraYear: 2010, roleTrust: .25, park};
  const v2 = envFitMaps([card], {...o, challengerV2: true});
  const v3 = envFitMaps([card], {...o, challengerV3: true});
  for (const k of ["runsL", "runsR"] as const) {
    assert.ok(Math.abs(v3[k].get(8)! - v2[k].get(8)! - v3Adjustment(card, park)) < 1e-6);
  }
});
