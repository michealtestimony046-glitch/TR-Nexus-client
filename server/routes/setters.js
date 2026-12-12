import { Router } from "express";
import {
  SETTER_PROGRAM_ENABLED, DEFAULT_SETTINGS, SETTER_SCHEMA_SQL,
  isValidSetterCode, generateSetterCode, maskWallet, duplicateFlags, auditEntry, publicSetterSettings,
  cleanSetterAnswers, hasRequiredSetterApplicationAnswers,
} from "../setter-program.js";
import { getDatabase as defaultGetDatabase, validateSession as defaultValidateSession, checkRateLimit as defaultCheckRateLimit } from "../store.js";

export function createSetterRouter(dependencies = {}) {
const getDatabase = dependencies.getDatabase || defaultGetDatabase;
const validateSession = dependencies.validateSession || defaultValidateSession;
const checkRateLimit = dependencies.checkRateLimit || defaultCheckRateLimit;
const router = Router();
const ADMIN_PASSWORD = dependencies.adminPassword ?? (process.env.ADMIN_PASSWORD || "Tragency001$");
let schemaPromise;

function fail(req, res, status, code, error) {
  const route = `/api/setters${req.path}`;
  const reason = String(error || "Request failed.").replace(/[\r\n]+/g, " ").replace(/\b(password|token|authorization|x-admin-key)\b\s*[:=]\s*[^\s,;]+/ig, "$1=[redacted]").slice(0, 240);
  console.warn("[setters:request_failed]", { route, status, code, reason });
  return res.status(status).json({ ok: false, error: reason, code, status });
}

async function ensureSchema() {
  if (!schemaPromise) schemaPromise = (async () => {
    const db = getDatabase();
    for (const statement of SETTER_SCHEMA_SQL.split(";").map((part) => part.trim()).filter(Boolean)) await db.query(statement);
  })();
  try { await schemaPromise; } catch (error) { schemaPromise = null; throw error; }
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
  return rows[0] ? { email: rows[0].email, role: rows[0].role } : { email: user.email, role: "client" };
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
  return settings;
}

async function audit(actor, action, entity, entityId, details = {}) {
  await getDatabase()`INSERT INTO setter_audit_log (actor_email, action, entity, entity_id, details) VALUES (${actor}, ${action}, ${entity}, ${entityId || null}, ${JSON.stringify(details)}::jsonb)`;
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
    const setters = await db`SELECT id, setter_code, full_name, discord_username, x_handle, time_zone, status, applied_at, approved_at, notes FROM setters WHERE LOWER(user_id) = LOWER(${req.setterActor.email}) ORDER BY id DESC LIMIT 1`;
    return res.json({ ok: true, role: req.setterActor.role, application: applications[0] || null, setter: setters[0] || null });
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
  try { const db = getDatabase(); const status = String(req.query.status || "all"); const search = String(req.query.search || "").trim(); const rows = await db`SELECT a.*, COALESCE(account.name, a.answers->>'full_name') AS account_name FROM setter_applications a LEFT JOIN accounts account ON LOWER(account.email) = LOWER(a.email) WHERE (${status} = 'all' OR a.status = ${status}) AND (${search} = '' OR LOWER(a.email) LIKE LOWER(${`%${search}%`}) OR LOWER(a.answers->>'full_name') LIKE LOWER(${`%${search}%`}) OR LOWER(a.answers->>'discord_username') LIKE LOWER(${`%${search}%`})) ORDER BY a.applied_at DESC`; const flags = rows.map((row) => ({ ...row, duplicate_flags: duplicateFlags({ email: row.email, answers: row.answers }, rows.filter((candidate) => candidate.id !== row.id)) })); return res.json({ ok: true, applications: flags }); }
  catch (error) { next(error); }
});

