import test from "node:test";
import assert from "node:assert/strict";
import { elapsedPortalDays, formatPortalDate, toValidPortalDate } from "../../src/portal-date.js";

test("portal date formatting handles valid and invalid values", () => {
  assert.equal(toValidPortalDate("not-a-date"), null);
  assert.equal(formatPortalDate("not-a-date"), "Date unavailable");
  assert.equal(formatPortalDate(null), "Date unavailable");
  assert.match(formatPortalDate("2026-12-01T12:00:00.000Z"), /Dec 1, 2026/);
});

test("elapsed project days ignores invalid dates and clamps future dates", () => {
  assert.equal(elapsedPortalDays("bad date", Date.parse("2026-12-02T00:00:00Z")), null);
  assert.equal(elapsedPortalDays("2026-12-01T00:00:00Z", Date.parse("2026-12-04T00:00:00Z")), 3);
  assert.equal(elapsedPortalDays("2026-12-05T00:00:00Z", Date.parse("2026-12-04T00:00:00Z")), 0);
});
