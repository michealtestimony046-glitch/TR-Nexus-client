import test from "node:test";
import assert from "node:assert/strict";
import { classifyTesterCount, getPlatformJourney, getTestWindowEnd } from "../../src/test-program-rules.js";
import { isProjectTestingAdmin, createProjectTestingRouter } from "../routes/project-testing.js";
import express from "express";

const start = "2026-12-01";
test("Android counts Day 1 on the start date in the project's time zone", () => {
  const result = getPlatformJourney({ platform: "android", testStartDate: start, testTimezone: "America/Los_Angeles", counts: [{ date: start, optedInCount: 13 }], now: new Date("2026-12-02T07:30:00.000Z") });
  assert.equal(result.day, 1);
  assert.equal(result.status, "low_buffer");
});

test("tester counts map to the required no-running, risk, buffer and safe bands", () => {
  assert.deepEqual([11,12,13,14,15].map(classifyTesterCount), ["not_running","at_risk","low_buffer","low_buffer","safe"]);
});

test("Android logged low count produces restart warning and restarts continuous count", () => {
  const result = getPlatformJourney({ platform: "android", testStartDate: start, testTimezone: "UTC", counts: [
    {date:"2026-12-01",optedInCount:13},{date:"2026-12-02",optedInCount:12},{date:"2026-12-03",optedInCount:11},{date:"2026-12-04",optedInCount:13},
  ], now: new Date("2026-12-04T12:00:00Z") });
  assert.equal(result.restartWarning, true);
  assert.equal(result.status, "at_risk");
  assert.equal(result.day, 1);
  assert.equal(result.streakStartDate, "2026-12-04");
});

test("iOS uses a window and elapsed days, not Google Play streak classification", () => {
  const result = getPlatformJourney({ platform: "ios", testStartDate: start, testLengthDays: 7, counts: [{date:start,optedInCount:3}], now: new Date("2026-12-04T12:00:00Z") });
  assert.equal(result.status, "testing_window");
  assert.equal(result.day, 4);
  assert.equal(result.totalDays, 7);
  assert.equal(result.restartWarning, false);
  assert.equal(getTestWindowEnd(start, 7), "2026-12-07");
});

test("admin auth is exact and testing endpoints enforce own-project isolation", async (t) => {
  const adminReq = { headers: { "x-admin-key": "ops" } };
  assert.equal(isProjectTestingAdmin(adminReq, "ops"), true);
  assert.equal(isProjectTestingAdmin({ headers: { "x-admin-key": "wrong" } }, "ops"), false);
  const app = express(); app.use(express.json());
  app.use("/api/project-testing", createProjectTestingRouter({
    isAdmin: (req) => isProjectTestingAdmin(req, "ops"), validateSession: async (token) => token === "owner" ? {email:"owner@example.test"} : token === "other" ? {email:"other@example.test"} : null,
    checkRateLimit: () => true, ensureSchema: async () => {}, getProjectById: async (id) => ({id,email:"owner@example.test",platform:"ios",test_status:"testing"}),
    getProjectTestData: async (_id, clientOnly) => ({testers:clientOnly?[]:[{handle:"secret"}],counts:[],events:clientOnly?[]:[{summary:"private"}]}),
  }));
  const server = await new Promise((resolve) => { const s=app.listen(0,"127.0.0.1",()=>resolve(s)); });
  t.after(() => new Promise((resolve,reject)=>server.close((err)=>err?reject(err):resolve())));
  const url=`http://127.0.0.1:${server.address().port}/api/project-testing/project-1`;
  assert.equal((await fetch(url)).status,401);
  const other=await fetch(url,{headers:{authorization:"Bearer other"}}); assert.equal(other.status,404);
  const own=await fetch(url,{headers:{authorization:"Bearer owner"}}).then(r=>r.json()); assert.deepEqual(own.testers,[]); assert.equal(own.project.email,undefined);
  const admin=await fetch(url,{headers:{"x-admin-key":"ops"}}).then(r=>r.json()); assert.equal(admin.testers[0].handle,"secret");
});

test("admin start-test requires a below-target override note and records a client-visible event", async (t) => {
  const events = []; const updates = [];
  const app = express(); app.use(express.json());
  app.use("/api/project-testing", createProjectTestingRouter({
    isAdmin: (req) => req.headers["x-admin-key"] === "ops",
    getProjectById: async () => ({ id: "p-start", email: "owner@example.test", platform: "android", test_timezone: "UTC", target_testers: 12, test_status: "ready_to_start" }),
    getProjectTestData: async () => ({ counts: [{ optedInCount: 10 }] }),
    updateFields: async (_id, fields) => { updates.push(fields); return { id: "p-start", ...fields }; },
    addProjectEvent: async (_id, event) => { events.push(event); return event; },
    ensureSchema: async () => {}, checkRateLimit: () => true,
  }));
  const server = await new Promise((resolve) => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
  t.after(() => new Promise((resolve, reject) => server.close((err) => err ? reject(err) : resolve())));
  const url = `http://127.0.0.1:${server.address().port}/api/project-testing/p-start/start`;
  assert.equal((await fetch(url, { method: "POST", headers: { "x-admin-key": "ops", "content-type": "application/json" }, body: JSON.stringify({ start_at: "2026-12-21T13:00:00Z" }) })).status, 409);
  const result = await fetch(url, { method: "POST", headers: { "x-admin-key": "ops", "content-type": "application/json" }, body: JSON.stringify({ start_at: "2026-12-21T13:00:00Z", override: true, override_note: "Operations confirmed the remaining testers are joining today." }) }).then((r) => r.json());
  assert.equal(result.ok, true); assert.equal(updates[0].test_status, "testing"); assert.equal(events[0].type, "test_started"); assert.equal(events[0].visibleToClient, true);
});

test("restart count is admin-only and requires a reason", async (t) => {
  const app = express(); app.use(express.json());
  app.use("/api/project-testing", createProjectTestingRouter({
    isAdmin: (req) => req.headers["x-admin-key"] === "ops", validateSession: async () => null, getProjectById: async () => ({ id: "p-restart", test_timezone: "UTC" }),
    updateFields: async (_id, fields) => ({ id: "p-restart", ...fields }), addProjectEvent: async (_id, event) => event,
    ensureSchema: async () => {}, checkRateLimit: () => true,
  }));
  const server = await new Promise((resolve) => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
  t.after(() => new Promise((resolve, reject) => server.close((err) => err ? reject(err) : resolve())));
  const url = `http://127.0.0.1:${server.address().port}/api/project-testing/p-restart/restart`;
  const missingReason = await fetch(url, { method: "POST", headers: { "x-admin-key": "ops", "content-type": "application/json" }, body: "{}" });
  const unauthenticated = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ reason: "Tester count fell below the required minimum." }) });
  assert.equal(missingReason.status, 400);
  assert.equal(unauthenticated.status, 401);
});
