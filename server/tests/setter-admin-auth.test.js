import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { createSetterRouter } from "../routes/setters.js";

const OPS_ADMIN_KEY = "test-ops-admin-key";
const application = {
  id: 1,
  email: "applicant@example.test",
  answers: { full_name: "Test Applicant", discord_username: "test#0001", time_zone: "UTC", agree_rules: true },
  status: "applied",
  applied_at: "2026-01-01T00:00:00.000Z",
};

function createTestDatabase(calls = []) {
  async function database(strings, ...values) {
    const sql = strings.join(" ");
    calls.push({ sql, values });
    if (sql.includes("INSERT INTO setter_onboarding_locks")) return [{ lock_token: values[2] }];
    if (sql.includes("FROM setter_settings")) return [
      { key: "discord_ids", value: { setter_role: "22345678901234567", setter_category: "52345678901234567", invite_channel: "62345678901234567", guide_channel: "72345678901234567", checkin_channel: "82345678901234567" } },
      { key: "invite_expiry_days", value: 7 }, { key: "invite_max_uses", value: 1 },
      { key: "training_link", value: "https://portal.trlabs.tech/setters" },
      { key: "channel_name_pattern", value: "setter-{username}" },
    ];
    if (sql.includes("FROM setters WHERE id =")) return [{ id: 5, user_id: application.email, setter_code: "S001-TA", full_name: "Test Applicant", discord_username: "test_user", discord_id: "12345678901234567", status: "Approved", invite_url: null, private_channel_id: null }];
    if (sql.includes("FROM setter_applications WHERE id =")) return [application];
    if (sql.includes("FROM setter_applications WHERE LOWER(email)")) return values[0] === application.email ? [application] : [];
    if (sql.includes("FROM setters WHERE LOWER(user_id)")) return values[0] === application.email ? [{ id: 5, setter_code: "S001-TA", full_name: "Test Applicant", status: "Approved" }] : [];
    if (sql.includes("SELECT COALESCE(MAX(CAST(SUBSTRING(setter_code")) return [{ next_number: 1 }];
    if (sql.includes("SELECT id FROM setters WHERE setter_code")) return [];
    if (sql.includes("INSERT INTO setters")) return [{ id: 5, setter_code: "S001-TA", full_name: "Test Applicant", discord_username: "test#0001" }];
    if (sql.includes("RETURNING id") && sql.includes("UPDATE setter_applications")) return [{ id: 1 }];
    if (sql.includes("INSERT INTO setter_applications")) return [{ id: 2 }];
    if (sql.includes("DELETE FROM setter_applications")) return { count: 1 };
    if (sql.includes("COALESCE(role, 'client')")) return [{ email: values[0], role: values[0] === "staff@example.test" ? "staff" : "setter" }];
    return [];
  }
  database.query = async () => [];
  return database;
}

async function createTestServer(options = {}) {
  const app = express();
  const databaseCalls = [];
  app.use(express.json());
  app.use("/api/setters", createSetterRouter({
    adminPassword: OPS_ADMIN_KEY,
    getDatabase: options.getDatabase || (() => createTestDatabase(databaseCalls)),
    ticketServiceUrl: "https://ticket-service.test",
    internalSecret: "ticket-service-test-secret",
    fetch: async (url) => {
      const pathname = new URL(url).pathname;
      const body = pathname.endsWith("/invite") ? { ok: true, url: "https://discord.gg/test-invite" }
        : pathname.endsWith("/verify") ? { ok: true, status: "member", roleAdded: true }
          : { ok: true, channelId: "92345678901234567", url: "https://discord.com/channels/42345678901234567/92345678901234567" };
      return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
    },
    validateSession: async (token) => {
      const emails = { "staff-session": "staff@example.test", "owner-session": application.email, "other-session": "other@example.test" };
      return emails[token] ? { email: emails[token] } : null;
    },
    checkRateLimit: () => true,
  }));
  const server = await new Promise((resolve) => {
    const listeningServer = app.listen(0, "127.0.0.1", () => resolve(listeningServer));
  });
  const address = server.address();
  return { server, baseUrl: `http://127.0.0.1:${address.port}/api/setters`, databaseCalls };
}

const adminEndpoints = [
  ["GET", "/admin/applications"],
  ["POST", "/admin/applications/1/approve", {}],
  ["POST", "/admin/applications/1/decline", { reason: "test" }],
  ["POST", "/admin/applications/1/question", { message: "Please clarify" }],
  ["GET", "/admin/settings"],
  ["PUT", "/admin/settings", { settings: {} }],
  ["GET", "/admin/leads"],
  ["GET", "/admin/checkins"],
  ["GET", "/admin/payouts"],
  ["GET", "/admin/setters"],
  ["POST", "/admin/setters/5/invite", {}],
  ["POST", "/admin/setters/5/verify", {}],
  ["POST", "/admin/setters/5/channel", {}],
  ["POST", "/admin/setters/5/mark-joined", {}],
  ["POST", "/admin/setters/5/approval-message-copied", {}],
  ["POST", "/admin/test-data/seed", {}],
  ["DELETE", "/admin/test-data"],
];

