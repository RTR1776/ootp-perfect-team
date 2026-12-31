import test from "node:test";
import assert from "node:assert/strict";
import { bestLeagueBats, type LeagueBat } from "./league-exact";
import { highs } from "./highs-load";

/** A small league: four slots, seven bats, five carried. Every legal set is tried by hand. */
const SLOTS = ["C", "SS", "LF", "DH"];
function pool(seed: number): { bats: LeagueBat[]; cell: (id: number, slot: string, h: "vR" | "vL") => number } {
  let s = seed; const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  const bats = Array.from({ length: 7 }, (_, id): LeagueBat => ({
    id, player: id === 6 ? "p0" : `p${id}`,
    ratings: { "Pos Rating C": id < 3 ? 80 : 0, "Pos Rating SS": id >= 2 && id < 5 ? 80 : 0, "Pos Rating LF": 80 },
  }));
  const v = new Map<string, number>();
  for (const b of bats) for (const h of ["vR", "vL"]) for (const x of SLOTS)
    v.set(`${b.id}|${x}|${h}`, x !== "DH" && !b.ratings[`Pos Rating ${x}`] ? -Infinity : rnd() * 40 - 10);
  return { bats, cell: (id, x, h) => v.get(`${id}|${x}|${h}`)! };
}
const sets = (n: number, k: number, from = 0): number[][] => k === 0 ? [[]] : Array.from({ length: n - from }, (_, i) => from + i).flatMap((i) => sets(n, k - 1, i + 1).map((r) => [i, ...r]));
const lineup = (ids: number[], i: number, f: (id: number, slot: string) => number): number =>
  i === SLOTS.length ? 0 : Math.max(...ids.map((id) => f(id, SLOTS[i]) + lineup(ids.filter((x) => x !== id), i + 1, f)), -Infinity);

test("the league's hitters: the best set and both lineups, against every legal set by hand", async () => {
  const solver = await highs();
  for (let seed = 1; seed <= 12; seed++) {
    const { bats, cell } = pool(seed), lhp = 0.35;
    const best = Math.max(...sets(7, 5)
      .filter((r) => !(r.includes(0) && r.includes(6)))
      .filter((r) => ["C", "SS"].every((p) => r.filter((i) => bats[i].ratings[`Pos Rating ${p}`] >= 60).length >= 2))
      .map((r) => (1 - lhp) * lineup(r, 0, (i, x) => cell(i, x, "vR")) + lhp * lineup(r, 0, (i, x) => cell(i, x, "vL"))));
    const got = bestLeagueBats(solver, bats, SLOTS, lhp, cell, { size: 5, cover: ["C", "SS"] });
    assert.ok(got, `seed ${seed}: no answer`);
    assert.equal(got.ids.length, 5);
    assert.ok(Math.abs(got.runs - best) < 0.02, `seed ${seed}: ${got.runs} against ${best}`);
  }
});

test("the league's hitters: a kept man stays, and an impossible cover has no answer", async () => {
  const solver = await highs(), { bats, cell } = pool(3);
  for (const b of bats) assert.ok(bestLeagueBats(solver, bats, SLOTS, 0.35, cell, { size: 5, cover: [], keep: [b.id] })!.ids.includes(b.id));
  assert.equal(bestLeagueBats(solver, bats, SLOTS, 0.35, cell, { size: 5, cover: ["CF"], coverFloor: 60 }), null);
});
