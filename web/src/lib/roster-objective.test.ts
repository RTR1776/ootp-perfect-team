import { test } from "node:test";
import assert from "node:assert/strict";
import { rosterObjective } from "./roster-objective";
import { fieldingRuns } from "./analytics/fielding";
import type { FillCard, FillShape } from "./roster-fill";

const card = (id: number, isPitcher: boolean, pos?: [string, number]): FillCard => ({
  cardId: id, name: `c${id}`, val: 80, year: 2000, isPitcher, role: isPitcher ? "SP" : null, cardType: 4,
  ratings: pos ? { [`Pos Rating ${pos[0]}`]: pos[1] } : {}, baseOwned: true, variantOwned: false, variant: false,
});
const shape: FillShape = { lineupPos: ["SS", "DH"], spKeys: ["SP1"], rpKeys: ["CL"], benchKeys: ["BN1"], bats: 3 };

test("the objective weighs boards by LHP share, prices gloves in runs, and discounts the pen and bench", () => {
  const pool = [card(1, false, ["SS", 120]), card(2, false, ["SS", 80]), card(3, true), card(4, true), card(5, false)];
  const runsR = new Map([[1, 10], [2, 20], [3, 8], [4, 6], [5, 4]]);
  const runsL = new Map([[1, 12], [2, 22], [3, 8], [4, 6], [5, 4]]);
  const o = rosterObjective(pool, { shape, runsR, runsL, lhpShare: 0.4, rpWeight: 0.31, benchWeight: 0.1, benchField: 0 });
  const board = { "R:SS": 1, "R:DH": 2, "L:SS": 1, "L:DH": 2, SP1: 3, CL: 4, BN1: 5 };
  const glove = fieldingRuns("SS", 120);
  const expect = 0.6 * (10 + glove + 20) + 0.4 * (12 + glove + 22) + 8 + 0.31 * 6 + 0.1 * 4;
  assert.ok(Math.abs(o.objective(board) - expect) < 1e-9, `${o.objective(board)} vs ${expect}`);
  // The better bat at short loses to the better glove when the glove gap is worth more than the bat gap.
  assert.ok(o.rank("R:SS", pool[0]) > o.rank("R:SS", pool[1]) === glove - fieldingRuns("SS", 80) > 10);
  assert.equal(o.defAt(2, "DH"), 0);
  assert.equal(o.defAt(3, "SS"), 0, "pitchers have no glove term");
});

test("a must-carry card missing from the board costs 1000 runs", () => {
  const pool = [card(1, false), card(2, false)];
  const runs = new Map([[1, 5], [2, 5]]);
  const o = rosterObjective(pool, { shape: { ...shape, lineupPos: ["DH"], spKeys: [], rpKeys: [], benchKeys: [] }, runsR: runs, runsL: runs, mustIds: new Set([2]) });
  assert.ok(o.objective({ "R:DH": 1, "L:DH": 1 }) < -900);
  assert.ok(o.objective({ "R:DH": 2, "L:DH": 2 }) > 0);
});

test("the pen's innings are fixed: more relievers than the field splits the same weight more ways", () => {
  const pool = [card(1, true), card(2, true), card(3, true), card(4, true)];
  const runs = new Map([[1, 10], [2, 10], [3, 10], [4, 10]]);
  const pen = (n: number): FillShape => ({ lineupPos: [], spKeys: ["SP1"], rpKeys: Array.from({ length: n }, (_, i) => `RP${i + 1}`), benchKeys: [], bats: 0 });
  const board = (n: number) => Object.fromEntries([["SP1", 1], ...Array.from({ length: n }, (_, i) => [`RP${i + 1}`, i + 1])]);
  const score = (n: number, field: number | null) => rosterObjective(pool, { shape: pen(n), runsR: runs, runsL: runs, rpWeight: 0.4, spWeight: 1.5, fieldSp: 1, fieldRp: field }).objective(board(n));
  // Measured at a 2-reliever field: 2 or 4 relievers of the same quality are worth the same pen.
  assert.ok(Math.abs(score(2, 2) - score(4, 2)) < 1e-9);
  assert.ok(Math.abs(score(2, 2) - (1.5 * 10 + 2 * 0.4 * 10)) < 1e-9);
  // Without the field's count each arm keeps the measured weight (the old behaviour).
  assert.ok(Math.abs(score(4, null) - (1.5 * 10 + 4 * 0.4 * 10)) < 1e-9);
});