async function request(baseUrl, [method, path, body], headers = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { ...headers, ...(body ? { "content-type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return response;
}

test("every Setter admin endpoint accepts the shared OPS x-admin-key and denies missing credentials", async (t) => {
  const { server, baseUrl, databaseCalls } = await createTestServer();
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));

  for (const endpoint of adminEndpoints) {
    const [method, path] = endpoint;
    const authorized = await request(baseUrl, endpoint, { "x-admin-key": OPS_ADMIN_KEY });
    assert.equal(authorized.status, 200, `${method} ${path} should accept the shared OPS key`);

    const unauthorized = await request(baseUrl, endpoint);
    assert.equal(unauthorized.status, 401, `${method} ${path} should require the shared OPS key`);
    const unauthorizedBody = await unauthorized.json();
    assert.equal(unauthorizedBody.status, 401);
    assert.equal(unauthorizedBody.code, "ADMIN_LOGIN_REQUIRED");
    assert.equal(unauthorizedBody.error, "Admin login required.");

    const invalidKey = await request(baseUrl, endpoint, { "x-admin-key": "incorrect-key" });
    assert.equal(invalidKey.status, 401, `${method} ${path} should reject an incorrect admin key`);
  }

  assert.ok(databaseCalls.some(({ sql, values }) => sql.includes("INSERT INTO setters") && /^S\d{3,4}-[A-Z]{2,4}$/.test(values[1])), "approval should create a setter with a valid code");
  assert.ok(databaseCalls.some(({ sql, values }) => sql.includes("INSERT INTO setter_audit_log") && values[1] === "approve"), "approval should create an approve audit entry");
  for (const action of ["invite_regenerated", "discord_member_verified", "private_channel_created", "manual_mark_joined", "copy_approval_message"]) {
    assert.ok(databaseCalls.some(({ sql, values }) => sql.includes("INSERT INTO setter_audit_log") && values[1] === action), `${action} should be audit logged`);
  }
});

test("staff sessions retain read-only limits for Setter approvals and settings", async (t) => {
  const { server, baseUrl } = await createTestServer();
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));

  const headers = { authorization: "Bearer staff-session", "content-type": "application/json" };
  const approve = await fetch(`${baseUrl}/admin/applications/1/approve`, { method: "POST", headers, body: "{}" });
  assert.equal(approve.status, 403);

  const settings = await fetch(`${baseUrl}/admin/settings`, { headers: { authorization: "Bearer staff-session" } });
  assert.equal(settings.status, 403);

  const editSettings = await fetch(`${baseUrl}/admin/settings`, { method: "PUT", headers, body: JSON.stringify({ settings: {} }) });
  assert.equal(editSettings.status, 403);
});

test("a setter can only read their own application and setter record", async (t) => {
  const { server, baseUrl } = await createTestServer();
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));

  const own = await fetch(`${baseUrl}/me`, { headers: { authorization: "Bearer owner-session" } }).then((response) => response.json());
  assert.equal(own.application.email, application.email);
  assert.equal(own.setter.setter_code, "S001-TA");

  const other = await fetch(`${baseUrl}/me`, { headers: { authorization: "Bearer other-session" } }).then((response) => response.json());
  assert.equal(other.application, null);
  assert.equal(other.setter, null);
});

test("Setter list failures return their status/code and log a sanitized route reason", async (t) => {
  const { server, baseUrl } = await createTestServer({ getDatabase: () => async () => { throw new Error("database unavailable; x-admin-key=secret-value"); } });
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const originalError = console.error;
  const logged = [];
  console.error = (...args) => logged.push(args);
  try {
    const response = await request(baseUrl, ["GET", "/admin/applications"], { "x-admin-key": OPS_ADMIN_KEY });
    const body = await response.json();
    assert.equal(response.status, 500);
    assert.equal(body.status, 500);
    assert.equal(body.code, "SETTER_REQUEST_FAILED");
    assert.equal(body.error, "Setter request failed.");
  } finally {
    console.error = originalError;
  }
  const diagnostic = JSON.stringify(logged);
  assert.match(diagnostic, /\/api\/setters\/admin\/applications/);
  assert.match(diagnostic, /database unavailable/);
  assert.doesNotMatch(diagnostic, /secret-value/);
});
