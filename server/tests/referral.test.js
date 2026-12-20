import test from "node:test";
import assert from "node:assert/strict";
import {
  REFERRAL_COOKIE_NAME,
  REFERRAL_MAX_AGE_MS,
  REFERRAL_STORAGE_KEY,
  captureReferralLink,
  getStoredReferral,
  getStoredReferralCode,
  withoutReferralQuery,
} from "../../src/referral.js";
import { buildLoginPath, buildServiceIntakePath } from "../../src/ticket-link.js";
import { createAccountReferralWriter, createProjectWriter } from "../store.js";
import { buildProjectInitializationWebhook } from "../project-init-webhook.js";
import { redactReferralFields, resolveReferralCode } from "../referral.js";
import { safeInternalReturnPath } from "../safe-return-path.js";

function makeBrowserStore() {
  const values = new Map();
  return {
    values,
    storage: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
      removeItem: (key) => values.delete(key),
    },
    document: { cookie: "" },
  };
}

test("valid referral is captured uppercase in local storage and a timestamped 30-day cookie", () => {
  const { storage, document } = makeBrowserStore();
  const now = 1_800_000_000_000;
  const result = captureReferralLink("?ref=s004-jq", { now, storage, document, logger: { info() {} } });

  assert.deepEqual(result, { record: { code: "S004-JQ", capturedAt: now }, captured: true, keptExisting: false });
  assert.deepEqual(JSON.parse(storage.getItem(REFERRAL_STORAGE_KEY)), { code: "S004-JQ", capturedAt: now });
  assert.match(document.cookie, new RegExp(`${REFERRAL_COOKIE_NAME}=`));
  assert.match(document.cookie, /Max-Age=2592000/);
  assert.match(document.cookie, /Expires=/);
  assert.equal(getStoredReferralCode({ now, storage, document }), "S004-JQ");
});

test("invalid referral values are ignored and not persisted", () => {
  const { storage, document } = makeBrowserStore();
  const result = captureReferralLink("?ref=SETTER-12", { now: 1_800_000_000_000, storage, document, logger: { info() {} } });

  assert.deepEqual(result, { record: null, captured: false, keptExisting: false });
  assert.equal(storage.getItem(REFERRAL_STORAGE_KEY), null);
  assert.match(document.cookie, new RegExp(`${REFERRAL_COOKIE_NAME}=; Path=/; Max-Age=0`));
});

test("a second valid referral never overwrites the first unexpired referral", () => {
  const { storage, document } = makeBrowserStore();
  const now = 1_800_000_000_000;
  captureReferralLink("?ref=S004-JQ", { now, storage, document, logger: { info() {} } });
  const second = captureReferralLink("?ref=s1234-abcd", { now: now + 1000, storage, document, logger: { info() {} } });

  assert.deepEqual(second, { record: { code: "S004-JQ", capturedAt: now }, captured: false, keptExisting: true });
  assert.deepEqual(getStoredReferral({ now: now + 1000, storage, document }), { code: "S004-JQ", capturedAt: now });
});

test("referral survives credential and OAuth redirects in storage without leaking into return URLs", () => {
  const { storage, document } = makeBrowserStore();
  const now = 1_800_000_000_000;
  captureReferralLink("?ref=s004-jq", { now, storage, document, logger: { info() {} } });
  const code = getStoredReferralCode({ now, storage, document });
  const ticketId = "12345678901234567";
  const intake = buildServiceIntakePath("Launch Validation Starter", ticketId);
  const legacyPath = withoutReferralQuery(`${intake}&ref=${code}`);
  assert.equal(new URL(legacyPath, "https://portal.trlabs.tech").searchParams.get("ref"), null);
  const loginUrl = new URL(buildLoginPath(intake), "https://portal.trlabs.tech");
  const restoredLoginTarget = new URL(loginUrl.searchParams.get("next"), "https://portal.trlabs.tech");
  assert.equal(restoredLoginTarget.searchParams.get("ticket"), ticketId);
  assert.equal(restoredLoginTarget.searchParams.get("ref"), null);
  assert.doesNotMatch(loginUrl.href, /S004-JQ/);

  const oauthStart = new URL("https://api.trlabs.tech/api/auth/google");
  oauthStart.searchParams.set("return_to", loginUrl.searchParams.get("next"));
  const callbackUrl = new URL("https://portal.trlabs.tech/auth/callback");
  callbackUrl.searchParams.set("return_to", oauthStart.searchParams.get("return_to"));
  const oauthRestored = new URL(callbackUrl.searchParams.get("return_to"), "https://portal.trlabs.tech");
  assert.equal(oauthRestored.searchParams.get("ticket"), ticketId);
  assert.equal(oauthRestored.searchParams.get("ref"), null);
  assert.doesNotMatch(callbackUrl.href, /S004-JQ/);

  const discordReturn = new URL(`/portal?discord_action=chat&ticket=${ticketId}`, "https://portal.trlabs.tech");
  assert.equal(discordReturn.searchParams.get("ticket"), ticketId);
  assert.equal(discordReturn.searchParams.get("ref"), null);
  assert.equal(getStoredReferralCode({ now, storage, document }), "S004-JQ");
});

