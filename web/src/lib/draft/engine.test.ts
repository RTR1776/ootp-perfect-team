import test from "node:test";
import assert from "node:assert/strict";
import {
  advise, assign, BACKUP_C_MISSING, BACKUP_C_WEIGHT, dealChances, dealer, dealsLeft, expectedBestOfN, makeEngine, mixLeft, PACK_MIX, playOut, projectedFinish, seeded, playSteps, poolOf, quickGain, slotRuns, starterBatRuns, teamPlan, spotOf,
  type DraftCard, type DraftCtx,
} from "./engine";
import { allRounds, type DraftFormat, type DraftGroup } from "./formats";
import { draftCtx } from "./load";
import { fieldPercentile } from "./study";
import { fieldingRuns, framingRuns } from "@/lib/analytics/fielding";
import { penTilt, PITCHER_BAT_RUNS, rotationTilt, STARTER_PA_SHARE } from "@/lib/roster-objective";

const ctx: DraftCtx = { dh: true, lhp: 0.3, glove: 1, frm: 1, eraYear: 2010, sp: 2, rp: 2, bench: 1, spW: 1.2, rpW: 1, benchW: 0.1 };
let next = 1;
const bat = (name: string, group: DraftGroup, runsR: number, runsL: number, pos: DraftCard["pos"], extra: Partial<DraftCard> = {}): DraftCard =>
  ({ id: next++, name, tier: "Bronze", val: 65, group, isPitcher: false, role: null, hand: "R", year: 2000, player: name, runsR, runsL, pos, ...extra });
const arm = (name: string, role: "SP" | "RP", runs: number, extra: Partial<DraftCard> = {}): DraftCard =>
  ({ id: next++, name, tier: "Bronze", val: 65, group: role, isPitcher: true, role, hand: "R", year: 2000, player: name, runsR: runs, runsL: runs, pos: {}, ...extra });

/** A small field with the replacement levels pinned by a few bad cards at every slot. */
function pool(extra: DraftCard[] = []): DraftCard[] {
  const filler: DraftCard[] = [];
  for (const p of ["C", "1B", "2B", "3B", "SS", "LF", "CF", "RF"] as const) filler.push(bat(`bad ${p}`, p, -30, -30, { [p]: 60 }));
  filler.push(arm("bad SP", "SP", -20), arm("bad RP", "RP", -20));
  return [...filler, ...extra];
}

test("the expected best of a pack is the order statistic: brute force on a small pool", () => {
  const vals = [9, 7, 4, 2, 1];
  let sum = 0, n = 0;
  for (let a = 0; a < 5; a++) for (let b = a + 1; b < 5; b++) for (let c = b + 1; c < 5; c++) { sum += Math.max(vals[a], vals[b], vals[c]); n++; }
  assert.ok(Math.abs(expectedBestOfN(vals, 3) - sum / n) < 1e-9);
  assert.equal(expectedBestOfN(vals, 9), 9, "a pack as big as the pool shows the best card");
  assert.equal(expectedBestOfN([], 6), 0);
  assert.ok(Math.abs(expectedBestOfN([5, 5, 5], 2) - 5) < 1e-9);
});

test("the assignment is optimal: every permutation of a small matrix", () => {
  const cost = [[4, 1, 3, 9], [2, 0, 5, 9], [3, 2, 2, 9]];
  const pick = assign(cost);
  const total = pick.reduce((s, j, i) => s + cost[i][j], 0);
  let best = Infinity;
  for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) for (let c = 0; c < 4; c++) {
    if (a === b || a === c || b === c) continue;
    best = Math.min(best, cost[0][a] + cost[1][b] + cost[2][c]);
  }
  assert.equal(total, best);
  assert.equal(new Set(pick).size, 3, "each row its own column");
});

