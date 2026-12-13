import crypto from "crypto";

export const SETTER_PROGRAM_ENABLED = process.env.SETTER_PROGRAM_ENABLED !== "false";

export const DEFAULT_SETTINGS = {
  pay_per_qualified_lead: 5,
  weekly_lead_cap: 10,
  payout_minimum: 15,
  checkin_pause_days: 3,
  time_zones: ["UTC", "America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles", "Europe/London", "Europe/Berlin", "Africa/Lagos", "Asia/Dubai", "Asia/Kolkata", "Asia/Singapore", "Australia/Sydney"],
  qualification_checklist: ["Real prospective user", "Relevant platform and account", "Post link is provided", "No duplicate lead"],
  application_questions: [
    { id: "full_name", label: "Full name", type: "text", required: true },
    { id: "discord_username", label: "Discord username", type: "text", required: true },
    { id: "platforms", label: "Which platforms will you use? Select all that apply", type: "multiselect", required: true, options: ["X (Twitter)", "Facebook", "Telegram", "Instagram", "Discord", "Other"] },
    { id: "other_platforms", label: "Please list the other platform(s)", type: "textarea", required: true, showWhen: { field: "platforms", includes: "Other" } },
    { id: "platforms_account_age", label: "How old are your accounts on these platforms?", type: "textarea", required: true },
    { id: "outreach_experience", label: "Tell us about your outreach experience", type: "textarea", required: true },
    { id: "time_zone", label: "Time zone", type: "select", required: true },
    { id: "why_join", label: "Why do you want to join?", type: "textarea", required: true },
    { id: "agree_rules", label: "I agree to the setter rules", type: "checkbox", required: true },
  ],
  stage_names: ["Applied", "Approved", "Invited", "Joined", "Connected", "Onboarded", "Active", "Paused", "Removed"],
  message_templates: {
    approval: "Welcome {{name}} — you are approved as setter {{code}}. Referral: {{referral_link}}. Log leads: {{log_link}}. Check-ins: {{checkin_link}}. Discord invite: {{invite_link}}.",
    decline: "Thanks for applying, {{name}}. We are unable to approve your application at this time.",
    next_steps: "Next steps for {{name}} ({{code}}): join Discord using {{invite_link}}. Your dashboard is coming soon.",
    welcome: "Welcome {{mention}}! Your setter code is {{code}}. Training: {{training_link}}. Guide channel: {{guide_channel}}. Check-in channel: {{checkin_channel}}. Log leads: {{log_link}}. Referral: {{referral_link}}.",
  },
  discord_ids: { guild: "", setter_role: "", setter_category: "", invite_channel: "", training_channel: "", guide_channel: "", checkin_channel: "" },
  training_link: "https://portal.trlabs.tech/setters",
  channel_name_pattern: "setter-{username}",
  invite_expiry_days: 7,
  invite_max_uses: 1,
  invite_expiry_hours: 72,
  invite_max_uses: 1,
  training_required_before_logging: false,
};

