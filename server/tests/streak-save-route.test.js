import test from "node:test";
import assert from "node:assert/strict";
import {
  STREAK_API_PREFIX,
  STREAK_APPS_ROUTE,
  default as streakRouter,
} from "../routes/streak.js";
import { buildCreateStreakAppRequest, STREAK_APPS_PATH } from "../../src/streak-api.js";

test("Save app sends POST to the Express streak app route", () => {
  const request = buildCreateStreakAppRequest({
    apiBase: "https://api.example.test",
    token: "test-session",
    name: "Example app",
    testStartDate: "2026-12-10",
    reminderTimezone: "Europe/Paris",
  });
  const expectedPath = `${STREAK_API_PREFIX}${STREAK_APPS_ROUTE}`;
  const saveRoute = streakRouter.stack.find((layer) => layer.route?.path === STREAK_APPS_ROUTE && layer.route.methods.post);

  assert.equal(STREAK_APPS_PATH, expectedPath);
  assert.equal(new URL(request.url).pathname, expectedPath);
  assert.equal(request.init.method, "POST");
  assert.equal(saveRoute?.route?.methods?.post, true);
  assert.deepEqual(JSON.parse(request.init.body), {
    name: "Example app",
    testStartDate: "2026-12-10",
    reminderTimezone: "Europe/Paris",
  });
});