test("a card plays its listed position below the glove floor, and anywhere else only at or above it", () => {
  const c = bat("Stone hands", "SS", 2, 1, { SS: 45, "2B": 55, "3B": 65 });
  assert.equal(slotRuns(c, "SS", "R", ctx), 2 + fieldingRuns("SS", 45), "his own position, rating 45");
  assert.equal(slotRuns(c, "2B", "R", ctx), null, "55 at second is under the 60 floor");
  assert.equal(slotRuns(c, "3B", "L", ctx), 1 + fieldingRuns("3B", 65));
  assert.equal(slotRuns(c, "DH", "R", ctx), 2);
  assert.equal(slotRuns(c, "DH", "R", { ...ctx, dh: false }), null);
  const catcher = bat("Framer", "C", 0, 0, { C: 80 }, { frame: 110 });
  assert.equal(slotRuns(catcher, "C", "R", { ...ctx, frm: 0.5 }), fieldingRuns("C", 80) + 0.5 * framingRuns(110, 2010));
});

test("a team's lineup is an exact assignment on each board: the better shortstop takes short, the other moves to second", () => {
  const ss1 = bat("Short A", "SS", 10, 10, { SS: 90, "2B": 85 });
  const ss2 = bat("Short B", "SS", 12, 12, { SS: 95 });
  const E = makeEngine(pool([ss1, ss2]), ctx);
  const plan = teamPlan(E, [E.byId.get(ss1.id)!, E.byId.get(ss2.id)!]);
  assert.equal(E.lineup[plan.R.indexOf(E.byId.get(ss2.id)!)], "SS");
  assert.equal(E.lineup[plan.R.indexOf(E.byId.get(ss1.id)!)], "2B");
  assert.equal(spotOf(E, plan, E.byId.get(ss1.id)!), "2B vR/vL");
  // Empty slots are replacement: they add nothing.
  const lone = teamPlan(E, [E.byId.get(ss2.id)!]);
  const k = E.lineup.indexOf("SS");
  assert.ok(Math.abs(lone.parts.lineup - ((1 - ctx.lhp) * E.cR[E.byId.get(ss2.id)!][k] + ctx.lhp * E.cL[E.byId.get(ss2.id)!][k])) < 1e-9);
});

test("the rotation takes SP cards only, best first on the tilt; an extra starter is a long man", () => {
  const a = arm("Ace", "SP", 20), b = arm("Two", "SP", 10), c = arm("Three", "SP", 5), r = arm("Closer", "RP", 15);
  const E = makeEngine(pool([a, b, c, r]), ctx);
  const ids = [a, b, c, r].map((x) => E.byId.get(x.id)!);
  const plan = teamPlan(E, ids);
  assert.deepEqual(plan.rotation, [ids[0], ids[1]]);
  assert.deepEqual(plan.pen, [ids[3], ids[2]], "closer first, the third starter relieves");
  const tilt = rotationTilt(2), pt = penTilt(2);
  const expectRot = tilt[0] * E.rotKey[ids[0]] + tilt[1] * E.rotKey[ids[1]];
  assert.ok(Math.abs(plan.parts.rotation - expectRot) < 1e-9);
  assert.ok(Math.abs(plan.parts.pen - ctx.rpW * (pt[0] * E.penC[ids[3]] + pt[1] * E.penC[ids[2]])) < 1e-9);
  assert.equal(spotOf(E, plan, ids[2]), "pen");
  assert.equal(spotOf(E, plan, ids[3]), "closer");
  // A reliever never starts, however good.
  const relieversOnly = teamPlan(E, [ids[3]]);
  assert.deepEqual(relieversOnly.rotation, []);
});

test("the quick gain matches the exact plan when nothing cascades, and counts the bumped man's move when something does", () => {
  const c1 = bat("Catcher", "C", 5, 5, { C: 80 });
  const ss = bat("Short", "SS", 4, 4, { SS: 80, "2B": 80 });
  const better = bat("Better short", "SS", 9, 9, { SS: 90 });
  const E = makeEngine(pool([c1, ss, better]), ctx);
  const [ic, is, ib] = [c1, ss, better].map((x) => E.byId.get(x.id)!);
  const base = teamPlan(E, [ic]);
  const exact = teamPlan(E, [ic, is]).value - base.value;
  assert.ok(Math.abs(quickGain(E, is, base) - exact) < 1e-9, "a shortstop into an empty short");
  const withSs = teamPlan(E, [ic, is]);
  const exact2 = teamPlan(E, [ic, is, ib]).value - withSs.value;
  const quick2 = quickGain(E, ib, withSs);
  assert.ok(Math.abs(quick2 - exact2) < 1e-6, `the old shortstop moves to second: quick ${quick2} vs exact ${exact2}`);
});