test("the pen tilts mildly to its best arm (CL first) and a big bench shares the bench's PA", async () => {
  const { penTilt, BENCH_SLOTS } = await import("./roster-objective");
  const t5 = penTilt(5, false);
  assert.ok(Math.abs(t5.reduce((a, b) => a + b, 0) - 5) < 1e-9, "mean 1");
  assert.ok(t5[0] > t5[4] && t5[0] < 1.5, `mild tilt on batters alone ${t5.map((x) => x.toFixed(2))}`);
  assert.deepEqual(penTilt(2), [1, 1]);
  const pool = [card(1, false), card(2, false), card(3, false), card(4, false), card(5, false), card(6, false), card(7, false), card(8, false)];
  // 8 is the lineup, worth nothing, so the score is the bench's.
  const runs = new Map(pool.map((c) => [c.cardId, c.cardId === 8 ? 0 : 10]));
  const bench = (n: number): FillShape => ({ lineupPos: ["DH"], spKeys: [], rpKeys: [], benchKeys: Array.from({ length: n }, (_, i) => `BN${i + 1}`), bats: n + 1 });
  const score = (n: number) => rosterObjective(pool, { shape: bench(n), runsR: runs, runsL: runs, benchWeight: 0.1 }).objective({ "R:DH": 8, "L:DH": 8, ...Object.fromEntries(Array.from({ length: n }, (_, i) => [`BN${i + 1}`, i + 1])) });
  assert.ok(Math.abs(score(2) - 2 * 0.1 * 10) < 1e-9, "a small bench keeps 0.1 a bat");
  assert.ok(Math.abs(score(7) - BENCH_SLOTS * 10) < 1e-9, "seven bats share the bench's 0.33 slots");
});

test("the rotation tilts to SP1 by its share of the starts, mean 1", async () => {
  const { rotationTilt, ROTATION_SHARE } = await import("./roster-objective");
  for (const n of [3, 4, 5, 6]) assert.ok(Math.abs(ROTATION_SHARE[n].reduce((a, b) => a + b, 0) - 1) < 0.002, `row ${n} sums to 1`);
  const t5 = rotationTilt(5);
  assert.ok(Math.abs(t5.reduce((a, b) => a + b, 0) - 5) < 1e-9, "mean 1");
  assert.ok(t5[0] > t5[4], "SP1 over SP5");
  assert.deepEqual(rotationTilt(2), [1, 1]);
  // The same five arms are worth more with the best one at SP1.
  const pool = [1, 2, 3, 4, 5].map((i) => card(i, true));
  const runs = new Map([[1, 30], [2, 10], [3, 10], [4, 10], [5, 10]]);
  const rot: FillShape = { lineupPos: ["DH"], spKeys: ["SP1", "SP2", "SP3", "SP4", "SP5"], rpKeys: [], benchKeys: [], bats: 0 };
  const o = rosterObjective(pool, { shape: rot, runsR: runs, runsL: runs });
  const best = o.objective({ SP1: 1, SP2: 2, SP3: 3, SP4: 4, SP5: 5 }), worst = o.objective({ SP1: 5, SP2: 2, SP3: 3, SP4: 4, SP5: 1 });
  assert.ok(best > worst, `${best} vs ${worst}`);
  assert.ok(Math.abs(o.objective({ SP1: 2, SP2: 3, SP3: 4, SP4: 5, SP5: 2 }) - 50) < 1e-9, "equal arms keep the old total");
});

test("with no DH a two-way starter's bat counts for his share of the starts; with a DH it does not", async () => {
  const { twoWayId } = await import("./two-way");
  const { STARTER_PA_SHARE, PITCHER_BAT_RUNS } = await import("./roster-objective");
  const bat = card(7, false), arm = { ...card(twoWayId(7), true), role: null };
  const plain = card(8, true);
  const pool = [bat, arm, plain];
  const runsR = new Map([[7, 20], [twoWayId(7), 10], [8, 10]]), runsL = new Map([[7, 10], [twoWayId(7), 10], [8, 10]]);
  const sp = (dh: boolean): FillShape => ({ lineupPos: dh ? ["DH"] : ["SS"], spKeys: ["SP1"], rpKeys: [], benchKeys: [], bats: 0 });
  const noDh = rosterObjective(pool, { shape: sp(false), runsR, runsL, lhpShare: 0.3 });
  const credit = STARTER_PA_SHARE * (0.7 * (20 - PITCHER_BAT_RUNS) + 0.3 * (10 - PITCHER_BAT_RUNS));
  assert.ok(Math.abs(noDh.slotValue("SP1", twoWayId(7)) - (10 + credit)) < 1e-9);
  assert.equal(noDh.slotValue("SP1", 8), 10, "a pitcher with no bat form gets nothing");
  assert.equal(rosterObjective(pool, { shape: sp(true), runsR, runsL, lhpShare: 0.3 }).slotValue("SP1", twoWayId(7)), 10, "a DH bats for him");
});

