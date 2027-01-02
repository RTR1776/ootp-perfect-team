import assert from "node:assert/strict";
import test from "node:test";
import { duplicateExports, withCopySeries } from "./duplicate-exports";

const f = (name: string, sha256: string) => ({ name, sha256 });
const count = (n: Record<string, number>) => (s: string) => n[s] ?? 0;

test("the copy under the event's own series is the one read", () => {
  const d = duplicateExports([f("liveplusdaily_171.csv", "a"), f("liveplus_171.csv", "a"), f("openheart_171.csv", "a"), f("liveplus_172.csv", "b")], new Set(["liveplus"]), count({ liveplusdaily: 99 }));
  assert.deepEqual([...d].sort(), [["liveplusdaily_171.csv", "liveplus_171.csv"], ["openheart_171.csv", "liveplus_171.csv"]]);
});

test("two events' names: the one with the most files", () => {
  const d = duplicateExports([f("silverandfriends_105.csv", "a"), f("silverfriendsslots_105.csv", "a")], new Set(["silverandfriends", "silverfriendsslots"]), count({ silverandfriends: 6, silverfriendsslots: 24 }));
  assert.deepEqual([...d], [["silverandfriends_105.csv", "silverfriendsslots_105.csv"]]);
});

test("one event, two runs: the lower run; different contents are left alone", () => {
  const d = duplicateExports([f("timetravelersslots_118.csv", "a"), f("timetravelersslots_117.csv", "a"), f("timetravelersslots_119.csv", "b")], new Set(["timetravelersslots"]), count({}));
  assert.deepEqual([...d], [["timetravelersslots_118.csv", "timetravelersslots_117.csv"]]);
});

test("a one-series import takes in the series it shares a run with, and only those", () => {
  const files = [f("liveplusdaily_171.csv", "a"), f("liveplus_171.csv", "a"), f("liveplus_9.csv", "b"), f("openheart_9.csv", "b"), f("bagels_1.csv", "c"), f("bagels_2.csv", "c")];
  assert.deepEqual([...withCopySeries(new Set(["liveplusdaily"]), files)].sort(), ["liveplus", "liveplusdaily", "openheart"]);
  assert.deepEqual([...withCopySeries(new Set(["bagels"]), files)], ["bagels"]);
});