test("a backup catcher is worth a tenth of his value behind the plate, and having none costs a charge (L.J.'s two-catcher rule)", () => {
  const a = bat("Starter", "C", 10, 10, { C: 90 }), b = bat("Backup", "C", -5, -5, { C: 70 });
  const E = makeEngine(pool([a, b]), ctx);
  const ia = E.byId.get(a.id)!, ib = E.byId.get(b.id)!;
  const plan = teamPlan(E, [ia, ib]);
  assert.equal(plan.backup, ib);
  assert.ok(Math.abs(plan.parts.backup - BACKUP_C_WEIGHT * E.catchC[ib]) < 1e-9);
  const alone = teamPlan(E, [ia]);
  assert.equal(alone.parts.backup, -BACKUP_C_MISSING);
  assert.ok(Math.abs(quickGain(E, ib, alone) - (plan.value - alone.value)) < 1e-6, "the quick read sees the charge lifted");
});

test("with no DH a two-way starter's bat counts for his share of the starts", () => {
  const noDh = { ...ctx, dh: false };
  const ruth = arm("Two-way", "SP", 10, { batR: 20, batL: 10 });
  const expect = STARTER_PA_SHARE * ((1 - noDh.lhp) * (20 - PITCHER_BAT_RUNS) + noDh.lhp * (10 - PITCHER_BAT_RUNS));
  assert.ok(Math.abs(starterBatRuns(ruth, noDh) - expect) < 1e-9);
  assert.equal(starterBatRuns(ruth, ctx), 0, "a DH bats for him");
  const E = makeEngine(pool([ruth]), noDh);
  const i = E.byId.get(ruth.id)!;
  assert.ok(E.rotKey[i] > noDh.spW * (ruth.runsR - E.repl.SP), "his bat lifts his rotation value");
});

/* A toy draft: two catcher rounds and an open Bronze round, one-card packs where the pool is one card. */
const toy: DraftFormat = {
  series: "toy", eventId: 0, name: "Toy", short: "Toy", cards: 3, envYear: 2010, dh: true, teams: 2, mode: "Bo1",
  rounds: [
    { key: "B-C", label: "Bronze C", tier: "Bronze", groups: ["C"], count: 2, pack: "fixed" },
    { key: "B-SP", label: "Bronze SP", tier: "Bronze", groups: ["SP"], count: 1, pack: "fixed" },
  ],
  packSize: 2, confirmed: [], assumed: [],
};

test("the last pick is ranked on what it adds, nothing left to play out", () => {
  const a = arm("Good", "SP", 15), b = arm("Fair", "SP", 5);
  const E = makeEngine(pool([a, b]), ctx);
  const ia = E.byId.get(a.id)!, ib = E.byId.get(b.id)!;
  const rem = { "B-C": 0, "B-SP": 1 };
  const adv = advise(E, { format: toy, team: [], rem, round: toy.rounds[1], pack: [ib, ia], play: { packSize: 2 } });
  assert.deepEqual(adv.rows.map((r) => r.idx), [ia, ib]);
  assert.ok(Math.abs(adv.rows[0].score - teamPlan(E, [ia]).value) < 1e-9);
  assert.ok(adv.rows[0].delta > 0 && adv.rows[1].delta < 0);
});

