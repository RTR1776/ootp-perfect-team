import test from "node:test";
import assert from "node:assert/strict";
import { impliedBaseCopies, impliedBaseRow, matchCollectionToShop, type CollectionCard } from "./collection";

test("a variant with no base row implies the base copy, except a clubhouse card's", () => {
  const rows = [
    { cardId: 1, isVariant: true },                                // variant only: base implied
    { cardId: 2, isVariant: true }, { cardId: 2, isVariant: false }, // both listed: nothing to add
    { cardId: 3, isVariant: false },                               // base only
    { cardId: 4, isVariant: true },                                // clubhouse: not assumed
    { cardId: null, isVariant: true },                             // unmatched: skipped
    { cardId: 1, isVariant: true },                                // listed twice: implied once
  ];
  assert.deepEqual(impliedBaseCopies(rows, (id) => id === 4), [1]);
});

test("the implied row is a base copy marked as implied, with the variant's name and value", () => {
  const variant = { cardId: 7, name: "Steve Pearce", pos: "1B", cardValue: 69, released: "03/13/2026", isVariant: true };
  const r = impliedBaseRow(variant);
  assert.equal(r.isVariant, false);
  assert.equal(r.matchQuality, "implied");
  assert.equal(r.cardId, 7);
  assert.deepEqual(r.ratings, {});
});

test("a respelled name matches its card on identical ratings, and only then", () => {
  const shopRatings = { "Stuff vL": 70, "Control vL": 58, "pBABIP vL": 94, "pHR vL": 94, "Stuff vR": 77, "Control vR": 60, "pBABIP vR": 96, "pHR vR": 100 };
  const shopCard = (cardId: number, name: string, ratings = shopRatings) => ({ cardId, name, cardValue: 55, isPitcher: true, ratings });
  const mine: CollectionCard = {
    pos: "SP", name: "Murray Gillispie", bats: "R", throws: "L", cardValue: 55, isVariant: false, isActive: false, released: null, last10: null, buy: null,
    ratings: { "STU vL": 70, "CON vL": 58, "PBABIP vL": 94, "HRA vL": 94, "STU vR": 77, "CON vR": 60, "PBABIP vR": 96, "HRA vR": 100 },
  };
  const match = (shop: ReturnType<typeof shopCard>[], card = mine) => matchCollectionToShop([card], shop as never).matched[0];

  const hit = match([shopCard(87677, "Murray Gillespie")]);
  assert.equal(hit.cardId, 87677);
  assert.equal(hit.matchDistance, 0);
  assert.equal(hit.matchQuality, "exact");
  assert.equal(match([shopCard(87677, "Murray Gillespie", { ...shopRatings, "Stuff vL": 71 })]).cardId, null, "one rating off");
  assert.equal(match([shopCard(1, "A"), shopCard(2, "B")]).cardId, null, "two cards alike");
  assert.equal(match([shopCard(87677, "Murray Gillespie")], { ...mine, isVariant: true }).cardId, null, "a variant");
});
