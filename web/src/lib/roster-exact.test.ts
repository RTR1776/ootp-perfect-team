import { test } from "node:test";
import assert from "node:assert/strict";
import { highs } from "./highs-load";
import { solveRoster, type ExactOptions } from "./roster-exact";
import { BACKUP_PENALTY, backupPositions, longMenShort, missingBackups } from "./roster-optimize";
import { candidatesFor } from "./roster-optimize";
import { rosterObjective, type ObjectiveOptions } from "./roster-objective";
import { slotCapacityIssues, tierCode, type RosterRules } from "./roster-rules";
import type { FillCard, FillResult, FillShape } from "./roster-fill";
import { TWO_WAY_OFFSET } from "./two-way";
import { withOtherCopies } from "./card-copies";

/** Repeatable random numbers. */
const dice = (seed: number) => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const POS = ["C", "1B", "SS"];
const shape: FillShape = { lineupPos: [...POS, "DH"], spKeys: ["SP1"], rpKeys: ["CL"], benchKeys: ["BN1", "BN2"], bats: 6 };

function world(seed: number, n = 9, arms = 5) {
  const r = dice(seed);
  const pool: FillCard[] = [], R = new Map<number, number>(), L = new Map<number, number>();
  for (let i = 1; i <= n; i++) {
    const ratings: Record<string, number> = { CatcherFrame: 50 + 60 * r(), "Infield Range": 80 + 60 * r() };
    for (const p of POS) if (r() < 0.6) ratings[`Pos Rating ${p}`] = Math.round(55 + 60 * r());
    pool.push({ cardId: i, name: `H${i}`, val: Math.round(45 + 55 * r()), year: 1990, isPitcher: false, role: null, cardType: 4, ratings, baseOwned: true, variantOwned: false, variant: false, player: r() < 0.2 ? "same" : null });
    R.set(i, 40 * r() - 15); L.set(i, 40 * r() - 15);
  }
  for (let i = 1; i <= arms; i++) {
    const id = 100 + i, v = 40 * r() - 15;
    pool.push({ cardId: id, name: `P${id}`, val: Math.round(45 + 55 * r()), year: 1990, isPitcher: true, role: i <= 3 ? "SP" : "RP", cardType: 4, ratings: { Stamina: Math.round(100 * r()), GB: Math.floor(5 * r()), Stuff: 60 + 80 * r() }, baseOwned: true, variantOwned: false, variant: false });
    R.set(id, v); L.set(id, v);
  }
  return { pool, R, L };
}

/** Every legal roster, scored the climb's way: the answer the solver has to match. */
function bruteForce(pool: FillCard[], rules: RosterRules, o: ExactOptions, objective: (s: FillResult) => number) {
  const byId = new Map(pool.map((c) => [c.cardId, c]));
  const can = Object.fromEntries([...POS.map((p) => `R:${p}`), "R:DH", "SP1", "CL"].map((k) => [k, candidatesFor(k, pool, rules, o.minDefShare ?? 0, o.posFloor).map((c) => c.cardId)]));
  const bats = pool.filter((c) => !c.isPitcher).map((c) => c.cardId);
  const backups = o.backups ? backupPositions(pool, rules, o.posFloor) : [];
  const lineups = (ids: number[]) => {
    const out: number[][] = [];
    const go = (i: number, got: number[]) => {
      if (i === 4) { out.push(got); return; }
      for (const id of can[i < 3 ? `R:${POS[i]}` : "R:DH"]) if (ids.includes(id) && !got.includes(id)) go(i + 1, [...got, id]);
    };
    go(0, []);
    return out;
  };
  let best = -Infinity;
  const pick = (from: number[], k: number): number[][] => (k === 0 ? [[]] : from.flatMap((x, i) => pick(from.slice(i + 1), k - 1).map((r) => [x, ...r])));
  for (const six of pick(bats, 6)) {
    const boards = lineups(six);
    for (const sp of can.SP1) for (const cl of can.CL) {
      if (sp === cl) continue;
      const cards = [...six, sp, cl].map((id) => byId.get(id)!);
      const named = cards.filter((c) => c.player);
      if (new Set(named.map((c) => c.player)).size < named.length) continue;
      if (rules.restrictions?.teamCap != null && cards.reduce((a, c) => a + c.val!, 0) > rules.restrictions.teamCap) continue;
      if (rules.restrictions?.variantCap != null && cards.filter((c) => c.variant).length > rules.restrictions.variantCap) continue;
      if (rules.restrictions?.slots) {
        const t: Record<string, number> = {};
        for (const c of cards) t[tierCode(c.val!)] = (t[tierCode(c.val!)] ?? 0) + 1;
        if (slotCapacityIssues(t, rules.restrictions.slots).length) continue;
      }
      if (cards.filter((c) => (c.ratings["Pos Rating C"] ?? 0) >= 1).length < (o.minCatchers ?? 0)) continue;
      for (const a of boards) for (const b of boards) {
        const s: FillResult = { SP1: sp, CL: cl };
        [...POS, "DH"].forEach((p, i) => { s[`R:${p}`] = a[i]; s[`L:${p}`] = b[i]; });
        six.filter((id) => !a.includes(id)).forEach((id, i) => { s[`BN${i + 1}`] = id; });
        const v = objective(s) - BACKUP_PENALTY * (missingBackups(s, byId, backups).length + longMenShort(s, byId, o.minLongMen ?? 0));
        if (v > best) best = v;
      }
    }
  }
  return best;
}

