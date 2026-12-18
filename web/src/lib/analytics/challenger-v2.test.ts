import { test } from "node:test";
import assert from "node:assert/strict";
import { v2Adjustment } from "./challenger-v2";
import model from "@/data/challenger-v2.json";

function example(isPitcher: boolean) {
  const ratings: Record<string, number> = {};
  for (const name of (isPitcher ? model.pit : model.bat).names) {
    ratings[name + " vL"] = 110;
    ratings[name + " vR"] = 110;
  }
  return { isPitcher, ratings, throws: "R" };
}
test("V2 centers at 110, isolates batter sides and respects the era boundary", () => {
  const c = example(false);
  c.ratings["Power vR"] = 140;
  assert.equal(v2Adjustment(c, 1994, "L"), 0);
  const power = model.bat.co.map(a => a[2]);
  const value = (b: number[]) => 30*(b[0]+b[1]+b[2])+20*b[3];
  for (const [year,band] of [[1993,3],[1994,4]]) {
    const expected = (value(power[0])+value(power[band]))/80;
    assert.ok(Math.abs(v2Adjustment(c, year, "R")-expected) < 1e-8);
  }
  delete c.ratings["Eye vR"];
  assert.equal(v2Adjustment(c, 1994, "R"), 0);
});
test("V2 mixes arms by opposition and limits extrapolation", () => {
  const c = example(true);
  c.ratings["Stuff vL"] = 250;
  const left = v2Adjustment(c, 2010, "R", 1);
  assert.notEqual(left, 0);
  c.ratings["Stuff vL"] = 310;
  assert.equal(v2Adjustment(c, 2010, "R", .5), left/2);
  assert.equal(v2Adjustment(c, 2010, "L", 0), left*.66);
});
