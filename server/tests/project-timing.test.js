import test from "node:test";
import assert from "node:assert/strict";
import { getProjectTiming } from "../../src/project-timing.js";

test("standard launch packages show the 14-day tester participation window, not a delivery estimate", () => {
  for (const service of ["Launch Validation Starter", "Launch Intelligence", "Launch Assurance"]) {
    assert.deepEqual(getProjectTiming(service), {
      value: "14 days",
      label: "Testing Participation",
    });
  }
});

test("custom QA shows a scoped delivery schedule and no invented completion date", () => {
  assert.deepEqual(getProjectTiming("Custom QA Solutions"), {
    value: "Scoped",
    label: "Delivery Schedule",
  });
});

test("legacy or unknown services do not receive a generic delivery estimate", () => {
  assert.deepEqual(getProjectTiming("App Rescue Sprint"), {
    value: "Confirm",
    label: "Project Schedule",
  });
});