test("the rounds left are priced in: take the catcher the second round can't replace", () => {
  // On offer now: a steady catcher, and one great vs RHP but poor vs LHP. The second catcher round can
  // bring the steady one or a lefty-killer. Platoon-R now and the steady man next covers both boards and
  // the backup job; steady now leaves the vs-RHP side to whoever comes. No DH, so nobody moves to DH.
  const steady = bat("Steady", "C", 6, 6, { C: 80 });
  const vR = bat("Platoon R", "C", 14, -20, { C: 80 });
  const vL = bat("Platoon L", "C", -20, 14, { C: 80 });
  const E = makeEngine(pool([steady, vR, vL]), { ...ctx, dh: false, lhp: 0.4 });
  const [is, ir] = [steady, vR].map((x) => E.byId.get(x.id)!);
  // Packs as big as the pool: the second round shows every catcher left.
  const adv = advise(E, { format: toy, team: [], rem: allRounds(toy), round: toy.rounds[0], pack: [is, ir], play: { packSize: 99 } });
  assert.equal(adv.rows[0].idx, ir);
  const after = playOut(E, toy, [ir], { "B-C": 1, "B-SP": 0 }, { packSize: 99 });
  assert.ok(after.team.includes(is), "the play-out takes the steady catcher second");
  // Packs as big as the pool make every expected pick certain, so the expected value is the team's exact value.
  assert.ok(Math.abs(after.value - after.plan.value) < 1e-6);
  assert.ok(adv.rows[0].score > adv.rows[1].score);
});

test("in a pick-a-position round the empty high-value slot's pack ranks first", () => {
  const f: DraftFormat = { ...toy, rounds: [{ key: "B", label: "Bronze", tier: "Bronze", groups: ["C", "SP"], count: 2, pack: "choose" }] };
  const c = bat("Catcher", "C", 0, 0, { C: 80 }), s1 = arm("Starter 1", "SP", 12), s2 = arm("Starter 2", "SP", 11);
  const E = makeEngine(pool([c, s1, s2]), { ...ctx, sp: 2, spW: 3 });
  const ic = E.byId.get(c.id)!;
  const adv = advise(E, { format: f, team: [ic], rem: { B: 2 }, round: f.rounds[0], play: { packSize: 2 } });
  assert.equal(adv.groups[0].group, "SP", "a catcher is in; the rotation is empty");
  assert.ok(adv.groups[0].delta === 0 && adv.groups[1].delta < 0);
});

test("slot prices follow the builder: L.J.'s era staff, the series' weights split over it, the era's team weights", () => {
  const five = { ...toy, cards: 21, envYear: 1916, dh: false };
  const { ctx: c5, tw } = draftCtx(five, { gloveScale: 1.1, lhp: 0.28, spWeight: 2.5, rpWeight: 0.4, staff: { sp: 3.3, rp: 3.4 } });
  assert.deepEqual([c5.sp, c5.rp, c5.bench], [4, 5, 4], "pre-1930: 4 SP, 5 RP, the rest bat");
  assert.ok(Math.abs(c5.spW - 2.5 * tw.sp * (3.3 / 4)) < 1e-9);
  assert.ok(Math.abs(c5.rpW - 0.4 * tw.rp * (3.4 / 5)) < 1e-9);
  assert.ok(Math.abs(c5.glove - 1.1 * tw.def) < 1e-9);
  assert.ok(Math.abs(c5.benchW - 0.0825) < 1e-9, "0.33 of a slot over four bench bats");
  const six = { ...toy, cards: 26, envYear: 1996, dh: true };
  const { ctx: c6 } = draftCtx(six, { gloveScale: 1, lhp: 0.3, spWeight: null, rpWeight: null, staff: null });
  assert.deepEqual([c6.sp, c6.rp, c6.bench], [5, 7, 5]);
  assert.equal(c6.frm, 0.5, "1994-2009 framing weight");
});

test("a finished team's place in the field reads off the study's percentiles", () => {
  const v = Array.from({ length: 101 }, (_, k) => 400 + 2 * k);
  assert.equal(fieldPercentile(v, 300), 0);
  assert.equal(fieldPercentile(v, 700), 100);
  assert.ok(Math.abs(fieldPercentile(v, 501)! - 50.5) < 1e-9);
  assert.equal(fieldPercentile([], 500), null);
});