export function publicSetterSettings(settings = {}) {
  const configuredQuestions = Array.isArray(settings.application_questions) && settings.application_questions.length
    ? settings.application_questions
    : DEFAULT_SETTINGS.application_questions;
  const platformQuestion = DEFAULT_SETTINGS.application_questions.find((question) => question.id === "platforms");
  const otherPlatformsQuestion = DEFAULT_SETTINGS.application_questions.find((question) => question.id === "other_platforms");
  const applicationQuestions = [...configuredQuestions];
  const platformIndex = applicationQuestions.findIndex((question) => question.id === "platforms");
  if (platformIndex < 0) {
    const legacyIndex = applicationQuestions.findIndex((question) => question.id === "platforms_account_age");
    if (legacyIndex >= 0) applicationQuestions.splice(legacyIndex, 1, platformQuestion, otherPlatformsQuestion, applicationQuestions[legacyIndex]);
    else {
      const discordIndex = applicationQuestions.findIndex((question) => question.id === "discord_username");
      applicationQuestions.splice(discordIndex < 0 ? applicationQuestions.length : discordIndex + 1, 0, platformQuestion, otherPlatformsQuestion);
    }
  } else if (!applicationQuestions.some((question) => question.id === "other_platforms")) {
    applicationQuestions.splice(platformIndex + 1, 0, otherPlatformsQuestion);
  }
  const normalizedPlatformIndex = applicationQuestions.findIndex((question) => question.id === "platforms");
  if (normalizedPlatformIndex >= 0) {
    const existing = applicationQuestions[normalizedPlatformIndex];
    const legacyOptions = ["X (formerly Twitter)", "Discord", "Facebook", "Other"];
    const hasCustomOptions = Array.isArray(existing.options) && existing.options.length
      && JSON.stringify(existing.options) !== JSON.stringify(legacyOptions);
    applicationQuestions[normalizedPlatformIndex] = {
      ...platformQuestion,
      ...existing,
      type: "multiselect",
      options: hasCustomOptions ? existing.options : platformQuestion.options,
    };
  }
  return {
    pay_per_qualified_lead: settings.pay_per_qualified_lead ?? DEFAULT_SETTINGS.pay_per_qualified_lead,
    weekly_lead_cap: settings.weekly_lead_cap ?? DEFAULT_SETTINGS.weekly_lead_cap,
    time_zones: Array.isArray(settings.time_zones) && settings.time_zones.length ? settings.time_zones : DEFAULT_SETTINGS.time_zones,
    application_questions: applicationQuestions,
    training_link: settings.training_link || DEFAULT_SETTINGS.training_link,
  };
}

export function isValidDiscordId(value) {
  return typeof value === "string" && /^\d{17,20}$/.test(value);
}

function normalizeDiscordUsername(value) {
  return String(value || "").trim().replace(/^@+/, "").toLowerCase();
}

export function setterDiscordMismatch(applicationUsername, connectedUsername) {
  const application = normalizeDiscordUsername(applicationUsername);
  const connected = normalizeDiscordUsername(connectedUsername);
  return Boolean(application && connected && application !== connected);
}

const setterStageTransitions = {
  invite_created: { Approved: "Invited", Invited: "Invited" },
  member_verified: { Approved: "Joined", Invited: "Joined", Joined: "Joined", Connected: "Connected", Onboarded: "Onboarded" },
  discord_connected: { Joined: "Connected", Connected: "Connected", Onboarded: "Onboarded" },
  private_channel_created: { Connected: "Onboarded", Onboarded: "Onboarded" },
  manual_mark_joined: { Approved: "Joined", Invited: "Joined", Joined: "Joined" },
  member_left: { Joined: "Invited", Connected: "Invited", Onboarded: "Invited" },
};

export function transitionSetterStage(currentStatus, event) {
  const status = String(currentStatus || "").trim();
  const canonical = status ? status[0].toUpperCase() + status.slice(1).toLowerCase() : "Approved";
  return setterStageTransitions[event]?.[canonical] || status || canonical;
}

export function renderSetterTemplate(template, values = {}) {
  return String(template || "").replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (placeholder, key) =>
    Object.prototype.hasOwnProperty.call(values, key.toLowerCase()) ? String(values[key.toLowerCase()] ?? "") : placeholder,
  );
}

export function cleanSetterAnswers(input) {
  const answers = {};
  for (const [key, value] of Object.entries(input || {})) {
    if (typeof value === "string") answers[key] = value.trim().slice(0, 4000);
    else if (typeof value === "boolean") answers[key] = value;
    else if (Array.isArray(value) && value.every((item) => typeof item === "string")) answers[key] = value.map((item) => item.trim().slice(0, 120)).filter(Boolean).slice(0, 20);
  }
  return answers;
}

