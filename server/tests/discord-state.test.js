import assert from "node:assert/strict";
import test from "node:test";

process.env.DISCORD_STATE_SECRET = "discord-state-test-secret";
process.env.RESEND_API_KEY = "re_test_key";

const { signDiscordState, verifyDiscordState } = await import("../routes/auth.js");

test("Discord handoff survives the exact URLSearchParams round trip", () => {
  const payload = {
    type: "discord_start",
    user_id: "client@example.com",
    return_path: "/portal?discord_action=chat&project_id=PRJ-123",
    project_id: "PRJ-123",
    nonce: "nonce-123",
    exp: Math.floor(Date.now() / 1000) + 60,
  };
  const handoff = signDiscordState(payload);
  const url = new URL("https://portal.trlabs.tech/api/auth/discord/start");
  url.searchParams.set("handoff", handoff);
  url.searchParams.set("return_to", payload.return_path);

  const parsedHandoff = new URLSearchParams(url.search).get("handoff");
  assert.equal(parsedHandoff, handoff);
  assert.deepEqual(verifyDiscordState(parsedHandoff), payload);
});

test("Discord handoff reports a distinct bad-signature reason", () => {
  const handoff = signDiscordState({
    type: "discord_start",
    user_id: "client@example.com",
    return_path: "/portal",
    project_id: null,
    nonce: "nonce-456",
    exp: Math.floor(Date.now() / 1000) + 60,
  });
  const tampered = `${handoff.slice(0, -1)}${handoff.endsWith("a") ? "b" : "a"}`;
  assert.throws(() => verifyDiscordState(tampered), { message: "bad_signature" });
});

test("Discord handoff reports a distinct expired reason", () => {
  const handoff = signDiscordState({
    type: "discord_start",
    user_id: "client@example.com",
    return_path: "/portal",
    project_id: null,
    nonce: "nonce-789",
    exp: Math.floor(Date.now() / 1000) - 1,
  });
  assert.throws(() => verifyDiscordState(handoff), { message: "expired" });
});
