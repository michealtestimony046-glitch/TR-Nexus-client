import test from "node:test";
import assert from "node:assert/strict";
import { calculateStreak, getRisk, simulateOptOut } from "../../src/streak-calculator.js";

test("calculates day 1, finish date, and remaining days from the first day at 12", () => {
  const result = calculateStreak({ currentTesters: 15, reachedTwelveDate: "2026-12-01", today: new Date("2026-12-07T12:00:00Z"), targetBuffer: 15 });
  assert.equal(result.currentDay, 7);
  assert.equal(result.daysRemaining, 7);
  assert.equal(result.earliestApplyDate.toISOString().slice(0, 10), "2026-12-14");
  assert.equal(result.risk, "safe");
});

test("classifies safe, at risk, and reset counts against a recommended buffer", () => {
  assert.equal(getRisk(15, 15), "safe");
  assert.equal(getRisk(12, 15), "at risk");
  assert.equal(getRisk(11, 15), "reset");
});

test("simulates an opt-out below 12 as a restart", () => {
  const result = simulateOptOut({ currentTesters: 15, reachedTwelveDate: "2026-12-01", optOutCount: 4, optOutDay: 7, today: new Date("2026-12-07T12:00:00Z") });
  assert.equal(result.reset, true);
  assert.equal(result.simulatedTesters, 11);
  assert.equal(result.simulatedFinishDate.toISOString().slice(0, 10), "2026-12-21");
});