const base: RosterRules = { name: "t", dh: true, ratingsMin: null, ratingsMax: null, cardYearMin: null, cardYearMax: null, isDraft: false, restrictions: { cards: 8 } };
const cases: { name: string; rules: RosterRules; o: ExactOptions; v4?: boolean; rest?: boolean }[] = [
  { name: "no cap", rules: base, o: {} },
  { name: "team cap", rules: { ...base, restrictions: { cards: 8, teamCap: 540 } }, o: {} },
  { name: "tier slots", rules: { ...base, restrictions: { cards: 8, slots: { P: 0, D: 1, G: 2, S: 2, B: 2, I: 1 } } }, o: {} },
  { name: "backups, a long man and two catchers", rules: { ...base, restrictions: { cards: 8, teamCap: 560 } }, o: { backups: true, minLongMen: 1, minCatchers: 2 } },
  { name: "the catcher's rest days", rules: base, o: { minCatchers: 2, backups: true }, rest: true },
  { name: "range behind the staff", rules: { ...base, restrictions: { cards: 8, teamCap: 560 } }, o: { minCatchers: 1 }, v4: true },
];

for (const c of cases) test(`the exact search finds the best roster there is: ${c.name}`, async () => {
  const solver = await highs();
  let checked = 0;
  for (let seed = 1; seed <= 4; seed++) {
    const { pool, R, L } = world(seed * 7919, 7, 4);
    const oo: ObjectiveOptions = { shape, runsR: R, runsL: L, lhpShare: 0.3, eraYear: 2010, challengerV4: c.v4 ?? false, staminaTerm: true, catcherRest: c.rest ? undefined : 0 };
    const obj = rosterObjective(pool, oo);
    const truth = bruteForce(pool, c.rules, c.o, obj.objective);
    const got = solveRoster(solver, pool, c.rules, shape, obj, { ...c.o, gap: 0.0001 });
    if (!Number.isFinite(truth)) { assert.equal(got, null, `seed ${seed}: no legal roster`); continue; }
    checked++;
    assert.ok(got, `seed ${seed}: an answer`);
    assert.ok(got.proven);
    // The range fit is a product solved by tangents, and a roster with no catcher off the lineup is priced a little low.
    assert.ok(got.score <= truth + 1e-6 && truth - got.score < (c.v4 || c.rest ? 1 : 0.0011), `seed ${seed}: ${got.score.toFixed(3)} against ${truth.toFixed(3)}`);
  }
  assert.ok(checked >= 2, `${checked} worlds had a legal roster`);
});

