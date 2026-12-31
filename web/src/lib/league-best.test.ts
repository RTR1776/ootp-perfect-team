import test from "node:test";
import assert from "node:assert/strict";
import { bestLeagueTeam, oneCardEach } from "./league-best";
import { highs } from "./highs-load";
import { edit, modelReducer, type ModelState } from "./league-card-state";
import type { StaffArm } from "./league-arms";

const arm = (entry: string, sp: number | null, rp: number | null, stamina = 90): StaffArm => ({ entry, label: entry, sp, rp, stamina });

test("one card a player: his best, or the one that's locked", () => {
  const two = [{ player: "x", arm: arm("x1", 0.5, 0.1) }, { player: "x", arm: arm("x2", 0.2, 0.2) }];
  assert.deepEqual(oneCardEach(two).map((a) => a.entry), ["x1"]);
  assert.deepEqual(oneCardEach(two, { SP: ["x2"] }).map((a) => a.entry), ["x2"]);
});

test("the best team: a man who bats doesn't also pitch, and a short arm doesn't start", async () => {
  const bats = [0, 1, 2].map((id) => ({ id, player: `p${id}`, ratings: { "Pos Rating C": 80, "Pos Rating 1B": 80, "Pos Rating 2B": 80, "Pos Rating 3B": 80, "Pos Rating SS": 80, "Pos Rating CF": 80 } }));
  const r = bestLeagueTeam(await highs(), {
    bats, lineups: { slots: ["DH"], lhp: 0.4, cell: (id) => id }, batCount: 2,
    arms: [{ player: "p2", arm: arm("ace", 9, 9) }, { player: "short", arm: arm("short", 3, 1, 49) }, ...[1, 2, 3, 4, 5].map((i) => ({ player: `s${i}`, arm: arm(`s${i}`, i / 10, 0) }))],
    armCount: 6, ip: { sp: 180, rp: 70 },
  });
  assert.ok(r.bats!.ids.includes(2));
  assert.deepEqual(r.staff!.rotation.map((x) => x.entry).sort(), ["s1", "s2", "s3", "s4", "s5"]);
  assert.deepEqual(r.staff!.bullpen.map((x) => x.entry), ["short"]);
});

test("using the best team swaps the lists and keeps the locks of the men who stay", () => {
  const s = { bats: ["A", "B"], arms: ["P", "Q"], locks: { vR: { C: "A", SS: "B" }, vL: {} }, armLocks: { SP1: "P", CL: "Q" } } as unknown as ModelState;
  const out = modelReducer(s, edit.useTeam(["A", "C"], ["Q", "R"]));
  assert.deepEqual(out.bats, ["A", "C"]);
  assert.deepEqual(out.locks.vR, { C: "A" });
  assert.deepEqual(out.armLocks, { CL: "Q" });
});