export function hasRequiredSetterApplicationAnswers(answers = {}, allowedPlatformOptions = DEFAULT_SETTINGS.application_questions.find((question) => question.id === "platforms").options) {
  const allowedPlatforms = new Set(allowedPlatformOptions);
  return Boolean(answers.full_name && answers.discord_username && answers.time_zone && answers.agree_rules === true
    && Array.isArray(answers.platforms) && answers.platforms.length
    && answers.platforms.every((platform) => allowedPlatforms.has(platform))
    && (!answers.platforms.includes("Other") || String(answers.other_platforms || "").trim()));
}

export function isValidSetterCode(code) {
  return /^S\d{3,4}-[A-Z]{2,4}$/.test(String(code || ""));
}

export function initials(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  return (parts.length ? `${parts[0][0] || ""}${parts.length > 1 ? parts[parts.length - 1][0] : ""}` : "XX").toUpperCase().replace(/[^A-Z]/g, "X").slice(0, 4).padEnd(2, "X");
}

export function generateSetterCode(name, nextNumber) {
  const number = Math.max(1, Number(nextNumber) || 1);
  return `S${String(number).padStart(3, "0")}-${initials(name)}`;
}

export function maskWallet(address) {
  const value = String(address || "");
  if (value.length < 10) return value ? "••••" : null;
  return `${value.slice(0, 4)}…${value.slice(-4)}`;
}

export function duplicateFlags(applicant, candidates = []) {
  const email = String(applicant?.email || "").trim().toLowerCase();
  const discord = String(applicant?.answers?.discord_username || applicant?.discord_username || "").trim().toLowerCase();
  const name = String(applicant?.answers?.full_name || applicant?.full_name || "").trim().toLowerCase();
  return candidates.filter((candidate) => {
    const cEmail = String(candidate.email || "").trim().toLowerCase();
    const cDiscord = String(candidate.answers?.discord_username || candidate.discord_username || "").trim().toLowerCase();
    const cName = String(candidate.answers?.full_name || candidate.full_name || "").trim().toLowerCase();
    return (email && cEmail === email) || (discord && cDiscord === discord) || (name && cName === name);
  }).map((candidate) => ({ id: candidate.id, email: String(candidate.email || "").toLowerCase() === email, discord: Boolean(discord && String(candidate.answers?.discord_username || candidate.discord_username || "").trim().toLowerCase() === discord), similar_name: Boolean(name && String(candidate.answers?.full_name || candidate.full_name || "").trim().toLowerCase() === name) }));
}

export function auditEntry({ actor, action, entity, entityId, details = {} }) {
  return { actor: actor || "unknown", action, entity, entity_id: entityId || null, details, created_at: new Date().toISOString() };
}

export function randomId() { return crypto.randomBytes(12).toString("hex"); }

