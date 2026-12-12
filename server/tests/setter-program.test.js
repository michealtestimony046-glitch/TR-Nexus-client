import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_SETTINGS, duplicateFlags, generateSetterCode, isValidSetterCode, maskWallet, publicSetterSettings, SETTER_PROGRAM_ENABLED } from "../setter-program.js";

test("setter codes use the required format and initials", () => {
  assert.equal(generateSetterCode("Ada Lovelace", 7), "S007-AL");
  assert.equal(isValidSetterCode("S1234-ABCD"), true);
  assert.equal(isValidSetterCode("setter-1"), false);
});

test("duplicate detection flags matching email, Discord, and name", () => {
  const matches = duplicateFlags({ email: "A@example.com", answers: { discord_username: "Ada#1", full_name: "Ada Lovelace" } }, [
    { id: 2, email: "a@example.com", answers: { discord_username: "other", full_name: "Other" } },
    { id: 3, email: "other@example.com", answers: { discord_username: "ada#1", full_name: "Other" } },
  ]);
  assert.deepEqual(matches.map((match) => match.id), [2, 3]);
});

test("wallet masking returns a safe non-admin representation", () => {
  assert.equal(maskWallet("0x1234567890abcdef"), "0x12…cdef");
  assert.equal(maskWallet(null), null);
});

test("setter settings have the requested safe defaults", () => {
  assert.equal(DEFAULT_SETTINGS.pay_per_qualified_lead, 5);
  assert.equal(DEFAULT_SETTINGS.weekly_lead_cap, 10);
  assert.equal(DEFAULT_SETTINGS.payout_minimum, 15);
  assert.equal(DEFAULT_SETTINGS.training_required_before_logging, false);
  assert.equal(DEFAULT_SETTINGS.application_questions.length >= 7, true);
});

test("public setter config always includes application questions and timezone options", () => {
  const fallback = publicSetterSettings({ pay_per_qualified_lead: 8, weekly_lead_cap: 12, application_questions: [], time_zones: [] });
  assert.equal(fallback.pay_per_qualified_lead, 8);
  assert.equal(fallback.weekly_lead_cap, 12);
  assert.deepEqual(fallback.application_questions, DEFAULT_SETTINGS.application_questions);
  assert.deepEqual(fallback.time_zones, DEFAULT_SETTINGS.time_zones);

  const configuredQuestions = [{ id: "custom", label: "Custom question", type: "text", required: true }];
  assert.deepEqual(publicSetterSettings({ application_questions: configuredQuestions }).application_questions, configuredQuestions);
});

test("setter program is enabled unless explicitly disabled", () => {
  assert.equal(SETTER_PROGRAM_ENABLED, true);
});
