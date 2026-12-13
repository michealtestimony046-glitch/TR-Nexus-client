import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { DEFAULT_SETTINGS, duplicateFlags, generateSetterCode, isValidSetterCode, isValidDiscordId, setterDiscordMismatch, transitionSetterStage, maskWallet, publicSetterSettings, cleanSetterAnswers, hasRequiredSetterApplicationAnswers, SETTER_PROGRAM_ENABLED } from "../setter-program.js";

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

test("Discord IDs require 17–20 digits and username mismatches are case-insensitive", () => {
  assert.equal(isValidDiscordId("12345678901234567"), true);
  assert.equal(isValidDiscordId("1234567890123456"), false);
  assert.equal(isValidDiscordId("123456789012345678901"), false);
  assert.equal(isValidDiscordId("1234567890123456x"), false);
  assert.equal(setterDiscordMismatch("@Ada_1", "ada_1"), false);
  assert.equal(setterDiscordMismatch("Ada#0001", "other"), true);
  assert.equal(setterDiscordMismatch("", "other"), false);
});

test("Setter onboarding stage transitions are idempotent and do not regress completed work", () => {
  assert.equal(transitionSetterStage("Approved", "invite_created"), "Invited");
  assert.equal(transitionSetterStage("Invited", "member_verified"), "Joined");
  assert.equal(transitionSetterStage("Joined", "discord_connected"), "Connected");
  assert.equal(transitionSetterStage("Connected", "private_channel_created"), "Onboarded");
  assert.equal(transitionSetterStage("Onboarded", "private_channel_created"), "Onboarded");
  assert.equal(transitionSetterStage("Onboarded", "member_verified"), "Onboarded");
  assert.equal(transitionSetterStage("Onboarded", "member_left"), "Invited");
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
  const configuredResult = publicSetterSettings({ application_questions: configuredQuestions }).application_questions;
  assert.deepEqual(configuredResult[0], configuredQuestions[0]);
  assert.equal(configuredResult.some((question) => question.id === "platforms"), true);
  assert.equal(configuredResult.some((question) => question.id === "other_platforms"), true);
});

test("legacy platform config is upgraded and application answers require a platform selection", () => {
  const oldQuestions = [{ id: "platforms_account_age", label: "Platforms and account age", type: "textarea", required: true }];
  const upgradedQuestions = publicSetterSettings({ application_questions: oldQuestions }).application_questions;
  const platformQuestion = upgradedQuestions.find((question) => question.id === "platforms");
  assert.deepEqual(platformQuestion.options, ["X (Twitter)", "Facebook", "Telegram", "Instagram", "Discord", "Other"]);
  assert.equal(upgradedQuestions.some((question) => question.id === "other_platforms"), true);

  const answers = cleanSetterAnswers({ full_name: " Ada ", discord_username: "ada#1", time_zone: "UTC", agree_rules: true, platforms: [" Discord ", "Other", ""], other_platforms: " Mastodon " });
  assert.deepEqual(answers.platforms, ["Discord", "Other"]);
  assert.equal(answers.other_platforms, "Mastodon");
  assert.equal(hasRequiredSetterApplicationAnswers(answers), true);
  assert.equal(hasRequiredSetterApplicationAnswers({ ...answers, platforms: [] }), false);
  assert.equal(hasRequiredSetterApplicationAnswers({ ...answers, platforms: ["Unknown platform"] }), false);
  assert.equal(hasRequiredSetterApplicationAnswers({ ...answers, other_platforms: " " }), false);

  const customQuestion = { id: "platforms", label: "Platforms", type: "multiselect", required: true, options: ["Mastodon", "Other"] };
  const customSettings = publicSetterSettings({ application_questions: [customQuestion] });
  assert.deepEqual(customSettings.application_questions.find((question) => question.id === "platforms").options, ["Mastodon", "Other"]);
  assert.equal(hasRequiredSetterApplicationAnswers({ ...answers, platforms: ["Mastodon"] }, ["Mastodon", "Other"]), true);
});

test("setter program is enabled unless explicitly disabled", () => {
  assert.equal(SETTER_PROGRAM_ENABLED, true);
});

test("SETTER_PROGRAM_ENABLED=false is a working opt-out", () => {
  const moduleUrl = new URL("../setter-program.js", import.meta.url).href;
  const script = `import { SETTER_PROGRAM_ENABLED } from ${JSON.stringify(moduleUrl)}; console.log(String(SETTER_PROGRAM_ENABLED));`;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", script], {
    env: { ...process.env, SETTER_PROGRAM_ENABLED: "false" },
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), "false");
});
