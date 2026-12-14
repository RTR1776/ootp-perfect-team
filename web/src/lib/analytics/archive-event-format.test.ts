import assert from "node:assert/strict";
import test from "node:test";
import { archivedPricing, restrictionFormat } from "./archive-event-format";

test("Cap/Slots groups require structured roster restrictions", () => {
  const rows: Parameters<typeof restrictionFormat>[0][] = [
    { teamCap: 1888, slots: null }, { teamCap: null, slots: { P: 1, D: 0, I: 25 } },
    { teamCap: 1888, slots: { P: 1, I: 25 } }, { teamCap: null, slots: null },
    { teamCap: null, notes: ["cap"] }, { notes: ["Daily Slots"] }, null,
    { teamCap: "1888", slots: null }, { teamCap: 0, slots: null },
    { slots: {} }, { slots: { P: 0 } }, { slots: { P: 27 } }, { slots: { P: -1 } },
    { slots: { Perfect: 2 } }, { slots: { P: 4.5 } }, { cards: 20, slots: { P: 23 } },
  ];
  assert.deepEqual(rows.map(restrictionFormat), ["cap", "slots", "cap+slots", "neither", ...Array(12).fill("unknown")]);
});

test("archive pricing uses the run's format and does not extrapolate stale rules", () => {
  const t = {
    env_year: 1996, stadium: "new park",
    restrictions: { slots: { P: 2 }, formatSince: "2026-10-19",
      previousFormat: { envYear: 1916, stadium: "old park",
        restrictions: { teamCap: 1850, formatSince: "2026-09-21" } } },
  };
  assert.deepEqual(archivedPricing(t, "2026-10-19"), { format: "slots", source: "catalogue", year: 1996, stadium: "new park", capped: false });
  assert.deepEqual(archivedPricing(t, "2026-10-18"), { format: "cap", source: "previous", year: 1916, stadium: "old park", capped: true });
  assert.equal(archivedPricing(t, "2026-09-21").format, "cap");
  for (const at of [null, "2026-09-20", "2026-02-30"]) {
    const r = archivedPricing(t, at);
    assert.equal(r.format, "unknown");
    assert.equal(r.capped, true);
  }
  assert.equal(archivedPricing({ ...t, restrictions: { teamCap: 1850, previousFormat: {} } }, "2026-10-20").format, "unknown");
  assert.equal(archivedPricing({ ...t, restrictions: { ...t.restrictions, previousFormat: { restrictions: { teamCap: 1850 } } } }, "2026-10-18").format, "unknown");
});

test("resolved archive flags preserve the builder's Cap-vs-Slots batting calibration", async () => {
  const { envFitMaps, CALIBRATION } = await import("./env-fit");
  const { eraTable } = await import("./tournament-env");
  const era = eraTable["2010"].rates;
  const ratings: Record<string, number> = {};
  for (const k of ["Avoid K", "Eye", "Power", "Gap", "BABIP"]) {
    for (const side of ["", " vL", " vR"]) ratings[k + side] = k === "Power" ? 140 : 130;
  }
  ratings["Avoid Ks"] = 130;
  const pool = [{ cardId: 1, isPitcher: false, bats: "R", throws: null, ratings }];
  const project = (restrictions: unknown) => {
    const { capped } = archivedPricing({ restrictions, env_year: 2010, stadium: null }, null);
    return envFitMaps(pool, { capped, era, park: null, tournamentTerms: true }).runsR.get(1);
  };
  const original = CALIBRATION.hit.bend?.applied;
  assert.ok(CALIBRATION.hit.bend, "the fixture requires both lines in the shipped calibration");
  try {
    CALIBRATION.hit.bend.applied = false;
    const straight = project({ slots: { P: 2 } });
    assert.ok(Number.isFinite(straight));
    CALIBRATION.hit.bend.applied = true;
    assert.notEqual(project({ slots: { P: 2 } }), straight);
    assert.equal(project({ teamCap: 1888, slots: null }), straight);
    assert.equal(project({ teamCap: 1888, slots: { P: 2 } }), straight);
    assert.equal(project(null), straight);
  } finally {
    CALIBRATION.hit.bend.applied = original!;
  }
});
