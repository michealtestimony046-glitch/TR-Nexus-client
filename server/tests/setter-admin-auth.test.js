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

function createTestDatabase() {
  async function database(strings) {
    const sql = strings.join(" ");
    if (sql.includes("FROM setter_applications WHERE id =")) return [application];
    if (sql.includes("SELECT COALESCE(MAX(CAST(SUBSTRING(setter_code")) return [{ next_number: 1 }];
    if (sql.includes("SELECT id FROM setters WHERE setter_code")) return [];
    if (sql.includes("INSERT INTO setters")) return [{ id: 5, setter_code: "S001-TA", full_name: "Test Applicant", discord_username: "test#0001" }];
    if (sql.includes("RETURNING id") && sql.includes("UPDATE setter_applications")) return [{ id: 1 }];
    if (sql.includes("INSERT INTO setter_applications")) return [{ id: 2 }];
    if (sql.includes("DELETE FROM setter_applications")) return { count: 1 };
    if (sql.includes("COALESCE(role, 'client')")) return [{ email: "staff@example.test", role: "staff" }];
    return [];
  }
  database.query = async () => [];
  return database;
}

async function createTestServer() {
  const app = express();
  app.use(express.json());
  app.use("/api/setters", createSetterRouter({
    adminPassword: OPS_ADMIN_KEY,
    getDatabase: () => createTestDatabase(),
    validateSession: async (token) => token === "staff-session" ? { email: "staff@example.test" } : null,
    checkRateLimit: () => true,
  }));
  const server = await new Promise((resolve) => {
    const listeningServer = app.listen(0, "127.0.0.1", () => resolve(listeningServer));
  });
  const address = server.address();
  return { server, baseUrl: `http://127.0.0.1:${address.port}/api/setters` };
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
  const { server, baseUrl } = await createTestServer();
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));

  for (const endpoint of adminEndpoints) {
    const [method, path] = endpoint;
    const authorized = await request(baseUrl, endpoint, { "x-admin-key": OPS_ADMIN_KEY });
    assert.equal(authorized.status, 200, `${method} ${path} should accept the shared OPS key`);

    const unauthorized = await request(baseUrl, endpoint);
    assert.equal(unauthorized.status, 401, `${method} ${path} should require the shared OPS key`);

    const invalidKey = await request(baseUrl, endpoint, { "x-admin-key": "incorrect-key" });
    assert.equal(invalidKey.status, 401, `${method} ${path} should reject an incorrect admin key`);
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