test("a card that left the pool is out of what the rounds to come can bring, but still on the board and takeable", () => {
  const gone = bat("Gone", "SS", 30, 30, { SS: 90 }, { out: true });
  const here = bat("Here", "SS", 2, 2, { SS: 80 });
  const E = makeEngine(pool([gone, here]), ctx);
  const ig = E.byId.get(gone.id)!, ih = E.byId.get(here.id)!;
  assert.ok(!poolOf(E, "Bronze", ["SS"], new Set()).includes(ig));
  assert.ok(poolOf(E, "Bronze", ["SS"], new Set(), true).includes(ig));
  const f: DraftFormat = { ...toy, rounds: [{ key: "B-SS", label: "Bronze SS", tier: "Bronze", groups: ["SS"], count: 2, pack: "fixed" }] };
  const adv = advise(E, { format: f, team: [], rem: { "B-SS": 2 }, round: f.rounds[0], play: { packSize: 2 } });
  assert.equal(adv.rows[0].idx, ig, "the board still ranks it first");
  // The second round's expectation comes from the cards still in the pool, so the star is not counted on twice.
  const out = playOut(E, f, [ih], { "B-SS": 1 }, { packSize: 2 });
  assert.ok(!out.team.includes(ig));
});

test("a round's value band shapes its pool: a Low of Lows Diamond round deals 90-94 only, a 101+ round 101 and up", () => {
  const low = bat("Low D", "SS", 5, 5, { SS: 80 }, { tier: "Diamond", val: 92 });
  const high = bat("High D", "SS", 20, 20, { SS: 90 }, { tier: "Diamond", val: 97 });
  const p100 = bat("P100", "SS", 30, 30, { SS: 90 }, { tier: "Perfect", val: 100 });
  const p102 = bat("P102", "SS", 40, 40, { SS: 90 }, { tier: "Perfect", val: 102 });
  const E = makeEngine(pool([low, high, p100, p102]), ctx);
  const idx = (c: DraftCard) => E.byId.get(c.id)!;
  assert.deepEqual(poolOf(E, { tier: "Diamond", valueMax: 94 }, ["SS"], new Set()), [idx(low)]);
  assert.deepEqual(poolOf(E, { tier: "Perfect", valueMin: 101 }, ["SS"], new Set()), [idx(p102)]);
  assert.equal(poolOf(E, "Diamond", ["SS"], new Set()).length, 2, "no band: the whole tier");
  // The board for the band leaves the 97 out even though he is the better card.
  const f: DraftFormat = { ...toy, rounds: [{ key: "D", label: "Diamond 90-94", tier: "Diamond", groups: ["SS"], count: 1, pack: "mixed", valueMax: 94 }] };
  const adv = advise(E, { format: f, team: [], rem: { D: 1 }, round: f.rounds[0], play: { packSize: 2 } });
  assert.deepEqual(adv.rows.map((r) => r.idx), [idx(low)]);
});

test("an ordered format plays its rounds out in its own order", () => {
  const p = bat("Perfect SS", "SS", 40, 40, { SS: 90 }, { tier: "Perfect", val: 100 });
  const b = bat("Bronze SS", "SS", 1, 1, { SS: 70 });
  const E = makeEngine(pool([p, b]), ctx);
  const f: DraftFormat = {
    ...toy, ordered: true,
    rounds: [
      { key: "P", label: "Perfect", tier: "Perfect", groups: ["SS"], count: 1, pack: "mixed" },
      { key: "B", label: "Bronze", tier: "Bronze", groups: ["SS"], count: 1, pack: "mixed" },
    ],
  };
  const out = playOut(E, f, [], { P: 1, B: 1 }, { packSize: 6 });
  assert.deepEqual(out.expected.map((e) => e.round), ["P", "B"]);
});

test("with the game's rounds listed, each pick left is priced at its own round: keep 1 of 12 the best of 12, keep 2 about the best of 8", () => {
  const f: DraftFormat = {
    ...toy, ordered: true,
    rounds: [{ key: "B", label: "Bronze", tier: "Bronze", groups: ["SS"], count: 3, pack: "mixed" }],
    screens: [{ round: "B", keep: 1 }, { round: "B", keep: 2 }],
  };
  assert.deepEqual(playSteps(f, { B: 3 }, { packSize: 99, screenSize: 12 }).map((s) => s.n), [12, 8, 8]);
  assert.deepEqual(playSteps(f, { B: 2 }, { packSize: 99, screenSize: 12 }).map((s) => s.n), [8, 8], "round 1 done");
  assert.deepEqual(playSteps(f, { B: 3 }, { packSize: 99 }).map((s) => s.n), [99, 99, 99], "no screen size: the one pack");
  // The played-out value follows: a keep-1 round left is worth more than the same pick at the best of 8.
  const cards = Array.from({ length: 20 }, (_, k) => bat(`SS ${k}`, "SS", k - 10, k - 10, { SS: 70 }));
  const E = makeEngine(pool(cards), ctx);
  const one: DraftFormat = { ...f, rounds: [{ ...f.rounds[0], count: 1 }], screens: [{ round: "B", keep: 1 }] };
  const at12 = playOut(E, one, [], { B: 1 }, { packSize: 8, screenSize: 12 }).value;
  const at8 = playOut(E, one, [], { B: 1 }, { packSize: 8 }).value;
  assert.ok(at12 > at8, `best of 12 ${at12.toFixed(2)} over best of 8 ${at8.toFixed(2)}`);
});

