import { test } from "node:test";
import assert from "node:assert/strict";
import { blockedIn, isBlocked } from "./blocked-cards";
import { TWO_WAY_OFFSET } from "./two-way";

test("a blocked card is blocked as either copy and in either role, and nobody else is", () => {
  for (const id of [87764, -87764, TWO_WAY_OFFSET + 87764]) assert.ok(isBlocked(id), String(id));
  assert.ok(!isBlocked(87243));
});

test("a lock on the page overrides the block", () => {
  assert.deepEqual(blockedIn([87764, 87243]), [87764]);
  assert.deepEqual(blockedIn([87764, 87243], new Set([87764])), []);
});
