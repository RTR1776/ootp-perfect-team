import assert from "node:assert/strict";
import test from "node:test";
import { cardRecords, eventRecord, parseRecord, recordShift, slugOf, type RecordFile } from "./card-record";
import data from "@/data/card-record.json";
import { CARD_TERMS, termNames } from "./card-terms";
import { observedShift } from "./env-fit";
import { RECORD_K } from "./calibration";
import { TWO_WAY_OFFSET } from "@/lib/two-way";

const file: RecordFile = { fittedAt: "2026-12-31", series: [["iron", 2010], ["iron-pre20261207", 1975], ["gold", 2010], ["dead", 1908]], cards: "7:0,1000,100;1,1000,300;2,2000,-400;3,1000,800|8:2,500,50" };

test("lines unpack to runs", () => {
  assert.deepEqual(parseRecord(file.cards).get(8), [{ series: 2, n: 500, runs: 5 }]);
  assert.equal(slugOf("iron-pre20261207"), "iron");
});

test("own event and its earlier format count whole, others at half, across 1946 at a quarter of that", () => {
  const r = cardRecords([7], { series: "iron", year: 2010 }, file).get(7)!;
  assert.equal(r.n, 1000 + 1000 + 1000 + 125);
  assert.ok(Math.abs(r.runs - (700 * (10 + 30 - 20 + 10)) / 3125) < 1e-9);
  assert.equal(r.own, 2000); assert.equal(r.faced, 5000);
  const dead = cardRecords([7], { series: "dead", year: 1908 }, file).get(7)!;
  assert.equal(dead.n, 1000 + 0.125 * 4000);
});

test("an excluded event takes its earlier format with it", () => {
  const r = cardRecords([7], { series: "iron", year: 2010, exclude: ["iron"] }, file).get(7)!;
  assert.equal(r.own, 0); assert.equal(r.n, 1125);
});

test("eventRecord: the shift is n/(n+K) of the gap, variants read their card, two-way forms have none", () => {
  const o = eventRecord([1, -1, TWO_WAY_OFFSET + 1], {});
  assert.ok(!o.has(TWO_WAY_OFFSET + 1));
  const r = { n: 3000, runs: 8, model: 0 };
  assert.equal(observedShift(20, 10, r, RECORD_K, false), 4);
  assert.equal(recordShift(r, false), 4);
  assert.ok(Math.abs(observedShift(20, 10, r, RECORD_K, true) - (3000 / 13000) * 8) < 1e-9);
});

test("the shipped record was measured from the prices in use", { skip: !!(process.env.NEXT_PUBLIC_OOTP_VARIANT_TERM || process.env.NEXT_PUBLIC_OOTP_HAND_TERM) }, () => {
  assert.deepEqual((data as unknown as RecordFile).terms, termNames(CARD_TERMS), "a term changed without rerunning pnpm model:record");
});

test("the shipped file covers the catalogue's play", () => {
  const all = cardRecords([83846, 62690], { series: "bronzeweekly", year: 2010 });
  assert.ok([...all.values()].every((r) => r.n > 0 && Number.isFinite(r.runs) && Math.abs(r.runs) < 300));
});