test("a two-way card in both roles pays for one roster spot", async () => {
  const { pool, R, L } = world(11, 9, 5);
  const bat = pool.find((c) => c.cardId === 1)!;
  const arm: FillCard = { ...bat, cardId: 1 + TWO_WAY_OFFSET, isPitcher: true, role: "SP", player: "two", ratings: { Stamina: 90, GB: 2, Stuff: 100 } };
  bat.player = "two";
  R.set(arm.cardId, 60); L.set(arm.cardId, 60); R.set(1, 60); L.set(1, 60);
  const dual: FillShape = { ...shape, bats: 7, benchKeys: ["BN1", "BN2", "BN3"] };
  const all = [...pool, arm];
  const got = solveRoster(await highs(), all, { ...base, restrictions: { cards: 8 } }, dual, rosterObjective(all, { shape: dual, runsR: R, runsL: L }), { dual: 1 });
  assert.ok(got);
  assert.equal(got.slots.SP1, arm.cardId);
  assert.ok(Object.values(got.slots).includes(1));
  assert.equal(new Set(Object.values(got.slots).map((id) => id % TWO_WAY_OFFSET)).size, 8);
});

test("with no DH, a two-way starter's days off his position are in the answer", async () => {
  const solver = await highs(), two: FillShape = { lineupPos: POS, spKeys: ["SP1", "SP2"], rpKeys: ["CL"], benchKeys: ["BN1", "BN2"], bats: 5 };
  const rules: RosterRules = { ...base, dh: false, restrictions: { cards: 7 } };
  let checked = 0, bit = 0;
  for (let seed = 1; seed <= 8; seed++) {
    const { pool, R, L } = world(seed * 104729, 7, 4);
    const bat = pool.find((c) => c.cardId === 1)!, arm: FillCard = { ...bat, cardId: 1 + TWO_WAY_OFFSET, isPitcher: true, role: "SP", player: "two", ratings: { Stamina: 90, GB: 2, Stuff: 100 } };
    bat.player = "two"; bat.ratings["Pos Rating 1B"] = 100;
    for (const m of [R, L]) { m.set(1, 45); m.set(arm.cardId, 30); }
    const all = [...pool, arm], byId = new Map(all.map((c) => [c.cardId, c]));
    const obj = rosterObjective(all, { shape: two, runsR: R, runsL: L, lhpShare: 0.3, eraYear: 1929, catcherRest: 0 });
    const can = Object.fromEntries([...POS.map((x) => `R:${x}`), "SP1", "SP2", "CL"].map((k) => [k, candidatesFor(k, all, rules, 0).map((c) => c.cardId)]));
    const bats = pool.filter((c) => !c.isPitcher && c.cardId !== 1).map((c) => c.cardId);
    const pick = (from: number[], k: number): number[][] => (k === 0 ? [[]] : from.flatMap((x, i) => pick(from.slice(i + 1), k - 1).map((r) => [x, ...r])));
    let truth = -Infinity;
    for (const four of pick(bats, 4)) {
      const five = [1, ...four], boards: number[][] = [];
      for (const c of can["R:C"]) for (const f of can["R:1B"]) for (const ss of can["R:SS"]) if (new Set([c, f, ss]).size === 3 && [c, f, ss].every((x) => five.includes(x))) boards.push([c, f, ss]);
      for (const s1 of can.SP1) for (const s2 of can.SP2) for (const cl of can.CL) {
        if (new Set([s1, s2, cl]).size < 3 || ![s1, s2].includes(arm.cardId) || cl === arm.cardId) continue;
        const named = [...five, s1, s2, cl].filter((x) => x !== arm.cardId).map((x) => byId.get(x)!.player).filter(Boolean);
        if (new Set(named).size < named.length) continue;
        for (const a of boards) for (const b of boards) {
          const x: FillResult = { SP1: s1, SP2: s2, CL: cl };
          POS.forEach((q, i) => { x[`R:${q}`] = a[i]; x[`L:${q}`] = b[i]; });
          five.filter((id) => !a.includes(id)).forEach((id, i) => { x[`BN${i + 1}`] = id; });
          truth = Math.max(truth, obj.objective(x));
        }
      }
    }
    const got = solveRoster(solver, all, rules, two, obj, { dual: 1, gap: 0.0001 });
    if (!Number.isFinite(truth)) { assert.equal(got, null, `seed ${seed}: no legal roster`); continue; }
    checked++;
    assert.ok(got?.proven, `seed ${seed}: a proven answer`);
    if (POS.some((q) => got.slots[`R:${q}`] === 1 || got.slots[`L:${q}`] === 1)) bit++;
    assert.ok(Math.abs(got.score - truth) < 0.0011, `seed ${seed}: ${got.score.toFixed(3)} against ${truth.toFixed(3)}`);
  }
  assert.ok(checked >= 3 && bit >= 1, `${checked} worlds checked, ${bit} with him in the field`);
});