test("staminaTerm: the pen prices an arm without the staff-stamina term; the rotation keeps it", async () => {
  const { staffStaminaRuns } = await import("./roster-objective");
  const { STAMINA_CENTER, STAMINA_RUNS_PER_POINT } = await import("./analytics/calibration");
  const arm = (id: number, st: number): FillCard => ({ ...card(id, true), ratings: { Stamina: st } });
  // A short reliever (Stamina 10) and a starter in the pen (Stamina 100); runsR carries env-fit's stamina term.
  const reliever = arm(1, 10), starter = arm(2, 100);
  const perBatter = { 1: 20, 2: 15 } as Record<number, number>;
  const runsR = new Map([1, 2].map((id) => [id, perBatter[id] + STAMINA_RUNS_PER_POINT * ((id === 1 ? 10 : 100) - STAMINA_CENTER)]));
  const pen: FillShape = { lineupPos: [], spKeys: ["SP1"], rpKeys: ["CL"], benchKeys: [], bats: 0 };
  const off = rosterObjective([reliever, starter], { shape: pen, runsR, runsL: runsR, rpWeight: 1 });
  const on = rosterObjective([reliever, starter], { shape: pen, runsR, runsL: runsR, rpWeight: 1, staminaTerm: true });
  // Without the fix the starter looks like the better reliever; with it the per-batter better arm wins the pen.
  assert.ok(off.slotValue("CL", 2) > off.slotValue("CL", 1));
  assert.ok(on.slotValue("CL", 1) > on.slotValue("CL", 2));
  assert.ok(Math.abs(on.slotValue("CL", 1) - 20) < 1e-9);
  // The rotation still pays for stamina.
  assert.equal(on.slotValue("SP1", 2), off.slotValue("SP1", 2));
  // Candidates are ranked on what the slot pays, so the search's lists keep the right arms:
  // the reliever leads the pen's list by his per-batter edge, and the rotation's list is unchanged.
  assert.ok(Math.abs(on.rank("CL", reliever) - on.rank("CL", starter) - (20 - 15)) < 1e-9);
  assert.ok(on.rank("SP1", starter) > on.rank("SP1", reliever));
  assert.ok(off.rank("CL", starter) > off.rank("CL", reliever), "with the term left in, raw runs rank the pen");
  assert.equal(staffStaminaRuns({ isPitcher: false, ratings: { Stamina: 100 } }), 0);
});

test("the pen's slots are weighted by leverage too: the closer's runs count most, the pen's total is unchanged", async () => {
  const { penTilt, PEN_LEVERAGE, PEN_SHARE } = await import("./roster-objective");
  for (let n = 3; n <= 9; n++) {
    assert.equal(PEN_LEVERAGE[n].length, n);
    assert.equal(PEN_SHARE[n].length, n);
    const t = penTilt(n);
    assert.ok(Math.abs(t.reduce((a, b) => a + b, 0) - n) < 1e-9, `mean 1 at ${n}`);
    for (let i = 1; i < n; i++) assert.ok(t[i] <= t[i - 1] + 1e-12, `never above the slot before (${n}: ${t.map((x) => x.toFixed(2))})`);
    // The closer outweighs his batters-only share, the back of the pen weighs less.
    const flat = penTilt(n, false);
    assert.ok(t[0] > flat[0] && t[n - 1] < flat[n - 1], `${n}: CL ${t[0].toFixed(2)} vs ${flat[0].toFixed(2)}`);
  }
  // A seven-man pen: CL ~1.6 of an average reliever's weight (1.19 on batters alone), the last arm ~0.6.
  const t7 = penTilt(7);
  assert.ok(t7[0] > 1.5 && t7[0] < 1.7 && t7[6] < 0.65, t7.map((x) => x.toFixed(2)).join(" "));
  assert.deepEqual(penTilt(2), [1, 1]);

  // Two pens, the same total runs: the one with its best arm at CL is worth more, and more than on batters alone.
  const pool = [1, 2, 3, 4, 5, 6, 7].map((i) => card(i, true));
  const runs = new Map([[1, 30], [2, 10], [3, 10], [4, 10], [5, 10], [6, 10], [7, 10]]);
  const rp: FillShape = { lineupPos: [], spKeys: [], rpKeys: ["CL", "RP1", "RP2", "RP3", "RP4", "RP5", "RP6"], benchKeys: [], bats: 0 };
  const board = (cl: number) => Object.fromEntries(rp.rpKeys.map((k, i) => [k, i === 0 ? cl : i + 1 === cl ? 1 : i + 1]));
  const score = (lev: boolean, cl: number) => rosterObjective(pool, { shape: rp, runsR: runs, runsL: runs, rpWeight: 0.3, penLeverage: lev }).objective(board(cl));
  assert.ok(score(true, 1) - score(true, 7) > score(false, 1) - score(false, 7), "leverage widens the closer's edge");
  const equal = new Map(pool.map((c) => [c.cardId, 10]));
  assert.ok(Math.abs(rosterObjective(pool, { shape: rp, runsR: equal, runsL: equal, rpWeight: 0.3 }).objective(board(1)) - 7 * 0.3 * 10) < 1e-9, "equal arms keep the pen's total");
});