router.post("/admin/applications/:id/approve", requireRole("admin"), async (req, res, next) => {
  try {
    const db = getDatabase(); const found = await db`SELECT * FROM setter_applications WHERE id = ${req.params.id} LIMIT 1`; const application = found[0]; if (!application) return fail(req, res, 404, "APPLICATION_NOT_FOUND", "Application not found."); if (application.status === "approved") return fail(req, res, 409, "APPLICATION_ALREADY_APPROVED", "Application is already approved.");
    const settings = await settingRows(); const base = Number((await db`SELECT COALESCE(MAX(CAST(SUBSTRING(setter_code FROM 2 FOR 4) AS INTEGER)), 0) + 1 AS next_number FROM setters`)[0]?.next_number || 1); let code = String(req.body?.setter_code || generateSetterCode(application.answers?.full_name, base)).toUpperCase(); if (!isValidSetterCode(code)) return fail(req, res, 400, "SETTER_CODE_INVALID", "Setter code must match S123-AB.");
    const collision = await db`SELECT id FROM setters WHERE setter_code = ${code} LIMIT 1`; if (collision.length) return fail(req, res, 409, "SETTER_CODE_EXISTS", "Setter code already exists.");
    const inserted = await db`INSERT INTO setters (user_id, setter_code, full_name, discord_username, time_zone, status, applied_at, approved_at, notes, is_test) VALUES (${application.email}, ${code}, ${application.answers?.full_name || application.email}, ${application.answers?.discord_username || ""}, ${application.answers?.time_zone || "UTC"}, 'Approved', ${application.applied_at}, CURRENT_TIMESTAMP, ${req.body?.notes || null}, ${Boolean(application.is_test)}) RETURNING id, setter_code, full_name, discord_username, time_zone, status, applied_at, approved_at, notes`;
    await db`UPDATE setter_applications SET status = 'approved', reviewed_by = ${req.setterActor.email}, reviewed_at = CURRENT_TIMESTAMP WHERE id = ${application.id}`; await audit(req.setterActor.email, "approve", "application", application.id, { setter_id: inserted[0].id, code });
    const template = settings.message_templates?.approval || DEFAULT_SETTINGS.message_templates.approval; const message = template.replaceAll("{{name}}", inserted[0].full_name).replaceAll("{{code}}", code).replaceAll("{{referral_link}}", `https://portal.trlabs.tech/services?ref=${code}`).replaceAll("{{log_link}}", "https://portal.trlabs.tech/setters").replaceAll("{{checkin_link}}", "https://portal.trlabs.tech/setters").replaceAll("{{invite_link}}", ""); return res.json({ ok: true, setter: inserted[0], message });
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
  try { await ensureSchema(); const settings = { ...DEFAULT_SETTINGS, ...(req.body?.settings || {}) }; const db = getDatabase(); for (const [key, value] of Object.entries(settings)) await db`INSERT INTO setter_settings (key, value, updated_by) VALUES (${key}, ${JSON.stringify(value)}::jsonb, ${req.setterActor.email}) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = CURRENT_TIMESTAMP`; await audit(req.setterActor.email, "edit_settings", "settings", null, { keys: Object.keys(settings) }); return res.json({ ok: true, settings: await settingRows() }); }
  catch (error) { next(error); }
});

async function readOnlyList(table, req, res, next) { try { const allowed = new Set(["setter_leads", "setter_checkins", "setter_payouts"]); if (!allowed.has(table)) throw new Error("Invalid table"); const rows = await getDatabase().query(`SELECT * FROM ${table} WHERE COALESCE(is_test, false) = false ORDER BY 1 DESC`); return res.json({ ok: true, items: rows, comingSoon: true }); } catch (error) { next(error); } }
router.get("/admin/leads", requireRole("admin", "staff"), (req, res, next) => readOnlyList("setter_leads", req, res, next));
router.get("/admin/checkins", requireRole("admin", "staff"), (req, res, next) => readOnlyList("setter_checkins", req, res, next));
router.get("/admin/payouts", requireRole("admin"), (req, res, next) => readOnlyList("setter_payouts", req, res, next));
router.get("/admin/setters", requireRole("admin", "staff"), async (req, res, next) => { try { const rows = await getDatabase()`SELECT id, setter_code, full_name, discord_username, x_handle, time_zone, status, wallet_network, wallet_address, applied_at, approved_at, notes FROM setters WHERE COALESCE(is_test, false) = false ORDER BY approved_at DESC NULLS LAST`; return res.json({ ok: true, setters: rows.map((row) => ({ ...row, wallet_address: req.setterActor.role === "admin" ? row.wallet_address : maskWallet(row.wallet_address) })) }); } catch (error) { next(error); } });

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
