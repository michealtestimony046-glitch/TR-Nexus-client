import test from "node:test";
import assert from "node:assert/strict";
import { getClientTestingProgress } from "../../src/client-testing-progress.js";

test("missing test timing never uses onboarding checklist completion as test progress", () => {
  const data = {
    project: { test_status: "testing", test_length_days: 14 },
    items: [{ required: true, status: "done" }, { required: true, status: "done" }],
  };

  assert.equal(getClientTestingProgress(data), 0);
});

test("test progress follows the journey and caps at 100 percent", () => {
  assert.equal(getClientTestingProgress({ journey: { day: 1, totalDays: 14, progress: 7 } }), 7);
  assert.equal(getClientTestingProgress({ journey: { day: 20, totalDays: 14, progress: 120 } }), 100);
});

test("completed testing is shown as complete", () => {
  assert.equal(getClientTestingProgress({ project: { test_status: "complete" } }), 100);
});

test("an active test with a start date does not appear complete on its first day", () => {
  assert.equal(getClientTestingProgress({ project: { test_status: "testing", test_start_date: new Date().toISOString(), test_length_days: 14 } }), 0);
});