test("flex spot: a 7th reliever takes the last bench bat's spot only when he adds more, and not behind two long men", () => {
  const fctx: DraftCtx = { ...ctx, sp: 1, rp: 2, bench: 2, benchW: 0.1, rpW: 1, flexRp: { longStamina: 45, longMen: 2 } };
  const lineup = (["C", "1B", "2B", "3B", "SS", "LF", "CF", "RF"] as const).map((p) => bat(`starter ${p}`, p, 20, 20, { [p]: 70 }));
  const sp = arm("ace", "SP", 20, { stamina: 70 });
  const short = (n: string, runs: number, stamina = 30) => arm(n, "RP", runs, { stamina });
  const benchA = bat("bench A", "LF", 10, 10, { LF: 60 }), benchB = bat("bench B", "RF", -15, -15, { RF: 60 });
  const r1 = short("r1", 15), r2 = short("r2", 12), r3 = short("r3", 10);
  const cards = pool([...lineup, bat("dh", "DH", 15, 15, {}), sp, r1, r2, r3, benchA, benchB]);
  const E = makeEngine(cards, fctx);
  const id = (c: DraftCard) => E.byId.get(c.id)!;
  const team = [...lineup, cards.find((c) => c.name === "dh")!, sp, r1, r2, r3, benchA, benchB].map(id);
  const plan = teamPlan(E, team);
  assert.equal(plan.pen.length, 3, "the 7th-reliever stand-in beats a bench bat near replacement");
  assert.equal(plan.bench.length, 1);
  assert.ok(plan.bench.includes(id(benchA)), "the better bench bat keeps his spot");
  const tilt = penTilt(3)[2];
  assert.ok(Math.abs(plan.flexBar! - fctx.rpW * tilt * E.penC[id(r3)]) < 1e-9);

  // The same staff with two long men: no third reliever.
  const l1 = short("long 1", 25, 50), l2 = short("long 2", 22, 60);
  const cards2 = pool([...lineup, bat("dh", "DH", 15, 15, {}), sp, l1, l2, r3, benchA, benchB]);
  const E2 = makeEngine(cards2, fctx);
  const id2 = (c: DraftCard) => E2.byId.get(c.id)!;
  const plan2 = teamPlan(E2, [...lineup, cards2.find((c) => c.name === "dh")!, sp, l1, l2, r3, benchA, benchB].map(id2));
  assert.equal(plan2.pen.length, 2);
  assert.equal(plan2.bench.length, 2);
  assert.equal(plan2.flexBar, null);

  // Without flexRp nothing changes.
  const E3 = makeEngine(cards, { ...fctx, flexRp: undefined });
  const plan3 = teamPlan(E3, team.map((i) => E3.byId.get(E.cards[i].id)!));
  assert.equal(plan3.pen.length, 2);
  assert.equal(plan3.flexBar, null);
});