test("a catcher rests: CATCHER_REST_SHARE of the C slot goes to the best catcher off the lineup", () => {
  const sh: FillShape = { lineupPos: ["C", "DH"], spKeys: [], rpKeys: [], benchKeys: ["BN1", "BN2"], bats: 4 };
  const pool = [card(1, false, ["C", 80]), card(2, false, ["C", 70]), card(3, false, ["C", 65]), card(4, false), card(5, false)];
  const runs = new Map([[1, 20], [2, -20], [3, -5], [4, 10], [5, 0]]);
  const opts = { shape: sh, runsR: runs, runsL: runs, lhpShare: 0.3, benchWeight: 0.1 };
  const on = rosterObjective(pool, { ...opts, catcherRest: 0.3 }), off = rosterObjective(pool, { ...opts, catcherRest: 0 });
  const board = (bn1: number) => ({ "R:C": 1, "L:C": 1, "R:DH": 4, "L:DH": 4, BN1: bn1, BN2: 5 });
  const gap = (sub: number) => 0.3 * ((on.slotValue("R:C", sub) - on.slotValue("R:C", 1)) + (on.slotValue("L:C", sub) - on.slotValue("L:C", 1)));
  assert.ok(Math.abs(on.objective(board(2)) - off.objective(board(2)) - gap(2)) < 1e-9);
  // The better backup is worth 30% of his edge at C, not a bench bat's tenth.
  const edge = (on.objective(board(3)) - on.objective(board(2))) - (off.objective(board(3)) - off.objective(board(2)));
  assert.ok(Math.abs(edge - (gap(3) - gap(2))) < 1e-9 && edge > 0);
});

test("a catcher under the floor doesn't count as the backup, and a bat who can't catch isn't an average glove", () => {
  const sh: FillShape = { lineupPos: ["C"], spKeys: [], rpKeys: [], benchKeys: ["BN1"], bats: 2 };
  const pool = [card(1, false, ["C", 80]), card(2, false, ["C", 50]), card(3, false)];
  const runs = new Map([[1, 0], [2, 0], [3, 0]]);
  const o = rosterObjective(pool, { shape: sh, runsR: runs, runsL: runs, lhpShare: 0.3, benchWeight: 0, posFloor: { default: 60 } });
  // Card 2 (C 50) is under the floor, so he stands in only as the fallback, at his own rating.
  assert.ok(Math.abs(o.objective({ "R:C": 1, "L:C": 1, BN1: 2 }) - (o.slotValue("R:C", 1) + o.slotValue("L:C", 1) + 0.3 * (o.slotValue("R:C", 2) - o.slotValue("R:C", 1) + o.slotValue("L:C", 2) - o.slotValue("L:C", 1)))) < 1e-9);
  // Card 3 has no C rating: he is priced at the bottom of the scale, below the C 50.
  assert.ok(o.objective({ "R:C": 1, "L:C": 1, BN1: 3 }) < o.objective({ "R:C": 1, "L:C": 1, BN1: 2 }));
});