export const SETTER_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS setter_settings (key TEXT PRIMARY KEY, value JSONB NOT NULL, updated_by TEXT, updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS setter_audit_log (id BIGSERIAL PRIMARY KEY, actor_email TEXT NOT NULL, action TEXT NOT NULL, entity TEXT NOT NULL, entity_id TEXT, details JSONB NOT NULL DEFAULT '{}'::jsonb, created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS setter_applications (id BIGSERIAL PRIMARY KEY, user_id TEXT NOT NULL, email TEXT NOT NULL, answers JSONB NOT NULL DEFAULT '{}'::jsonb, status TEXT NOT NULL DEFAULT 'applied', reviewed_by TEXT, reviewed_at TIMESTAMPTZ, decline_reason TEXT, admin_message TEXT, is_test BOOLEAN NOT NULL DEFAULT FALSE, applied_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS setters (id BIGSERIAL PRIMARY KEY, user_id TEXT NOT NULL, setter_code TEXT NOT NULL UNIQUE, full_name TEXT NOT NULL, discord_username TEXT NOT NULL, discord_id TEXT, x_handle TEXT, time_zone TEXT, status TEXT NOT NULL DEFAULT 'Approved', wallet_network TEXT, wallet_address TEXT, applied_at TIMESTAMPTZ, approved_at TIMESTAMPTZ, notes TEXT, is_test BOOLEAN NOT NULL DEFAULT FALSE, invite_url TEXT, invite_expires_at TIMESTAMPTZ, private_channel_id TEXT, private_channel_url TEXT, onboarding_error_code TEXT, discord_username_mismatch BOOLEAN NOT NULL DEFAULT FALSE, join_acknowledged_at TIMESTAMPTZ);
CREATE TABLE IF NOT EXISTS setter_onboarding_locks (setter_id BIGINT NOT NULL REFERENCES setters(id) ON DELETE CASCADE, action TEXT NOT NULL, lock_token TEXT NOT NULL, acquired_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (setter_id, action));
ALTER TABLE setters ADD COLUMN IF NOT EXISTS invite_url TEXT;
ALTER TABLE setters ADD COLUMN IF NOT EXISTS invite_expires_at TIMESTAMPTZ;
ALTER TABLE setters ADD COLUMN IF NOT EXISTS private_channel_id TEXT;
ALTER TABLE setters ADD COLUMN IF NOT EXISTS private_channel_url TEXT;
ALTER TABLE setters ADD COLUMN IF NOT EXISTS onboarding_error_code TEXT;
ALTER TABLE setters ADD COLUMN IF NOT EXISTS discord_username_mismatch BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE setters ADD COLUMN IF NOT EXISTS join_acknowledged_at TIMESTAMPTZ;
CREATE TABLE IF NOT EXISTS setter_leads (id BIGSERIAL PRIMARY KEY, setter_id BIGINT REFERENCES setters(id) ON DELETE SET NULL, lead_username TEXT, platform TEXT, post_link TEXT, status TEXT NOT NULL DEFAULT 'pending', checklist JSONB NOT NULL DEFAULT '{}'::jsonb, duplicate_of BIGINT, project_id TEXT, rejection_reason TEXT, staff_notes TEXT, logged_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP, is_test BOOLEAN NOT NULL DEFAULT FALSE);
CREATE TABLE IF NOT EXISTS setter_checkins (id BIGSERIAL PRIMARY KEY, setter_id BIGINT REFERENCES setters(id) ON DELETE CASCADE, date DATE NOT NULL, replies INTEGER NOT NULL DEFAULT 0, links_sent INTEGER NOT NULL DEFAULT 0, is_test BOOLEAN NOT NULL DEFAULT FALSE);
CREATE TABLE IF NOT EXISTS setter_earnings_ledger (id BIGSERIAL PRIMARY KEY, setter_id BIGINT REFERENCES setters(id) ON DELETE CASCADE, type TEXT NOT NULL CHECK (type IN ('earned','paid','adjustment')), amount NUMERIC(12,2) NOT NULL, lead_id BIGINT, tx_id TEXT, note TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP, is_test BOOLEAN NOT NULL DEFAULT FALSE);
CREATE TABLE IF NOT EXISTS setter_payouts (id BIGSERIAL PRIMARY KEY, setter_id BIGINT REFERENCES setters(id) ON DELETE CASCADE, amount NUMERIC(12,2) NOT NULL, tx_id TEXT, paid_at TIMESTAMPTZ, is_test BOOLEAN NOT NULL DEFAULT FALSE);
CREATE TABLE IF NOT EXISTS setter_training_lessons (id BIGSERIAL PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL, "order" INTEGER NOT NULL DEFAULT 0, required BOOLEAN NOT NULL DEFAULT FALSE);
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'client';
CREATE INDEX IF NOT EXISTS setter_applications_status_idx ON setter_applications(status);
CREATE INDEX IF NOT EXISTS setters_user_id_idx ON setters(user_id);
`;

export function createSetterSchemaEnsurer(getDatabase) {
  let promise;
  return async function ensureSetterSchema() {
    if (!promise) promise = (async () => {
      const db = getDatabase();
      for (const statement of SETTER_SCHEMA_SQL.split(";").map((part) => part.trim()).filter(Boolean)) await db.query(statement);
    })().catch((error) => { promise = null; throw error; });
    return promise;
  };
}
