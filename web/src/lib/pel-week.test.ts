import { test } from "node:test";
import assert from "node:assert/strict";
import { inWeek, type PelWeek } from "./pel-week";
import { leagueLineups } from "./analytics/league-lineup";

const week: PelWeek = { end: "2026-12-20", lhp: .454, hits: { "82100|vR|L|100|100|100|100|100": -2 }, arms: {}, parks: {} };
test("PEL snapshot expires at Chicago Monday midnight", () => {
  assert.ok(!inWeek(week, new Date("2026-12-14T05:59:59Z")));
  assert.ok(inWeek(week, new Date("2026-12-14T06:00:00Z")));
  assert.ok(inWeek(week, new Date("2026-12-21T05:59:59Z")));
  assert.ok(!inWeek(week, new Date("2026-12-21T06:00:00Z")));
});
test("PEL forecasts follow the card and split, with no spillover into HD or edited faces", () => {
  const ratings = Object.fromEntries(["vL","vR"].flatMap(s => ["Power","Gap","Eye","BABIP","Avoid K"].map(k => [k+" "+s, 100])));
  const base = { id: 1, cardId: 82100, label: "sample", bats: "L", ratings };
  const hitters = [base, {...base, id: 2, cardId: 82101}, {...base, id: 3, ratings: {...ratings, "Power vR": 111}}];
  for (const family of ["PEL", "HD"] as const) {
    const a = leagueLineups(hitters,{year:2010,family}).runs;
    const b = leagueLineups(hitters,{year:2010,family,week}).runs;
    for (const {id} of hitters) {
      assert.equal(b.get(id)!.vL,a.get(id)!.vL);
      assert.ok(a.get(id)!.vR != null);
      assert.equal(b.get(id)!.vR,family === "PEL" && id === 1 ? -2 : a.get(id)!.vR);
    }
  }
});