test("bench rule: each fielding spot needs a man off the field at its floor; a utility bench bat covers every spot he can play", () => {
  const bctx: DraftCtx = { ...ctx, sp: 1, rp: 1, bench: 2, floor: { default: 60, SS: 85 }, benchBackups: { penalty: 8 } };
  const lineup = (["C", "1B", "2B", "3B", "SS", "LF", "CF", "RF"] as const).map((p) => bat(`st ${p}`, p, 20, 20, { [p]: 90 }));
  const dh = bat("dh", "DH", 15, 15, {});
  const util = bat("util", "SS", -10, -10, { "1B": 70, "2B": 70, "3B": 70, SS: 80 });
  const of = bat("fourth OF", "CF", -10, -10, { LF: 70, CF: 70, RF: 70 });
  const cards = pool([...lineup, dh, util, of, arm("sp", "SP", 10), arm("rp", "RP", 5)]);
  const E = makeEngine(cards, bctx);
  const id = (c: DraftCard) => E.byId.get(c.id)!;
  const base = [...lineup, dh, cards.find((c) => c.name === "sp")!, cards.find((c) => c.name === "rp")!].map(id);
  const none = teamPlan(E, base);
  assert.deepEqual(none.uncovered.R, ["1B", "2B", "3B", "SS", "LF", "CF", "RF"]);
  const both = teamPlan(E, [...base, id(util), id(of)]);
  assert.deepEqual(both.uncovered.R, ["SS"], "SS 80 is under the SS 85 floor");
  assert.equal(both.parts.backup - none.parts.backup, 8 * 6, "six spots covered, both boards");
  const gain = quickGain(E, id(util), teamPlan(E, [...base, id(of)]));
  assert.ok(gain >= 8 * 3 - 1e-9, "the utility man is worth the three spots he covers");
  const off = makeEngine(cards, { ...bctx, benchBackups: undefined });
  assert.deepEqual(teamPlan(off, base.map((i) => off.byId.get(E.cards[i].id)!)).uncovered, { R: [], L: [] });
});

test("bench rule: a reliever whose bat side lists an outfield glove is not the backup outfielder", () => {
  const bctx: DraftCtx = { ...ctx, sp: 1, rp: 1, bench: 2, floor: { default: 60 }, benchBackups: { penalty: 8 } };
  const lineup = (["C", "1B", "2B", "3B", "SS", "LF", "CF", "RF"] as const).map((p) => bat(`st ${p}`, p, 20, 20, { [p]: 90 }));
  const plain = arm("long man", "SP", 5);
  const hits = { ...arm("hitting long man", "SP", 5), other: { ...bat("hitting long man", "LF", -60, -60, { LF: 77, RF: 75 }) } };
  const cards = pool([...lineup, bat("dh", "DH", 15, 15, {}), arm("ace", "SP", 30), plain, hits]);
  const E = makeEngine(cards, bctx), at = (n: string) => cards.findIndex((c) => c.name === n);
  const base = [...lineup.map((c) => c.name), "dh", "ace"].map(at);
  const a = teamPlan(E, [...base, at("long man")]), b = teamPlan(E, [...base, at("hitting long man")]);
  assert.ok(b.uncovered.R.includes("LF") && b.uncovered.R.includes("RF"));
  assert.equal(b.value, a.value, "the two arms are the same pick");
  const open = teamPlan(E, base);
  assert.equal(quickGain(E, at("hitting long man"), open), quickGain(E, at("long man"), open));
});

/* Packs dealt the way the draft screen counts them (12 a fielding spot, 30 SP, 30 RP over 156 cards). */
const mixed: DraftFormat = {
  ...toy, cards: 4, ordered: true, packSize: 12,
  rounds: [{ key: "B", label: "Bronze", tier: "Bronze", groups: ["C", "1B", "2B", "3B", "SS", "LF", "CF", "RF", "DH", "SP", "RP"], count: 4, pack: "mixed" }],
  screens: [{ round: "B", keep: 2 }, { round: "B", keep: 2 }],
};
const wide = () => pool([
  ...Array.from({ length: 60 }, (_, k) => arm(`SP ${k}`, "SP", k / 6)), ...Array.from({ length: 15 }, (_, k) => arm(`RP ${k}`, "RP", k / 2)),
  ...(["C", "1B", "2B", "3B", "SS", "LF", "CF", "RF"] as const).flatMap((g) => Array.from({ length: 10 }, (_, k) => bat(`${g} ${k}`, g, k, k, { [g]: 80 }))),
]);

