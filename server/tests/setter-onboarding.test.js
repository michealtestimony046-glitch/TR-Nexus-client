import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { createSetterRouter } from "../routes/setters.js";

const adminKey = "ops-test-key";
const email = "setter@example.test";
const setter = {
  id: 5,
  user_id: email,
  setter_code: "S001-TA",
  full_name: "Test Applicant",
  discord_username: "test_user",
  discord_id: "12345678901234567",
  status: "Approved",
  invite_url: null,
  invite_expires_at: null,
  private_channel_id: null,
  private_channel_url: null,
};
const settings = [
  { key: "discord_ids", value: { setter_role: "22345678901234567", setter_category: "32345678901234567", invite_channel: "42345678901234567", guide_channel: "52345678901234567", checkin_channel: "62345678901234567" } },
  { key: "invite_expiry_days", value: 7 },
  { key: "invite_max_uses", value: 1 },
];

async function createServer(ticketResponses = [], ticketDelayMs = 0) {
  const audit = [];
  const calls = [];
  const current = { ...setter };
  let responseIndex = 0;
  const activeLocks = new Map();
  async function database(strings, ...values) {
    const sql = strings.join(" ");
    if (sql.includes("INSERT INTO setter_onboarding_locks")) {
      const key = `${values[0]}:${values[1]}`;
      if (activeLocks.has(key)) return [];
      activeLocks.set(key, values[2]);
      return [{ lock_token: values[2] }];
    }
    if (sql.includes("DELETE FROM setter_onboarding_locks")) {
      const key = `${values[0]}:${values[1]}`;
      if (activeLocks.get(key) === values[2]) activeLocks.delete(key);
      return [];
    }
    if (sql.includes("FROM setter_settings")) return settings;
    if (sql.includes("FROM setters WHERE LOWER(user_id)")) return [current];
    if (sql.includes("FROM setters WHERE id =")) return [current];
    if (sql.includes("UPDATE setters SET invite_url")) {
      [current.invite_url, current.invite_expires_at, current.status] = values;
      return [];
    }
    if (sql.includes("UPDATE setters SET status")) {
      current.status = values[0];
      return [];
    }
    if (sql.includes("INSERT INTO setter_audit_log")) {
      audit.push({ action: values[1], entity: values[2], entity_id: values[3] });
      return [];
    }
    return [];
  }
  database.query = async () => [];
  const app = express();
  app.use(express.json());
  app.use("/api/setters", createSetterRouter({
    adminPassword: adminKey,
    getDatabase: () => database,
    validateSession: async (token) => token === "setter-session" ? { email } : null,
    ticketServiceUrl: "https://ticket-service.test",
    internalSecret: "ticket-service-secret",
    fetch: async (url, init) => {
      calls.push({ url, body: JSON.parse(init.body) });
      if (ticketDelayMs) await new Promise((resolve) => setTimeout(resolve, ticketDelayMs));
      const item = ticketResponses[responseIndex++] || { ok: true, url: "https://discord.gg/test-invite" };
      return new Response(JSON.stringify(item), { status: 200, headers: { "content-type": "application/json" } });
    },
  }));
  const server = await new Promise((resolve) => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
  return { server, baseUrl: `http://127.0.0.1:${server.address().port}/api/setters`, audit, calls, current };
}

test("applicant invite clicks create once and reuse the saved invite until expiry", async (t) => {
  const app = await createServer();
  t.after(() => new Promise((resolve, reject) => app.server.close((error) => error ? reject(error) : resolve())));
  const headers = { authorization: "Bearer setter-session", "content-type": "application/json" };
  const first = await fetch(`${app.baseUrl}/onboarding/invite`, { method: "POST", headers, body: "{}" }).then((res) => res.json());
  const second = await fetch(`${app.baseUrl}/onboarding/invite`, { method: "POST", headers, body: "{}" }).then((res) => res.json());
  assert.equal(first.inviteUrl, "https://discord.gg/test-invite");
  assert.equal(first.reused, false);
  assert.equal(second.reused, true);
  assert.equal(app.calls.length, 1);
  assert.equal(app.current.status, "Invited");
  assert.deepEqual(app.audit.map((row) => row.action), ["invite_created", "invite_reused"]);
});

test("non-members remain un-onboarded and never trigger private channel creation", async (t) => {
  const app = await createServer([{ ok: true, status: "not_member" }]);
  t.after(() => new Promise((resolve, reject) => app.server.close((error) => error ? reject(error) : resolve())));
  const response = await fetch(`${app.baseUrl}/onboarding/complete`, {
    method: "POST",
    headers: { authorization: "Bearer setter-session", "content-type": "application/json" },
    body: "{}",
  });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.status, "not_member");
  assert.equal(app.current.private_channel_id, null);
  assert.equal(app.calls.length, 1);
  assert.match(app.calls[0].url, /\/api\/setter\/verify$/);
  assert.deepEqual(app.audit.map((row) => row.action), ["discord_member_not_found"]);
});


test("concurrent invite requests are serialized and do not create duplicate Discord invites", async (t) => {
  const app = await createServer([], 60);
  t.after(() => new Promise((resolve, reject) => app.server.close((error) => error ? reject(error) : resolve())));
  const headers = { authorization: "Bearer setter-session", "content-type": "application/json" };
  const makeRequest = () => fetch(`${app.baseUrl}/onboarding/invite`, { method: "POST", headers, body: "{}" });
  const responses = await Promise.all([makeRequest(), makeRequest()]);
  const bodies = await Promise.all(responses.map((response) => response.json()));
  assert.equal(app.calls.length, 1);
  assert.deepEqual(responses.map((response) => response.status).sort(), [200, 409]);
  assert.ok(bodies.some((body) => body.code === "onboarding_request_in_progress"));
  const retry = await makeRequest();
  assert.equal(retry.status, 200);
  assert.equal((await retry.json()).reused, true);
  assert.equal(app.calls.length, 1);
});


test("concurrent admin resend clicks create one new invite only", async (t) => {
  const app = await createServer([], 60);
  t.after(() => new Promise((resolve, reject) => app.server.close((error) => error ? reject(error) : resolve())));
  const headers = { "x-admin-key": adminKey, "content-type": "application/json" };
  const makeRequest = () => fetch(`${app.baseUrl}/admin/setters/5/invite`, { method: "POST", headers, body: "{}" });
  const responses = await Promise.all([makeRequest(), makeRequest()]);
  const bodies = await Promise.all(responses.map((response) => response.json()));
  assert.equal(app.calls.length, 1);
  assert.deepEqual(responses.map((response) => response.status).sort(), [200, 409]);
  assert.ok(bodies.some((body) => body.code === "onboarding_request_in_progress"));
});
