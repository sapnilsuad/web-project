import assert from "node:assert/strict";
import test from "node:test";
import { isValidDeadline } from "./deadline.js";

test("accepts today and future dates but rejects past dates", () => {
  const now = new Date(2026, 11, 12, 12);

  assert.equal(isValidDeadline("2026-12-12", now), true);
  assert.equal(isValidDeadline("2026-12-13", now), true);
  assert.equal(isValidDeadline("2026-12-11", now), false);
});

test("rejects malformed or impossible calendar dates", () => {
  const now = new Date(2026, 11, 12);

  assert.equal(isValidDeadline("2026-2-12", now), false);
  assert.equal(isValidDeadline("2026-02-30", now), false);
});