test("a weak catcher started against left-handers doesn't dodge the rest charge", () => {
  const sh: FillShape = { lineupPos: ["C"], spKeys: [], rpKeys: [], benchKeys: ["BN1"], bats: 2 };
  const pool = [card(1, false, ["C", 80]), card(2, false, ["C", 70]), card(3, false)];
  const runs = new Map([[1, 20], [2, -20], [3, 0]]);
  const o = rosterObjective(pool, { shape: sh, runsR: runs, runsL: runs, lhpShare: 0.2, benchWeight: 0 });
  const both = o.objective({ "R:C": 1, "L:C": 1, BN1: 2 });
  const platoon = o.objective({ "R:C": 1, "L:C": 2, BN1: 3 });
  assert.ok(both > platoon, `${both} vs ${platoon}`);
});

test("the bench's innings in the field go to its best glove at each spot, on each board", async () => {
  const { BENCH_FIELD_SLOTS, BENCH_SLOTS } = await import("./roster-objective");
  // 1 starts at short and 2 at DH; 3 is a bat with no glove, 4 the same bat's weaker cousin with one.
  const pool = [card(1, false, ["SS", 120]), card(2, false), card(3, false), card(4, false, ["SS", 100])];
  const runs = new Map([[1, 10], [2, 20], [3, 4], [4, 0]]);
  const sh: FillShape = { lineupPos: ["SS", "DH"], spKeys: [], rpKeys: [], benchKeys: ["BN1"], bats: 3 };
  const board = (bn: number) => ({ "R:SS": 1, "R:DH": 2, "L:SS": 1, "L:DH": 2, BN1: bn });
  const at = (benchField?: number) => rosterObjective(pool, { shape: sh, runsR: runs, runsL: runs, lhpShare: 0.3, benchWeight: 0.1, benchField }).objective;
  const off = at(0), on = at();
  assert.ok(off(board(3)) > off(board(4)), "on the bat alone the gloveless bat wins the seat");
  const share = (BENCH_FIELD_SLOTS * 0.1) / BENCH_SLOTS;
  assert.ok(Math.abs(on(board(4)) - off(board(4)) - share * fieldingRuns("SS", 100)) < 1e-9, "one spot, one bench man's share");
  assert.ok(Math.abs(on(board(3)) - off(board(3)) - share * fieldingRuns("SS", 1)) < 1e-9, "nobody who can play it: the scale's bottom");
  assert.ok(on(board(4)) > on(board(3)), "with the glove counted the utility man wins it");
  // No bench weight, no bench innings.
  const none = (bf?: number) => rosterObjective(pool, { shape: sh, runsR: runs, runsL: runs, benchWeight: 0, benchField: bf }).objective(board(4));
  assert.equal(none(), none(0));
});

test("a bench bat is paid against each hand by how much of it the field throws", () => {
  // 3 hits right-handers, 4 hits left-handers, by the same margin.
  const pool = [card(1, false), card(3, false), card(4, false)];
  const runsR = new Map([[1, 30], [3, 10], [4, -10]]), runsL = new Map([[1, 30], [3, -10], [4, 10]]);
  const sh: FillShape = { lineupPos: ["DH"], spKeys: [], rpKeys: [], benchKeys: ["BN1"], bats: 2 };
  const edge = (lhpShare: number) => {
    const o = rosterObjective(pool, { shape: sh, runsR, runsL, lhpShare, benchWeight: 0.1 });
    return o.objective({ "R:DH": 1, "L:DH": 1, BN1: 3 }) - o.objective({ "R:DH": 1, "L:DH": 1, BN1: 4 });
  };
  assert.ok(Math.abs(edge(0.3) - 0.1 * (0.7 * 20 - 0.3 * 20)) < 1e-9);
  assert.ok(Math.abs(edge(0.64) - 0.1 * (0.36 * 20 - 0.64 * 20)) < 1e-9, "in a field that throws left-handers the other bat wins the seat");
  // A platoon: the bench man starts against left-handers, so against them it is the vs-RHP starter who sits.
  const p = rosterObjective(pool, { shape: sh, runsR, runsL, lhpShare: 0.3, benchWeight: 0.1 });
  assert.ok(Math.abs(p.objective({ "R:DH": 3, "L:DH": 4, BN1: 4 }) - (0.7 * 10 + 0.3 * 10 + 0.1 * (0.7 * -10 + 0.3 * -10))) < 1e-9);
});
