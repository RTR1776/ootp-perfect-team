import { test } from "node:test";
import assert from "node:assert/strict";
import { copiesPicked, freeUpgrades, rationsVariants, spendVariants, withOtherCopies } from "./card-copies";
import { highs } from "./highs-load";
import { fitMaps, type FillCard, type FillShape } from "./roster-fill";
import { runExact, runSearch, toPlainFits, type SearchMessage, type SearchRequest } from "./roster-search";
import type { RosterRules } from "./roster-rules";

const capped = (variantCap: number | null, cards = 6): RosterRules => ({
  name: "Synthetic", dh: false, ratingsMin: null, ratingsMax: null, cardYearMin: null, cardYearMax: null, isDraft: false, restrictions: { cards, variantCap },
});
const card = (id: number, over: Partial<FillCard> = {}): FillCard => ({
  cardId: id, name: `C${id}`, val: 70, year: 1990, isPitcher: false, role: null, cardType: 4, ratings: {}, baseOwned: true, variantOwned: false, variant: false, ...over,
});
const hit = (id: number, pos: string, over: Partial<FillCard> = {}) => card(id, { ratings: { [`Pos Rating ${pos}`]: 90 }, ...over });
const arm = (id: number, role: string, over: Partial<FillCard> = {}) => card(id, { isPitcher: true, role, ratings: { Stamina: 80 }, ...over });
const flip = (c: FillCard): FillCard => ({ ...c, variant: !c.variant });

test("the other copy joins the pool only under a cap, and only for a card owned both ways", () => {
  const pool = [card(1, { variantOwned: true }), card(2), card(3, { variantOwned: true, baseOwned: false, variant: true }), card(4, { variantOwned: true, player: "ruth" })];
  const { pool: both, added } = withOtherCopies(pool, capped(2), flip);
  assert.deepEqual(added.map((c) => [c.cardId, c.variant, c.player]), [[-1, true, "#1"], [-4, true, "ruth"]]);
  assert.equal(both.find((c) => c.cardId === 1)!.player, "#1", "the two copies are one player");
  assert.equal(withOtherCopies(pool, capped(null), flip).added.length, 0, "free variants need no choice");
  assert.equal(withOtherCopies(pool, capped(0), flip).added.length, 0);
  assert.equal(rationsVariants({ restrictions: { variantsAllowed: false, variantCap: 5 } }), false);
});

test("a board goes back to card ids with the copies it switched", () => {
  assert.deepEqual(copiesPicked({ SP1: -7, CL: 8, "R:C": -9 }, (id) => id === -7), { slots: { SP1: 7, CL: 8, "R:C": 9 }, forms: { 7: true, 9: false } });
});

test("spare variant room goes to the men on the board, the most valuable first", () => {
  const pool = [1, 2, 3].flatMap((id) => [card(id, { variantOwned: true }), card(-id, { variantOwned: true, variant: true })]);
  const worth: Record<number, number> = { [-1]: 1, [-2]: 5, [-3]: 3 };
  const value = (s: Record<string, number>) => Object.values(s).reduce((n, id) => n + (worth[id] ?? 0), 0);
  assert.deepEqual(spendVariants({ a: 1, b: 2, c: 3 }, pool, capped(2), value), { a: 1, b: -2, c: -3 });
  const same = { a: 1, b: 2 };
  assert.equal(spendVariants(same, pool, capped(null), value), same);
});

test("a saved base copy opens as the variant under a cap while they all fit", () => {
  const owns = (id: number) => id !== 4;
  const forms = { 1: true, 2: false, 3: false, 4: false };
  assert.deepEqual([...freeUpgrades([1, 2, 3, 4], forms, capped(3), owns)], [2, 3]);
  assert.deepEqual([...freeUpgrades([1, 2, 3, 4], forms, capped(2), owns)], [], "Optimise picks between them");
  assert.deepEqual([...freeUpgrades([1, 2, 3, 4], forms, capped(null), owns)], [2, 3]);
  assert.deepEqual([...freeUpgrades([1, 2, 3, 4], forms, capped(0), owns)], []);
});

/** Daily Silver Slots, 2027-01-02: the board held the base Liriano with variants to spare. */
test("Optimise plays the variant of a card already on the board under a variant cap", async () => {
  const rules = capped(1);
  const shape: FillShape = { lineupPos: ["C", "1B", "SS"], spKeys: ["SP1"], rpKeys: ["CL"], benchKeys: ["BN1"], bats: 4 };
  const held = [hit(1, "C"), hit(2, "1B", { variantOwned: true }), hit(3, "SS"), hit(4, "C"), arm(11, "SP", { variantOwned: true }), arm(12, "RP")];
  const { pool } = withOtherCopies(held, rules, flip);
  const runs: [number, number][] = [[1, 5], [2, 9], [-2, 10], [3, 4], [4, 1], [11, 8], [-11, 14], [12, 3]];
  const board = { "R:C": 1, "R:1B": 2, "R:SS": 3, "L:C": 1, "L:1B": 2, "L:SS": 3, SP1: 11, CL: 12, BN1: 4 };
  const req: SearchRequest = { mode: "quick", board, pool, rules, shape, fits: toPlainFits(fitMaps(pool)), runsR: runs, runsL: runs, lhpShare: 0.3, locks: [11], minCatchers: 0 };
  const exact: SearchMessage[] = [], climb: SearchMessage[] = [];
  assert.equal(runExact(req, await highs(), (m) => exact.push(m)), true);
  runSearch(req, (m) => climb.push(m));
  for (const [how, out] of [["exact", exact], ["climb", climb]] as const) {
    const slots = out.at(-1)!.best!.slots;
    assert.equal(slots.SP1, -11, `${how}: the starter's variant`);
    assert.equal(slots["R:1B"], 2, `${how}: one variant is all the cap allows`);
  }
});
