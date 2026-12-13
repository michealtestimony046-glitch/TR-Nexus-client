import { Router } from "express";
import {
  SETTER_PROGRAM_ENABLED, DEFAULT_SETTINGS, createSetterSchemaEnsurer,
  isValidSetterCode, generateSetterCode, maskWallet, duplicateFlags, auditEntry, publicSetterSettings,
  cleanSetterAnswers, hasRequiredSetterApplicationAnswers, isValidDiscordId,
  transitionSetterStage, setterDiscordMismatch, renderSetterTemplate, randomId,
} from "../setter-program.js";
import { getDatabase as defaultGetDatabase, validateSession as defaultValidateSession, checkRateLimit as defaultCheckRateLimit } from "../store.js";

export function createSetterRouter(dependencies = {}) {
const getDatabase = dependencies.getDatabase || defaultGetDatabase;
const validateSession = dependencies.validateSession || defaultValidateSession;
const checkRateLimit = dependencies.checkRateLimit || defaultCheckRateLimit;
const router = Router();
const ADMIN_PASSWORD = dependencies.adminPassword ?? (process.env.ADMIN_PASSWORD || "Tragency001$");
const ensureSchema = createSetterSchemaEnsurer(getDatabase);
const ticketServiceUrl = String(dependencies.ticketServiceUrl ?? process.env.TICKET_SERVICE_URL ?? "").trim().replace(/\/+$/, "");
const internalSecret = String(dependencies.internalSecret ?? process.env.INTERNAL_API_SECRET ?? "").trim();
const fetcher = dependencies.fetch || globalThis.fetch;
const PORTAL_URL = String(process.env.FRONTEND_URL || "https://portal.trlabs.tech").trim().replace(/\/$/, "");

function fail(req, res, status, code, error) {
  const route = `/api/setters${req.path}`;
  const reason = String(error || "Request failed.").replace(/[\r\n]+/g, " ").replace(/\b(password|token|authorization|x-admin-key)\b\s*[:=]\s*[^\s,;]+/ig, "$1=[redacted]").slice(0, 240);
  console.warn("[setters:request_failed]", { route, status, code, reason });
  return res.status(status).json({ ok: false, error: reason, code, status });
}

function token(req) {
  const auth = req.headers.authorization || "";
  return auth.startsWith("Bearer ") ? auth.slice(7) : String(req.query.token || "");
}

function featureGate(_req, res, next) {
  if (!SETTER_PROGRAM_ENABLED) return fail(_req, res, 404, "SETTER_PROGRAM_DISABLED", "Setter Program is disabled.");
  next();
}

async function roleFor(req) {
  if (String(req.headers["x-admin-key"] || "") === ADMIN_PASSWORD) return { role: "admin", email: "admin" };
  const user = await validateSession(token(req));
  if (!user) return null;
  await ensureSchema();
  const db = getDatabase(); const rows = await db`SELECT email, COALESCE(role, 'client') AS role FROM accounts WHERE LOWER(email) = LOWER(${user.email}) LIMIT 1`;
  return rows[0] ? { email: rows[0].email, role: rows[0].role, discordUserId: user.discordUserId || null, discordUsername: user.discordUsername || null } : { email: user.email, role: "client", discordUserId: user.discordUserId || null, discordUsername: user.discordUsername || null };
}

function requireRole(...roles) {
  return async (req, res, next) => {
    try {
      const actor = await roleFor(req);
      if (!actor || !roles.includes(actor.role)) {
        const status = actor ? 403 : 401;
        const adminRoute = req.path.startsWith("/admin/");
        const message = actor ? "Your account cannot perform this action." : adminRoute ? "Admin login required." : "Login required.";
        const code = actor ? "ROLE_FORBIDDEN" : adminRoute ? "ADMIN_LOGIN_REQUIRED" : "LOGIN_REQUIRED";
        return fail(req, res, status, code, message);
      }
      req.setterActor = actor;
      next();
    } catch (error) { next(error); }
  };
}

async function settingRows() {
  const db = getDatabase(); const rows = await db`SELECT key, value FROM setter_settings ORDER BY key`;
  const settings = structuredClone(DEFAULT_SETTINGS);
  for (const row of rows) settings[row.key] = row.value;
  settings.discord_ids = { ...DEFAULT_SETTINGS.discord_ids, ...(settings.discord_ids || {}) };
  settings.message_templates = { ...DEFAULT_SETTINGS.message_templates, ...(settings.message_templates || {}) };
  return settings;
}

async function audit(actor, action, entity, entityId, details = {}) {
  await getDatabase()`INSERT INTO setter_audit_log (actor_email, action, entity, entity_id, details) VALUES (${actor}, ${action}, ${entity}, ${entityId || null}, ${JSON.stringify(details)}::jsonb)`;
}

async function ticketService(endpoint, payload) {
  if (!ticketServiceUrl || !internalSecret) throw Object.assign(new Error("Ticket service is not configured."), { code: "ticket_service_not_configured", status: 503 });
  let response;
  try {
    response = await fetcher(`${ticketServiceUrl}/api/setter/${endpoint}`, {
      method: "POST", headers: { "Content-Type": "application/json", "x-internal-secret": internalSecret }, body: JSON.stringify(payload),
    });
  } catch {
    throw Object.assign(new Error("Ticket service is unavailable."), { code: "ticket_service_unavailable", status: 503 });
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body.ok === false) {
    const code = String(body.code || `ticket_service_http_${response.status}`).replace(/[^a-z0-9_]/gi, "_").slice(0, 80);
    throw Object.assign(new Error(body.error || "Ticket service request failed."), { code, status: response.status || 502, responseBody: body });
  }
  return body;
}

async function withSetterOnboardingLock(setterId, action, work) {
  const lockToken = randomId();
  const claimed = await getDatabase()`INSERT INTO setter_onboarding_locks (setter_id, action, lock_token, acquired_at)
    VALUES (${setterId}, ${action}, ${lockToken}, CURRENT_TIMESTAMP)
    ON CONFLICT (setter_id, action) DO UPDATE
      SET lock_token = EXCLUDED.lock_token, acquired_at = CURRENT_TIMESTAMP
      WHERE setter_onboarding_locks.acquired_at < CURRENT_TIMESTAMP - INTERVAL '5 minutes'
    RETURNING lock_token`;
  if (!claimed.length) throw Object.assign(new Error("Another onboarding request is in progress. Retry shortly."), { code: "onboarding_request_in_progress", status: 409 });
  try { return await work(); }
  finally { await getDatabase()`DELETE FROM setter_onboarding_locks WHERE setter_id = ${setterId} AND action = ${action} AND lock_token = ${lockToken}`; }
}

async function getSetterById(id) {
  await ensureSchema();
  const rows = await getDatabase()`SELECT * FROM setters WHERE id = ${id} LIMIT 1`;
  return rows[0] || null;
}

async function getOwnSetter(email) {
  await ensureSchema();
  const rows = await getDatabase()`SELECT * FROM setters WHERE LOWER(user_id) = LOWER(${email}) ORDER BY id DESC LIMIT 1`;
  return rows[0] || null;
}

function onboardingMessage(setter, settings) {
  const ids = settings.discord_ids || {};
  const channelMention = (id) => isValidDiscordId(String(id || "")) ? `<#${id}>` : "Not configured";
  return renderSetterTemplate(settings.message_templates?.welcome || DEFAULT_SETTINGS.message_templates.welcome, {
    mention: setter.discord_id ? `<@${setter.discord_id}>` : "",
    name: setter.full_name,
    code: setter.setter_code,
    referral_link: `${PORTAL_URL}/services?ref=${encodeURIComponent(setter.setter_code)}`,
    log_link: `${PORTAL_URL}/setters`,
    checkin_link: channelMention(ids.checkin_channel),
    training_link: settings.training_link || DEFAULT_SETTINGS.training_link,
    guide_channel: channelMention(ids.guide_channel),
    checkin_channel: channelMention(ids.checkin_channel),
    invite_link: setter.invite_url || `${PORTAL_URL}/setters`,
  });
}

async function recordOnboardingError(setter, actor, action, error) {
  const code = String(error?.code || "discord_error").replace(/[^a-z0-9_]/gi, "_").slice(0, 80);
  await getDatabase()`UPDATE setters SET onboarding_error_code = ${code} WHERE id = ${setter.id}`;
  await audit(actor, "onboarding_error", "setter", setter.id, { action, code });
  return code;
}

async function failOnboarding(req, res, setter, action, error) {
  const code = await recordOnboardingError(setter, req.setterActor.email, action, error);
  return fail(req, res, Number(error?.status) || 502, code, error?.message || "Discord onboarding failed.");
}

function requireDiscordIds(settings, keys) {
  for (const key of keys) {
    if (!isValidDiscordId(String(settings.discord_ids?.[key] || ""))) {
      throw Object.assign(new Error(`Configure a valid Discord ${key.replaceAll("_", " ")} ID in Setter Settings.`), { code: "invalid_id", status: 400 });
    }
  }
}

async function inviteForSetter(setter, actor, force = false) {
  const originalInviteUrl = setter.invite_url;
  return withSetterOnboardingLock(setter.id, "invite", async () => {
  setter = await getSetterById(setter.id) || setter;
  const settings = await settingRows();
  requireDiscordIds(settings, ["invite_channel"]);
  const expiryDays = Number(settings.invite_expiry_days ?? 7);
  const maxUses = Number(settings.invite_max_uses ?? 1);
  if (!Number.isInteger(expiryDays) || expiryDays < 1 || expiryDays > 7 || !Number.isInteger(maxUses) || maxUses < 1 || maxUses > 100) {
    throw Object.assign(new Error("Invite expiry must be 1–7 days and max uses must be 1–100."), { code: "invalid_invite_settings", status: 400 });
  }
  const expiresAt = setter.invite_expires_at ? new Date(setter.invite_expires_at).getTime() : 0;
  if (setter.invite_url && expiresAt > Date.now() && (!force || setter.invite_url !== originalInviteUrl)) {
    await audit(actor, "invite_reused", "setter", setter.id, { expires_at: setter.invite_expires_at });
    return { inviteUrl: setter.invite_url, reused: true, setter };
  }
  const result = await ticketService("invite", {
    inviteChannelId: settings.discord_ids.invite_channel,
    maxAge: expiryDays * 24 * 60 * 60,
    maxUses,
  });
  const inviteUrl = String(result.inviteUrl || result.url || "");
  if (!/^https:\/\/(discord\.gg|discord\.com\/invite)\//i.test(inviteUrl)) {
    throw Object.assign(new Error("Ticket service returned an invalid invite URL."), { code: "discord_error", status: 502 });
  }
  const nextStatus = transitionSetterStage(setter.status, "invite_created");
  const expires = new Date(Date.now() + expiryDays * 24 * 60 * 60 * 1000).toISOString();
  await getDatabase()`UPDATE setters SET invite_url = ${inviteUrl}, invite_expires_at = ${expires}, status = ${nextStatus}, onboarding_error_code = NULL WHERE id = ${setter.id}`;
  await audit(actor, force ? "invite_regenerated" : "invite_created", "setter", setter.id, { expires_at: expires, max_uses: maxUses });
  return { inviteUrl, reused: false, setter: await getSetterById(setter.id) };
  });
}

async function verifySetter(setter, actor) {
  const settings = await settingRows();
  if (!isValidDiscordId(String(setter.discord_id || ""))) throw Object.assign(new Error("Connect a valid Discord account before verifying membership."), { code: "invalid_id", status: 400 });
  requireDiscordIds(settings, ["setter_role"]);
  const result = await ticketService("verify", { discordUserId: String(setter.discord_id), setterRoleId: settings.discord_ids.setter_role });
  if (result.status === "not_member") {
    const nextStatus = setter.invite_url ? transitionSetterStage(setter.status, "member_left") : (setter.status === "Approved" ? "Approved" : "Invited");
    await getDatabase()`UPDATE setters SET status = ${nextStatus}, join_acknowledged_at = NULL WHERE id = ${setter.id}`;
    await audit(actor, "discord_member_not_found", "setter", setter.id);
    return { status: "not_member", setter: await getSetterById(setter.id) };
  }
  if (result.status !== "member") throw Object.assign(new Error("Ticket service returned an unknown membership status."), { code: "discord_error", status: 502 });
  const joinedStatus = transitionSetterStage(setter.status, "member_verified");
  await getDatabase()`UPDATE setters SET status = ${joinedStatus}, onboarding_error_code = NULL WHERE id = ${setter.id}`;
  await audit(actor, "discord_member_verified", "setter", setter.id, { role_added: Boolean(result.roleAdded) });
  const connectedStatus = transitionSetterStage(joinedStatus, "discord_connected");
  await getDatabase()`UPDATE setters SET status = ${connectedStatus} WHERE id = ${setter.id}`;
  await audit(actor, "discord_identity_connected", "setter", setter.id, { discord_username: setter.discord_username });
  return { status: "member", roleAdded: Boolean(result.roleAdded), setter: await getSetterById(setter.id) };
}

async function createPrivateChannel(setter, actor) {
  return withSetterOnboardingLock(setter.id, "channel", async () => {
  setter = await getSetterById(setter.id) || setter;
  const settings = await settingRows();
  if (!isValidDiscordId(String(setter.discord_id || ""))) throw Object.assign(new Error("Connect Discord before creating your private channel."), { code: "invalid_id", status: 400 });
  requireDiscordIds(settings, ["setter_role", "setter_category"]);
  const message = onboardingMessage(setter, settings);
  const payload = {
    discordUserId: String(setter.discord_id), setterCode: setter.setter_code,
    discordUsername: setter.discord_username, displayName: setter.full_name, categoryId: settings.discord_ids.setter_category,
    setterRoleId: settings.discord_ids.setter_role, channelNamePattern: settings.channel_name_pattern || "setter-{username}",
    message,
  };
  if (setter.private_channel_id) payload.existingChannelId = String(setter.private_channel_id);
  let result;
  try { result = await ticketService("channel", payload); }
  catch (error) {
    const partialChannelId = error?.responseBody?.channelId;
    if (isValidDiscordId(String(partialChannelId || ""))) {
      const partialChannelUrl = `https://discord.com/channels/${process.env.DISCORD_GUILD_ID || ""}/${partialChannelId}`;
      await getDatabase()`UPDATE setters SET private_channel_id = ${String(partialChannelId)}, private_channel_url = ${partialChannelUrl} WHERE id = ${setter.id}`;
    }
    throw error;
  }
  const channelId = String(result.channelId || "");
  const channelUrl = String(result.url || result.channelUrl || "");
  if (!isValidDiscordId(channelId) || !/^https:\/\/discord\.com\/channels\//i.test(channelUrl)) {
    throw Object.assign(new Error("Ticket service returned an invalid private channel."), { code: "discord_error", status: 502 });
  }
  const nextStatus = transitionSetterStage(setter.status, "private_channel_created");
  await getDatabase()`UPDATE setters SET private_channel_id = ${channelId}, private_channel_url = ${channelUrl}, status = ${nextStatus}, onboarding_error_code = NULL WHERE id = ${setter.id}`;
  await audit(actor, setter.private_channel_id === channelId ? "private_channel_reused" : "private_channel_created", "setter", setter.id, { channel_id: channelId });
  return { channelId, url: channelUrl, setter: await getSetterById(setter.id) };
  });
}

async function completeOnboarding(setter, actor) {
  const verified = await verifySetter(setter, actor);
  if (verified.status !== "member") return verified;
  return { ...verified, channel: await createPrivateChannel(verified.setter, actor), status: "member" };
}

function validateOnboardingSettings(settings) {
  const ids = settings.discord_ids || {};
  for (const key of ["setter_role", "setter_category", "invite_channel", "guide_channel", "checkin_channel"]) {
    const value = String(ids[key] || "").trim();
    if (value && !isValidDiscordId(value)) return `Discord ${key.replaceAll("_", " ")} ID must contain 17–20 digits.`;
    ids[key] = value;
  }
  const expiryDays = Number(settings.invite_expiry_days ?? 7);
  const maxUses = Number(settings.invite_max_uses ?? 1);
  if (!Number.isInteger(expiryDays) || expiryDays < 1 || expiryDays > 7) return "Invite expiry must be between 1 and 7 days.";
  if (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > 100) return "Invite max uses must be between 1 and 100.";
  if (!/^https?:\/\//i.test(String(settings.training_link || ""))) return "Training link must be an http or https URL.";
  if (!String(settings.channel_name_pattern || "").trim()) return "Channel name pattern is required.";
  if (String(settings.message_templates?.welcome || "").length > 1800) return "Welcome template must be 1,800 characters or fewer.";
  settings.discord_ids = ids;
  settings.invite_expiry_days = expiryDays;
  settings.invite_max_uses = maxUses;
  settings.channel_name_pattern = String(settings.channel_name_pattern).trim().slice(0, 100);
  settings.message_templates = { ...DEFAULT_SETTINGS.message_templates, ...(settings.message_templates || {}) };
  return "";
}

router.use(featureGate);

router.get("/config", async (_req, res, next) => {
  try { await ensureSchema(); const settings = await settingRows(); return res.json({ ok: true, enabled: true, settings: publicSetterSettings(settings) }); }
  catch (error) { next(error); }
});

router.get("/me", requireRole("admin", "staff", "setter", "client"), async (req, res, next) => {
  try {
    if (req.setterActor.role === "admin" || req.setterActor.role === "staff") return res.json({ ok: true, role: req.setterActor.role, application: null, setter: null });
    const db = getDatabase();
    const applications = await db`SELECT * FROM setter_applications WHERE LOWER(email) = LOWER(${req.setterActor.email}) ORDER BY applied_at DESC LIMIT 1`;
    const setters = await db`SELECT * FROM setters WHERE LOWER(user_id) = LOWER(${req.setterActor.email}) ORDER BY id DESC LIMIT 1`;
    return res.json({ ok: true, role: req.setterActor.role, accountDiscordLinked: Boolean(req.setterActor.discordUserId), application: applications[0] || null, setter: setters[0] || null });
  } catch (error) { next(error); }
});

router.post("/onboarding/invite", requireRole("admin", "staff", "setter", "client"), async (req, res, next) => {
  try {
    const setter = await getOwnSetter(req.setterActor.email);
    if (!setter) return fail(req, res, 404, "SETTER_NOT_FOUND", "Approved Setter record not found.");
    try {
      const result = await inviteForSetter(setter, req.setterActor.email, Boolean(req.body?.regenerate));
      return res.json({ ok: true, inviteUrl: result.inviteUrl, reused: result.reused, setter: result.setter });
    } catch (error) { return failOnboarding(req, res, setter, "invite", error); }
  } catch (error) { next(error); }
});

router.post("/onboarding/ack-joined", requireRole("admin", "staff", "setter", "client"), async (req, res, next) => {
  try {
    const setter = await getOwnSetter(req.setterActor.email);
    if (!setter) return fail(req, res, 404, "SETTER_NOT_FOUND", "Approved Setter record not found.");
    await getDatabase()`UPDATE setters SET join_acknowledged_at = CURRENT_TIMESTAMP WHERE id = ${setter.id}`;
    await audit(req.setterActor.email, "applicant_acknowledged_join", "setter", setter.id);
    return res.json({ ok: true, setter: await getSetterById(setter.id) });
  } catch (error) { next(error); }
});

router.post("/onboarding/complete", requireRole("admin", "staff", "setter", "client"), async (req, res, next) => {
  try {
    const setter = await getOwnSetter(req.setterActor.email);
    if (!setter) return fail(req, res, 404, "SETTER_NOT_FOUND", "Approved Setter record not found.");
    try {
      const result = await completeOnboarding(setter, req.setterActor.email);
      if (result.status === "not_member") return res.json({ ok: true, status: "not_member", setter: result.setter });
      return res.json({ ok: true, status: "member", roleAdded: result.roleAdded, channel: result.channel, setter: result.channel?.setter || result.setter });
    } catch (error) { return failOnboarding(req, res, setter, "complete", error); }
  } catch (error) { next(error); }
});

router.post("/applications", requireRole("client"), async (req, res, next) => {
  try {
    if (!checkRateLimit(`setter-application:${req.setterActor.email}`)) return fail(req, res, 429, "RATE_LIMITED", "Too many attempts. Please try again later.");
    const answers = cleanSetterAnswers(req.body?.answers);
    const settings = publicSetterSettings(await settingRows());
    const platformOptions = settings.application_questions.find((question) => question.id === "platforms")?.options;
    if (!hasRequiredSetterApplicationAnswers(answers, platformOptions)) return fail(req, res, 400, "APPLICATION_FIELDS_REQUIRED", "Please complete the required application fields, select at least one platform, list any other platform, and accept the rules.");
    const db = getDatabase();
    const existing = await db`SELECT id FROM setter_applications WHERE LOWER(email) = LOWER(${req.setterActor.email}) OR LOWER(answers->>'discord_username') = LOWER(${answers.discord_username}) LIMIT 1`;
    if (existing.length) return fail(req, res, 409, "APPLICATION_EXISTS", "You already have a setter application.");
    const rows = await db`INSERT INTO setter_applications (user_id, email, answers) VALUES (${req.setterActor.email}, ${req.setterActor.email}, ${JSON.stringify(answers)}::jsonb) RETURNING *`;
    await audit(req.setterActor.email, "apply", "application", rows[0].id);
    return res.status(201).json({ ok: true, application: rows[0] });
  } catch (error) { next(error); }
});

router.get("/admin/applications", requireRole("admin", "staff"), async (req, res, next) => {
  try {
    const db = getDatabase(); const status = String(req.query.status || "all"); const search = String(req.query.search || "").trim();
    const rows = await db`SELECT a.*, COALESCE(account.name, a.answers->>'full_name') AS account_name, COALESCE(s.discord_username_mismatch, FALSE) AS discord_username_mismatch FROM setter_applications a LEFT JOIN accounts account ON LOWER(account.email) = LOWER(a.email) LEFT JOIN setters s ON LOWER(s.user_id) = LOWER(a.email) WHERE (${status} = 'all' OR a.status = ${status}) AND (${search} = '' OR LOWER(a.email) LIKE LOWER(${`%${search}%`}) OR LOWER(a.answers->>'full_name') LIKE LOWER(${`%${search}%`}) OR LOWER(a.answers->>'discord_username') LIKE LOWER(${`%${search}%`})) ORDER BY a.applied_at DESC`;
    const flags = rows.map((row) => ({ ...row, duplicate_flags: duplicateFlags({ email: row.email, answers: row.answers }, rows.filter((candidate) => candidate.id !== row.id)) }));
    return res.json({ ok: true, applications: flags });
  }
  catch (error) { next(error); }
});

router.post("/admin/applications/:id/approve", requireRole("admin"), async (req, res, next) => {
  try {
    const db = getDatabase(); const found = await db`SELECT * FROM setter_applications WHERE id = ${req.params.id} LIMIT 1`; const application = found[0]; if (!application) return fail(req, res, 404, "APPLICATION_NOT_FOUND", "Application not found."); if (application.status === "approved") return fail(req, res, 409, "APPLICATION_ALREADY_APPROVED", "Application is already approved.");
    const settings = await settingRows(); const base = Number((await db`SELECT COALESCE(MAX(CAST(SUBSTRING(setter_code FROM 2 FOR 4) AS INTEGER)), 0) + 1 AS next_number FROM setters`)[0]?.next_number || 1); let code = String(req.body?.setter_code || generateSetterCode(application.answers?.full_name, base)).toUpperCase(); if (!isValidSetterCode(code)) return fail(req, res, 400, "SETTER_CODE_INVALID", "Setter code must match S123-AB.");
    const collision = await db`SELECT id FROM setters WHERE setter_code = ${code} LIMIT 1`; if (collision.length) return fail(req, res, 409, "SETTER_CODE_EXISTS", "Setter code already exists.");
    const inserted = await db`INSERT INTO setters (user_id, setter_code, full_name, discord_username, time_zone, status, applied_at, approved_at, notes, is_test) VALUES (${application.email}, ${code}, ${application.answers?.full_name || application.email}, ${application.answers?.discord_username || ""}, ${application.answers?.time_zone || "UTC"}, 'Approved', ${application.applied_at}, CURRENT_TIMESTAMP, ${req.body?.notes || null}, ${Boolean(application.is_test)}) RETURNING id, setter_code, full_name, discord_username, time_zone, status, applied_at, approved_at, notes`;
    await db`UPDATE setter_applications SET status = 'approved', reviewed_by = ${req.setterActor.email}, reviewed_at = CURRENT_TIMESTAMP WHERE id = ${application.id}`; await audit(req.setterActor.email, "approve", "application", application.id, { setter_id: inserted[0].id, code });
    const template = settings.message_templates?.approval || DEFAULT_SETTINGS.message_templates.approval;
    const message = renderSetterTemplate(template, { name: inserted[0].full_name, code, referral_link: `${PORTAL_URL}/services?ref=${encodeURIComponent(code)}`, log_link: `${PORTAL_URL}/setters`, checkin_link: `${PORTAL_URL}/setters`, invite_link: `${PORTAL_URL}/setters` });
    return res.json({ ok: true, setter: inserted[0], message });
  } catch (error) { next(error); }
});

router.post("/admin/applications/:id/decline", requireRole("admin"), async (req, res, next) => {
  try { const db = getDatabase(); const reason = String(req.body?.reason || "").trim().slice(0, 1000); const rows = await db`UPDATE setter_applications SET status = 'declined', reviewed_by = ${req.setterActor.email}, reviewed_at = CURRENT_TIMESTAMP, decline_reason = ${reason || null}, admin_message = ${reason || null} WHERE id = ${req.params.id} RETURNING id`; if (!rows.length) return fail(req, res, 404, "APPLICATION_NOT_FOUND", "Application not found."); await audit(req.setterActor.email, "decline", "application", req.params.id, { reason }); return res.json({ ok: true }); }
  catch (error) { next(error); }
});

router.post("/admin/applications/:id/question", requireRole("admin", "staff"), async (req, res, next) => {
  try { const note = String(req.body?.message || "").trim().slice(0, 1000); if (!note) return fail(req, res, 400, "QUESTION_REQUIRED", "Message is required."); const rows = await getDatabase()`UPDATE setter_applications SET admin_message = ${note} WHERE id = ${req.params.id} RETURNING id`; if (!rows.length) return fail(req, res, 404, "APPLICATION_NOT_FOUND", "Application not found."); await audit(req.setterActor.email, "ask_question", "application", req.params.id); return res.json({ ok: true }); }
  catch (error) { next(error); }
});

router.get("/admin/settings", requireRole("admin"), async (_req, res, next) => { try { await ensureSchema(); const settings = await settingRows(); settings.application_questions = publicSetterSettings(settings).application_questions; return res.json({ ok: true, settings }); } catch (error) { next(error); } });
router.put("/admin/settings", requireRole("admin"), async (req, res, next) => {
  try {
    await ensureSchema(); const incoming = req.body?.settings || {};
    const settings = { ...DEFAULT_SETTINGS, ...incoming, discord_ids: { ...DEFAULT_SETTINGS.discord_ids, ...(incoming.discord_ids || {}) }, message_templates: { ...DEFAULT_SETTINGS.message_templates, ...(incoming.message_templates || {}) } };
    const validationError = validateOnboardingSettings(settings);
    if (validationError) return fail(req, res, 400, "SETTINGS_INVALID", validationError);
    const db = getDatabase();
    for (const [key, value] of Object.entries(settings)) await db`INSERT INTO setter_settings (key, value, updated_by) VALUES (${key}, ${JSON.stringify(value)}::jsonb, ${req.setterActor.email}) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = CURRENT_TIMESTAMP`;
    await audit(req.setterActor.email, "edit_settings", "settings", null, { keys: Object.keys(settings) });
    return res.json({ ok: true, settings: await settingRows() });
  }
  catch (error) { next(error); }
});

async function readOnlyList(table, req, res, next) { try { const allowed = new Set(["setter_leads", "setter_checkins", "setter_payouts"]); if (!allowed.has(table)) throw new Error("Invalid table"); const rows = await getDatabase().query(`SELECT * FROM ${table} WHERE COALESCE(is_test, false) = false ORDER BY 1 DESC`); return res.json({ ok: true, items: rows, comingSoon: true }); } catch (error) { next(error); } }
router.get("/admin/leads", requireRole("admin", "staff"), (req, res, next) => readOnlyList("setter_leads", req, res, next));
router.get("/admin/checkins", requireRole("admin", "staff"), (req, res, next) => readOnlyList("setter_checkins", req, res, next));
router.get("/admin/payouts", requireRole("admin"), (req, res, next) => readOnlyList("setter_payouts", req, res, next));
router.get("/admin/setters", requireRole("admin", "staff"), async (req, res, next) => {
  try {
    const rows = await getDatabase()`SELECT id, setter_code, full_name, discord_username, discord_id, x_handle, time_zone, status, wallet_network, wallet_address, applied_at, approved_at, invite_url, invite_expires_at, private_channel_id, private_channel_url, onboarding_error_code, discord_username_mismatch, join_acknowledged_at, notes FROM setters WHERE COALESCE(is_test, false) = false ORDER BY approved_at DESC NULLS LAST`;
    const settings = await settingRows();
    const approvalTemplate = settings.message_templates?.approval || DEFAULT_SETTINGS.message_templates.approval;
    const setters = rows.map((row) => ({
      ...row,
      wallet_address: req.setterActor.role === "admin" ? row.wallet_address : maskWallet(row.wallet_address),
      approval_message: renderSetterTemplate(approvalTemplate, {
        name: row.full_name, code: row.setter_code,
        referral_link: `${PORTAL_URL}/services?ref=${encodeURIComponent(row.setter_code)}`,
        log_link: `${PORTAL_URL}/setters`, checkin_link: `${PORTAL_URL}/setters`,
        invite_link: row.invite_url || `${PORTAL_URL}/setters`,
      }),
    }));
    return res.json({ ok: true, setters });
  } catch (error) { next(error); }
});

router.post("/admin/setters/:id/invite", requireRole("admin"), async (req, res, next) => {
  try {
    const setter = await getSetterById(req.params.id);
    if (!setter) return fail(req, res, 404, "SETTER_NOT_FOUND", "Setter not found.");
    try { const result = await inviteForSetter(setter, req.setterActor.email, true); return res.json({ ok: true, inviteUrl: result.inviteUrl, setter: result.setter }); }
    catch (error) { return failOnboarding(req, res, setter, "admin_resend_invite", error); }
  } catch (error) { next(error); }
});

router.post("/admin/setters/:id/verify", requireRole("admin"), async (req, res, next) => {
  try {
    const setter = await getSetterById(req.params.id);
    if (!setter) return fail(req, res, 404, "SETTER_NOT_FOUND", "Setter not found.");
    try {
      const result = await verifySetter(setter, req.setterActor.email);
      return res.json({ ok: true, status: result.status, setter: result.setter });
    } catch (error) { return failOnboarding(req, res, setter, "admin_verify", error); }
  } catch (error) { next(error); }
});

router.post("/admin/setters/:id/channel", requireRole("admin"), async (req, res, next) => {
  try {
    const setter = await getSetterById(req.params.id);
    if (!setter) return fail(req, res, 404, "SETTER_NOT_FOUND", "Setter not found.");
    try {
      const verified = await verifySetter(setter, req.setterActor.email);
      if (verified.status === "not_member") return res.json({ ok: true, status: "not_member", setter: verified.setter });
      const result = await createPrivateChannel(verified.setter, req.setterActor.email);
      return res.json({ ok: true, channel: result, setter: result.setter });
    } catch (error) { return failOnboarding(req, res, setter, "admin_recreate_channel", error); }
  } catch (error) { next(error); }
});

router.post("/admin/setters/:id/mark-joined", requireRole("admin"), async (req, res, next) => {
  try {
    const setter = await getSetterById(req.params.id);
    if (!setter) return fail(req, res, 404, "SETTER_NOT_FOUND", "Setter not found.");
    const nextStatus = transitionSetterStage(setter.status, "manual_mark_joined");
    if (nextStatus !== "Joined" && nextStatus !== "Connected" && nextStatus !== "Onboarded") return fail(req, res, 409, "SETTER_STAGE_CONFLICT", "Only an approved or invited Setter can be manually marked as Joined.");
    await getDatabase()`UPDATE setters SET status = ${nextStatus}, join_acknowledged_at = CURRENT_TIMESTAMP WHERE id = ${setter.id}`;
    await audit(req.setterActor.email, "manual_mark_joined", "setter", setter.id, { previous_status: setter.status, status: nextStatus, confirmed: true });
    return res.json({ ok: true, setter: await getSetterById(setter.id) });
  } catch (error) { next(error); }
});

router.post("/admin/setters/:id/approval-message-copied", requireRole("admin"), async (req, res, next) => {
  try {
    const setter = await getSetterById(req.params.id);
    if (!setter) return fail(req, res, 404, "SETTER_NOT_FOUND", "Setter not found.");
    const settings = await settingRows();
    const template = settings.message_templates?.approval || DEFAULT_SETTINGS.message_templates.approval;
    const message = renderSetterTemplate(template, {
      name: setter.full_name, code: setter.setter_code,
      referral_link: `${PORTAL_URL}/services?ref=${encodeURIComponent(setter.setter_code)}`,
      log_link: `${PORTAL_URL}/setters`, checkin_link: `${PORTAL_URL}/setters`,
      invite_link: setter.invite_url || `${PORTAL_URL}/setters`,
    });
    await audit(req.setterActor.email, "copy_approval_message", "setter", setter.id, { invite_available: Boolean(setter.invite_url) });
    return res.json({ ok: true, message });
  } catch (error) { next(error); }
});

router.post("/admin/test-data/seed", requireRole("admin"), async (req, res, next) => { try { const db = getDatabase(); const email = `setter-test-${Date.now()}@example.test`; const application = await db`INSERT INTO setter_applications (user_id, email, answers, is_test) VALUES (${email}, ${email}, ${JSON.stringify({ full_name: "Test Setter", discord_username: `test-setter-${Date.now()}`, time_zone: "UTC", agree_rules: true })}::jsonb, true) RETURNING id`; await audit(req.setterActor.email, "seed_test_data", "application", application[0].id); return res.json({ ok: true, application_id: application[0].id }); } catch (error) { next(error); } });
router.delete("/admin/test-data", requireRole("admin"), async (req, res, next) => { try { const db = getDatabase(); const result = await db`DELETE FROM setter_applications WHERE is_test = true`; await db`DELETE FROM setters WHERE is_test = true`; await db`DELETE FROM setter_leads WHERE is_test = true`; await db`DELETE FROM setter_checkins WHERE is_test = true`; await db`DELETE FROM setter_earnings_ledger WHERE is_test = true`; await db`DELETE FROM setter_payouts WHERE is_test = true`; await audit(req.setterActor.email, "delete_test_data", "test_data", null); return res.json({ ok: true, deleted: result.count ?? null }); } catch (error) { next(error); } });

router.use((error, req, res, _next) => {
  const status = Number.isInteger(error?.status) && error.status >= 400 && error.status < 600 ? error.status : 500;
  const code = status >= 500 ? "SETTER_REQUEST_FAILED" : `HTTP_${status}`;
  const rawReason = String(error?.message || "Request failed.").replace(/[\r\n]+/g, " ").replace(/\b(password|token|authorization|x-admin-key)\b\s*[:=]\s*[^\s,;]+/ig, "$1=[redacted]").slice(0, 240);
  console.error("[setters:request_failed]", { route: `/api/setters${req.path}`, status, code, reason: rawReason });
  if (res.headersSent) return;
  return res.status(status).json({ ok: false, error: status >= 500 ? "Setter request failed." : rawReason, code, status });
});

return router;
}

export default createSetterRouter();