test("a mixed pack holds each position's share of the draft screen's count, not the card pool's", () => {
  const E = makeEngine(wide(), ctx), all = poolOf(E, mixed.rounds[0], mixed.rounds[0].groups, new Set());
  const w = dealChances(E, all, 12), of = (g: string) => all.reduce((s, i, k) => s + (E.cards[i].group === g ? w[k] : 0), 0);
  assert.ok(Math.abs(of("SP") - (12 * 30) / 156) < 1e-9 && Math.abs(of("RP") - of("SP")) < 1e-9, "as many relievers as starters, though the pool has four times the starters");
  assert.ok(Math.abs(of("SS") - (12 * 12) / 156) < 1e-9);
  const deal = dealer(E, { packSize: 12, screenSize: 12 }, new Set(), seeded(1));
  let rp = 0;
  for (let k = 0; k < 400; k++) { const p = deal(mixed.rounds[0], 12); assert.equal(new Set(p).size, 12); rp += p.filter((i) => E.cards[i].group === "RP").length; }
  assert.ok(Math.abs(rp / 400 - 2.3) < 0.25, `relievers a pack ${rp / 400}`);
});

test("the packs still to come: the one on screen is left out, with the picks still to make from it", () => {
  const o = { packSize: 8, screenSize: 12 };
  assert.deepEqual(dealsLeft(mixed, { B: 4 }, o, "B"), { left: 2, deals: [{ r: mixed.rounds[0], size: 12, keep: 2 }] });
  assert.equal(dealsLeft(mixed, { B: 3 }, o, "B").left, 1, "one taken: one left from this pack");
  assert.deepEqual(dealsLeft(mixed, { B: 2 }, o, "B").deals, []);
  assert.equal(dealsLeft(toy, allRounds(toy), { packSize: 2 }, "B-C").deals.length, 2, "no screen list: a pack a pick");
});

test("cards shown so far come off what the packs left hold", () => {
  const E = makeEngine(wide(), ctx), f = { ...mixed, screens: Array.from({ length: 13 }, () => ({ round: "B", keep: 2 })), rounds: [{ ...mixed.rounds[0], count: 26 }] };
  const sps = E.cards.map((c, i) => [c, i] as const).filter(([c]) => c.group === "SP").slice(0, 12).map(([, i]) => i);
  const mix = mixLeft(E, f, sps, 2, 12)!;
  assert.equal(mix.SP, PACK_MIX.SP - 12);
  assert.equal(mix.RP, PACK_MIX.RP);
  assert.equal(mixLeft(E, f, [], 2, 12), undefined, "nothing typed in: the plain mix");
  assert.ok(Math.abs(mixLeft(E, f, sps, 4, 12)!.RP! - (30 - (12 * 30) / 156)) < 1e-9, "a pack that was not typed in takes its share");
});

test("the dealt read ranks a card by what it adds to the finished team, the same every time, and the last pick exactly", () => {
  const E = makeEngine(wide(), ctx), id = (n: string) => E.cards.findIndex((c) => c.name === n);
  const pack = [id("SS 9"), id("SS 1"), id("SP 59"), id("SP 2"), id("RP 1")], play = { packSize: 8, screenSize: 12, deals: 30 };
  const a = advise(E, { format: mixed, team: [], rem: { B: 4 }, round: mixed.rounds[0], pack, play }), b = advise(E, { format: mixed, team: [], rem: { B: 4 }, round: mixed.rounds[0], pack, play });
  assert.deepEqual(a.rows, b.rows);
  const at = (n: string) => a.rows.findIndex((r) => r.idx === id(n));
  assert.equal(at("SS 9"), 0);
  assert.ok(at("SP 59") < at("SP 2") && at("SS 9") < at("SS 1"));
  assert.ok(a.rows.every((r) => r.exact && r.use));
  const last = advise(E, { format: mixed, team: [id("C 9"), id("SP 59"), id("SP 58")], rem: { B: 1 }, round: mixed.rounds[0], pack: [id("SS 9"), id("SS 1")], play });
  assert.ok(Math.abs(last.rows[0].score - teamPlan(E, [id("C 9"), id("SP 59"), id("SP 58"), id("SS 9")]).value) < 1e-9);
  const end = projectedFinish(E, mixed, [], { B: 4 }, play);
  assert.equal(end.team.length, 4);
  assert.deepEqual(end.expected.map((e) => e.round), ["B", "B", "B", "B"]);
});