test("no legal roster, no answer; a kept card stays", async () => {
  const { pool, R, L } = world(23, 9, 5);
  const obj = rosterObjective(pool, { shape, runsR: R, runsL: L });
  assert.equal(solveRoster(await highs(), pool, { ...base, restrictions: { cards: 8, teamCap: 100 } }, shape, obj), null);
  const worst = pool.filter((c) => !c.isPitcher).reduce((a, b) => (R.get(a.cardId)! < R.get(b.cardId)! ? a : b)).cardId;
  R.set(worst, -200); L.set(worst, -200);
  const kept = solveRoster(await highs(), pool, base, shape, rosterObjective(pool, { shape, runsR: R, runsL: L }), { keep: [worst] });
  assert.ok(kept && Object.values(kept.slots).includes(worst));
});

test("under a variant cap the exact search picks the copies too", async () => {
  const solver = await highs();
  const rules: RosterRules = { ...base, restrictions: { cards: 8, variantCap: 1 } };
  let baseBesideVariant = 0;
  for (let seed = 1; seed <= 3; seed++) {
    const { pool, R, L } = world(seed * 7919, 7, 2);
    // Every third card is owned both ways; his variant is a few runs better.
    const r = dice(seed * 31);
    const held = pool.map((c, i) => (i % 3 ? c : { ...c, variantOwned: true }));
    const { pool: both, added } = withOtherCopies(held, rules, (c) => ({ ...c, variant: true }));
    assert.ok(added.length >= 3);
    for (const c of added) { const up = 1 + 7 * r(); R.set(c.cardId, R.get(-c.cardId)! + up); L.set(c.cardId, L.get(-c.cardId)! + up); }
    const obj = rosterObjective(both, { shape, runsR: R, runsL: L, lhpShare: 0.3, eraYear: 2010, challengerV4: false, staminaTerm: true, catcherRest: 0 });
    const truth = bruteForce(both, rules, {}, obj.objective);
    const got = solveRoster(solver, both, rules, shape, obj, { gap: 0.0001 });
    assert.equal(got != null, Number.isFinite(truth), `seed ${seed}`);
    if (!got) continue;
    assert.ok(Math.abs(truth - got.score) < 0.0011, `seed ${seed}: ${got.score.toFixed(3)} against ${truth.toFixed(3)}`);
    const on = new Set(Object.values(got.slots));
    assert.equal([...on].filter((id) => on.has(-id)).length, 0, "one copy of a card");
    assert.ok([...on].filter((id) => id < 0).length <= 1);
    if ([...on].some((id) => id > 0 && added.some((c) => c.cardId === -id))) baseBesideVariant++;
    // A locked card is carried in whichever copy is worth it.
    const lock = held.find((c) => c.variantOwned && !on.has(c.cardId) && !on.has(-c.cardId));
    if (lock) {
      const k = solveRoster(solver, both, rules, shape, obj, { gap: 0.0001, keep: [lock.cardId] });
      if (k) assert.ok(Object.values(k.slots).some((id) => Math.abs(id) === lock.cardId));
    }
  }
  assert.ok(baseBesideVariant > 0, "a full cap still lets a base copy play");
});
