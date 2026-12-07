import assert from "node:assert/strict";
import test from "node:test";
import { createTicket } from "../discordTicket.js";

const originalFetch = globalThis.fetch;
const originalUrl = process.env.TICKET_SERVICE_URL;
const originalSecret = process.env.INTERNAL_API_SECRET;

function restoreEnvironment() {
  globalThis.fetch = originalFetch;
  if (originalUrl === undefined) delete process.env.TICKET_SERVICE_URL;
  else process.env.TICKET_SERVICE_URL = originalUrl;
  if (originalSecret === undefined) delete process.env.INTERNAL_API_SECRET;
  else process.env.INTERNAL_API_SECRET = originalSecret;
}

test("ticket create sends the saved Discord ID and returns service status", async () => {
  process.env.TICKET_SERVICE_URL = "https://tickets.example.com/";
  process.env.INTERNAL_API_SECRET = "test-secret";
  let request;
  globalThis.fetch = async (url, options) => {
    request = { url, options };
    return new Response(JSON.stringify({ ok: true, status: "created", channelId: "channel-123", url: "https://discord.com/channels/guild/channel-123" }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };

  try {
    const result = await createTicket({ projectId: "TR-TEST-1", discordUserId: "discord-123", clientEmail: "client@example.com", service: "Launch Validation Starter", existingTicketChannelId: "12345678901234567", postProjectSummary: true });
    assert.equal(result.status, "created");
    assert.equal(request.url, "https://tickets.example.com/api/ticket/create");
    assert.equal(request.options.headers["x-internal-secret"], "test-secret");
    assert.equal(JSON.parse(request.options.body).discordUserId, "discord-123");
    assert.equal(JSON.parse(request.options.body).existingTicketChannelId, "12345678901234567");
    assert.equal(JSON.parse(request.options.body).postProjectSummary, true);
  } finally {
    restoreEnvironment();
  }
});

test("ticket create preserves needs_join status for the UI", async () => {
  process.env.TICKET_SERVICE_URL = "https://tickets.example.com";
  process.env.INTERNAL_API_SECRET = "test-secret";
  globalThis.fetch = async () => new Response(JSON.stringify({ ok: true, status: "needs_join" }), { status: 200 });
  try {
    const result = await createTicket({ projectId: "TR-TEST-2" });
    assert.equal(result.ok, true);
    assert.equal(result.status, "needs_join");
  } finally {
    restoreEnvironment();
  }
});

test("ticket create preserves a safe reason from the ticket service", async () => {
  process.env.TICKET_SERVICE_URL = "https://tickets.example.com";
  process.env.INTERNAL_API_SECRET = "test-secret";
  globalThis.fetch = async () => new Response(JSON.stringify({
    ok: false,
    status: "error",
    code: "DISCORD_REST_ERROR",
    error: "Discord rejected the ticket request.",
    reason: "invalid_channel_name",
  }), { status: 502 });
  try {
    const result = await createTicket({ projectId: "TR-TEST-5" });
    assert.equal(result.ok, false);
    assert.equal(result.reason, "invalid_channel_name");
  } finally {
    restoreEnvironment();
  }
});

test("ticket create reports each missing configuration by name", async () => {
  delete process.env.TICKET_SERVICE_URL;
  process.env.INTERNAL_API_SECRET = "test-secret";
  let result = await createTicket({ projectId: "TR-TEST-3" });
  assert.equal(result.code, "TICKET_SERVICE_URL_MISSING");

  process.env.TICKET_SERVICE_URL = "https://tickets.example.com";
  delete process.env.INTERNAL_API_SECRET;
  result = await createTicket({ projectId: "TR-TEST-4" });
  assert.equal(result.code, "INTERNAL_API_SECRET_MISSING");
  restoreEnvironment();
});