test("backend OAuth return paths preserve ticket IDs while removing setter referral codes", () => {
  const ticketId = "12345678901234567";
  for (const returnPath of [safeInternalReturnPath(`/intake?ticket=${ticketId}&ref=S004-JQ`, "https://portal.trlabs.tech"), safeInternalReturnPath(`/portal?ticket=${ticketId}&ref=S004-JQ`, "https://portal.trlabs.tech")]) {
    const url = new URL(returnPath, "https://portal.trlabs.tech");
    assert.equal(url.searchParams.get("ticket"), ticketId);
    assert.equal(url.searchParams.get("ref"), null);
    assert.doesNotMatch(returnPath, /S004-JQ/);
  }
});

test("project initialization chooses the account's first referral and persists it in referral_code", async () => {
  assert.equal(resolveReferralCode(null, "s004-jq"), "S004-JQ");
  assert.equal(resolveReferralCode("S123-AB", "S004-JQ"), "S123-AB");

  const statements = [];
  const getSql = () => async (strings, ...parameters) => {
    statements.push({ text: strings.join("?"), parameters });
    return [{ id: "TR-2026-1331", referral_code: parameters[6] }];
  };
  const createProject = createProjectWriter(getSql);
  const project = await createProject({
    id: "TR-2026-1331",
    email: "client@example.com",
    service: "Launch Validation Starter",
    status: "active",
    submittedAt: "2026-12-07T00:00:00.000Z",
    messages: [],
    referralCode: "s004-jq",
  });

  assert.match(statements[0].text, /referral_code/);
  assert.equal(statements[0].parameters[6], "S004-JQ");
  assert.equal(statements[0].parameters[7], "android");
  assert.equal(statements[0].parameters[8], "starter");
  assert.equal(statements[0].parameters[9], 12);
  assert.equal(statements[0].parameters.at(-1), "onboarding");
  assert.equal(project.referral_code, "S004-JQ");
});

test("account referral writes are conditional and keep the existing first code", async () => {
  const statements = [];
  const getSql = () => async (strings, ...parameters) => {
    const text = strings.join("?");
    statements.push({ text, parameters });
    if (text.includes("UPDATE accounts")) return [];
    return [{ referral_code: "S123-AB" }];
  };
  const saveOnce = createAccountReferralWriter(getSql);
  const result = await saveOnce("client@example.com", "S004-JQ");

  assert.deepEqual(result, { referralCode: "S123-AB", keptExisting: true });
  assert.match(statements[0].text, /referral_code IS NULL OR referral_code = ''/);
  assert.equal(statements[0].parameters[0], "S004-JQ");
});

test("the server-generated admin-leads post includes Referral: code or none", () => {
  const project = { id: "TR-2026-1331", service: "Launch Validation Starter", name: "Client" };
  const withCode = buildProjectInitializationWebhook(project, "s004-jq").embeds[0].fields;
  assert.deepEqual(withCode.find((field) => field.name === "Referral"), { name: "Referral", value: "S004-JQ", inline: true });
  const withoutCode = buildProjectInitializationWebhook(project, null).embeds[0].fields;
  assert.equal(withoutCode.find((field) => field.name === "Referral").value, "none");
});

test("referral fields are removed recursively from every client-facing project response shape", () => {
  const payload = {
    ok: true,
    projects: [{
      referral_code: "S004-JQ",
      messages: [{ type: "intake", data: { referralCode: "S004-JQ", setterReferralCode: "S004-JQ", setter_id: "S004-JQ", ref: "S004-JQ", promoterCode: "MK101" } }],
      payment: { details: { referral_code: "S004-JQ" } },
    }],
    project: { referralCode: "S004-JQ" },
  };
  const clientPayload = redactReferralFields(payload);
  assert.doesNotMatch(JSON.stringify(clientPayload), /S004-JQ|referral_code|referralCode|setterReferralCode|setter_id|"ref"/);
  assert.equal(clientPayload.projects[0].messages[0].data.promoterCode, "MK101");
});

test("expired referral records do not block a fresh valid referral", () => {
  const { storage, document } = makeBrowserStore();
  const now = 1_800_000_000_000;
  storage.setItem(REFERRAL_STORAGE_KEY, JSON.stringify({ code: "S004-JQ", capturedAt: now - REFERRAL_MAX_AGE_MS - 1 }));
  const result = captureReferralLink("?ref=S123-AB", { now, storage, document, logger: { info() {} } });
  assert.equal(result.record.code, "S123-AB");
  assert.equal(result.captured, true);
});
