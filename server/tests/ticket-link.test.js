import test from "node:test";
import assert from "node:assert/strict";
import {
  buildLoginPath,
  buildServiceIntakePath,
  captureTicketLink,
  getTicketChannelId,
} from "../../src/ticket-link.js";
import { buildTicketServicePayload, getExistingTicketChannelId } from "../ticket-link.js";

const channelId = "12345678901234567";
const capturedAt = Date.now() - 1000;

test("ticket param survives login and OAuth return paths through project initialization into ticket service payload", () => {
  const values = new Map();
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
  const document = { cookie: "" };
  const logger = { info() {} };

  // Landing on /services?ticket=<id> captures the ID and a timestamp immediately.
  const captured = captureTicketLink(`?ticket=${channelId}`, { now: capturedAt, storage, document, logger });
  assert.deepEqual(captured, { id: channelId, capturedAt });
  assert.match(document.cookie, /tr_ticket_link_v1=/);

  // Service selection navigates to Intake with the ticket, then the auth gate
  // stores that exact Intake route in `next` for either credentials or OAuth.
  const servicePath = buildServiceIntakePath("Launch Validation Starter", getTicketChannelId("", { now: capturedAt + 1000, storage, document }));
  const loginUrl = new URL(buildLoginPath(servicePath), "https://portal.trlabs.tech");
  const nextPath = loginUrl.searchParams.get("next");
  assert.ok(nextPath);
  const oauthStart = new URL("https://api.trlabs.tech/api/auth/google");
  oauthStart.searchParams.set("return_to", nextPath);
  const providerStateReturnPath = oauthStart.searchParams.get("return_to");
  const callbackUrl = new URL("https://portal.trlabs.tech/auth/callback");
  callbackUrl.searchParams.set("return_to", providerStateReturnPath);
  const restoredPath = new URL(callbackUrl.searchParams.get("return_to"), "https://portal.trlabs.tech");
  assert.equal(restoredPath.pathname, "/intake");
  assert.equal(restoredPath.searchParams.get("ticket"), channelId);

  // Intake initializes the project with that validated ID; the ticket route
  // must source the service request from the persisted project, not the URL.
  const projectCreatePayload = { service: "Launch Validation Starter", existingTicketChannelId: getTicketChannelId(restoredPath.search) };
  const project = { id: "TR-2026-1331", service: projectCreatePayload.service, discord_ticket_channel_id: projectCreatePayload.existingTicketChannelId };
  assert.equal(getExistingTicketChannelId(project), channelId);
  const servicePayload = buildTicketServicePayload(project, { email: "client@example.com", name: "Client" }, {}, {
    linkExistingTicketOnly: true,
  });
  assert.equal(servicePayload.existingTicketChannelId, channelId);
  assert.equal(servicePayload.postProjectSummary, true);
  assert.equal(servicePayload.linkExistingTicketOnly, true);
});

test("link-only requests cannot be enabled without a validated existing channel", () => {
  const payload = buildTicketServicePayload(
    { id: "TR-2026-1331", service: "Launch Validation Starter" },
    { email: "client@example.com", name: "Client" },
    {},
    { linkExistingTicketOnly: true },
  );
  assert.equal(payload.existingTicketChannelId, null);
  assert.equal(payload.postProjectSummary, false);
  assert.equal(payload.linkExistingTicketOnly, false);
});
