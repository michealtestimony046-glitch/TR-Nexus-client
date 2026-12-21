import { neon } from "@neondatabase/serverless";
import crypto from "crypto";
import { normalizeReferralCode } from "../src/referral-code.js";

// Neon is now the application's only database backend.
// Set DATABASE_URL in Render to the connection string from the Neon dashboard.
const DATABASE_URL = process.env.DATABASE_URL || process.env.NEON_DATABASE_URL;

if (!DATABASE_URL) {
  console.error("[store] DATABASE_URL is not configured.");
}

const sql = DATABASE_URL ? neon(DATABASE_URL) : null;

let discordSchemaPromise;
let referralSchemaPromise;
let streakSchemaPromise;
export async function ensureReferralSchema() {
  if (!referralSchemaPromise) {
    referralSchemaPromise = (async () => {
      await db()`ALTER TABLE accounts ADD COLUMN IF NOT EXISTS referral_code TEXT`;
      await db()`ALTER TABLE projects ADD COLUMN IF NOT EXISTS referral_code TEXT`;
      await db()`ALTER TABLE pending ADD COLUMN IF NOT EXISTS referral_code TEXT`;
    })().catch((error) => { referralSchemaPromise = null; throw error; });
  }
  return referralSchemaPromise;
}

export async function ensureDiscordSchema() {
  if (!discordSchemaPromise) {
    discordSchemaPromise = (async () => {
      await db()`ALTER TABLE accounts ADD COLUMN IF NOT EXISTS discord_user_id TEXT`;
      await db()`ALTER TABLE projects ADD COLUMN IF NOT EXISTS discord_ticket_channel_id TEXT`;
      await db()`ALTER TABLE projects ADD COLUMN IF NOT EXISTS discord_ticket_id TEXT`;
      await db()`ALTER TABLE projects ADD COLUMN IF NOT EXISTS discord_ticket_url TEXT`;
      await db()`ALTER TABLE accounts ADD COLUMN IF NOT EXISTS discord_username TEXT`;
    })().catch((error) => { discordSchemaPromise = null; throw error; });
  }
  return discordSchemaPromise;
}

export async function ensureStreakSchema() {
  if (!streakSchemaPromise) {
    streakSchemaPromise = (async () => {
      await db()`CREATE TABLE IF NOT EXISTS streak_apps (
        id BIGSERIAL PRIMARY KEY,
        email TEXT NOT NULL,
        name TEXT NOT NULL,
        test_start_date DATE NOT NULL,
        reminder_opt_in BOOLEAN NOT NULL DEFAULT FALSE,
        discord_reminder_opt_in BOOLEAN NOT NULL DEFAULT FALSE,
        reminder_timezone TEXT NOT NULL DEFAULT 'UTC',
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`;
      await db()`ALTER TABLE streak_apps ADD COLUMN IF NOT EXISTS discord_reminder_opt_in BOOLEAN NOT NULL DEFAULT FALSE`;
      await db()`ALTER TABLE streak_apps ADD COLUMN IF NOT EXISTS reminder_timezone TEXT NOT NULL DEFAULT 'UTC'`;
      await db()`CREATE TABLE IF NOT EXISTS streak_logs (
        id BIGSERIAL PRIMARY KEY,
        app_id BIGINT NOT NULL REFERENCES streak_apps(id) ON DELETE CASCADE,
        log_date DATE NOT NULL,
        tester_count INTEGER NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(app_id, log_date)
      )`;
      await db()`CREATE TABLE IF NOT EXISTS streak_reminder_deliveries (
        app_id BIGINT NOT NULL REFERENCES streak_apps(id) ON DELETE CASCADE,
        reminder_date DATE NOT NULL,
        channel TEXT NOT NULL CHECK (channel IN ('email', 'discord')),
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed')),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (app_id, reminder_date, channel)
      )`;
    })().catch((error) => { streakSchemaPromise = null; throw error; });
  }
  return streakSchemaPromise;
}

function db() {
  if (!sql) throw new Error("DATABASE_URL is not configured.");
  return sql;
}

function json(value) {
  return JSON.stringify(value ?? {});
}

// ── Password hashing ──────────────────────────────────────────────────────────
const SALT = "tr_agency_ops_2026_salt";
export function hashPassword(pw) {
  return crypto.createHash("sha256").update(pw + SALT).digest("hex");
}

// ── Accounts ──────────────────────────────────────────────────────────────────
export async function getAccounts() {
  try {
    return await db()`
      SELECT *
      FROM accounts
      ORDER BY created_at ASC
    `;
  } catch (err) {
    console.error("[store] getAccounts:", err);
    return [];
  }
}

export async function findAccount(email) {
  try {
    const rows = await db()`
      SELECT *
      FROM accounts
      WHERE LOWER(email) = LOWER(${email})
      LIMIT 1
    `;
    return rows[0] || null;
  } catch (err) {
    console.error("[store] findAccount:", err);
    throw err;
  }
}

export async function createAccount({ name, email, passwordHash, verified = true, referralCode = null }) {
  await ensureReferralSchema();
  const existing = await findAccount(email);
  if (existing) throw new Error("Account already exists.");

  const normalizedReferralCode = normalizeReferralCode(referralCode);
  const rows = await db()`
    INSERT INTO accounts (name, email, password_hash, verified, referral_code)
    VALUES (${name}, ${email}, ${passwordHash}, ${verified}, ${normalizedReferralCode})
    RETURNING *
  `;

  return rows[0] || null;
}

export function createAccountReferralWriter(getSql) {
  return async function saveOnce(email, referralCode) {
    const candidate = normalizeReferralCode(referralCode);
    if (!candidate) return { referralCode: null, keptExisting: false };
    const updated = await getSql()`
      UPDATE accounts
      SET referral_code = ${candidate}, updated_at = CURRENT_TIMESTAMP
      WHERE LOWER(email) = LOWER(${email})
        AND (referral_code IS NULL OR referral_code = '')
      RETURNING referral_code
    `;
    if (updated[0]) return { referralCode: normalizeReferralCode(updated[0].referral_code), keptExisting: false };
    const rows = await getSql()`
      SELECT referral_code
      FROM accounts
      WHERE LOWER(email) = LOWER(${email})
      LIMIT 1
    `;
    return { referralCode: normalizeReferralCode(rows[0]?.referral_code), keptExisting: Boolean(rows[0]?.referral_code) };
  };
}

const saveAccountReferral = createAccountReferralWriter(db);
export async function saveAccountReferralCodeOnce(email, referralCode) {
  await ensureReferralSchema();
  return saveAccountReferral(email, referralCode);
}

export async function updatePasswordHash(email, passwordHash) {
  const rows = await db()`
    UPDATE accounts
    SET password_hash = ${passwordHash}, updated_at = CURRENT_TIMESTAMP
    WHERE LOWER(email) = LOWER(${email})
    RETURNING *
  `;

  if (!rows[0]) throw new Error(`Account not found: ${email}`);
  return rows[0];
}

// ── Sessions ──────────────────────────────────────────────────────────────────
const SESSION_TTL = 30 * 24 * 60 * 60 * 1000; // 30 days

export async function createSession(email) {
  const account = await findAccount(email);
  if (!account) throw new Error(`Account not found: ${email}`);

  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = Date.now() + SESSION_TTL;

  await db()`
    INSERT INTO sessions (token, email, expires_at)
    VALUES (${token}, ${account.email}, ${expiresAt})
  `;

  return { token, expiresAt };
}

export async function validateSession(token) {
  if (!token) return null;
  await ensureDiscordSchema();
  await ensureReferralSchema();

  try {
    const rows = await db()`
      SELECT a.name, a.email, a.discord_user_id, a.discord_username, a.referral_code
      FROM sessions s
      INNER JOIN accounts a ON LOWER(a.email) = LOWER(s.email)
      WHERE s.token = ${token}
        AND s.expires_at > ${Date.now()}
      LIMIT 1
    `;

    return rows[0] ? { name: rows[0].name, email: rows[0].email, discordUserId: rows[0].discord_user_id || null, discordUsername: rows[0].discord_username || null, referralCode: normalizeReferralCode(rows[0].referral_code) } : null;
  } catch (err) {
    console.error("[store] validateSession:", err);
    return null;
  }
}

export async function revokeSession(token) {
  try {
    await db()`
      DELETE FROM sessions
      WHERE token = ${token}
    `;
  } catch (err) {
    console.error("[store] revokeSession:", err);
  }
}

// ── Pending codes (verify + reset) ────────────────────────────────────────────
async function cleanPending() {
  await db()`
    DELETE FROM pending
    WHERE expires_at < ${Date.now()}
  `;
}

export async function createVerifyPending({
  name,
  email,
  passwordHash,
  code,
  referralCode = null,
  ttl = 10 * 60 * 1000,
}) {
  await ensureReferralSchema();
  await cleanPending();

  await db()`
    DELETE FROM pending
    WHERE type = 'verify'
      AND LOWER(email) = LOWER(${email})
  `;

  await db()`
    INSERT INTO pending (type, name, email, password_hash, code, expires_at, used, referral_code)
    VALUES ('verify', ${name}, ${email}, ${passwordHash}, ${code}, ${Date.now() + ttl}, false, ${normalizeReferralCode(referralCode)})
  `;
}

export async function createResetPending({
  email,
  code,
  ttl = 15 * 60 * 1000,
}) {
  await cleanPending();

  await db()`
    DELETE FROM pending
    WHERE type = 'reset'
      AND LOWER(email) = LOWER(${email})
  `;

  await db()`
    INSERT INTO pending (type, email, code, expires_at, used)
    VALUES ('reset', ${email}, ${code}, ${Date.now() + ttl}, false)
  `;
}

export async function consumePending(type, email, code) {
  await ensureReferralSchema();
  await cleanPending();

  const rows = await db()`
    SELECT *
    FROM pending
    WHERE type = ${type}
      AND LOWER(email) = LOWER(${email})
      AND code = ${code}
      AND used = false
      AND expires_at > ${Date.now()}
    ORDER BY id DESC
    LIMIT 1
  `;

  const data = rows[0];
  if (!data) return null;

  // Delete immediately so a verification/reset code is single-use.
  await db()`
    DELETE FROM pending
    WHERE id = ${data.id}
  `;

  return {
    name: data.name,
    email: data.email,
    passwordHash: data.password_hash,
    referralCode: normalizeReferralCode(data.referral_code),
  };
}

// ── Rate limiting (in-memory — fine to keep as-is, doesn't need persistence) ──
const rateLimitMap = new Map();
const RATE_WINDOW = 60 * 1000;
const RATE_MAX = 5;

export function checkRateLimit(key) {
  const now = Date.now();
  const entry = rateLimitMap.get(key) || { count: 0, resetAt: now + RATE_WINDOW };
  if (now > entry.resetAt) {
    entry.count = 0;
    entry.resetAt = now + RATE_WINDOW;
  }
  entry.count++;
  rateLimitMap.set(key, entry);
  return entry.count <= RATE_MAX;
}

// ── Projects ──────────────────────────────────────────────────────────────────
export async function getProjects() {
  try {
    await ensureReferralSchema();
    return await db()`
      SELECT *
      FROM projects
      ORDER BY submitted_at DESC
    `;
  } catch (err) {
    console.error("[store] getProjects:", err);
    return [];
  }
}

export async function getProjectsByEmail(email) {
  try {
    await ensureReferralSchema();
    return await db()`
      SELECT *
      FROM projects
      WHERE LOWER(email) = LOWER(${email})
      ORDER BY submitted_at DESC
    `;
  } catch (err) {
    console.error("[store] getProjectsByEmail:", err);
    return [];
  }
}

export async function getProjectByWhopCheckoutId(checkoutId) {
  if (!checkoutId) return null;
  try {
    const rows = await db()`
      SELECT *
      FROM projects
      WHERE payment->>'whop_checkout_configuration_id' = ${checkoutId}::text
         OR payment->>'whop_checkout_session_id' = ${checkoutId}::text
      ORDER BY submitted_at DESC
      LIMIT 1
    `;
    return rows[0] || null;
  } catch (err) {
    console.error("[store] getProjectByWhopCheckoutId:", err);
    return null;
  }
}

export async function saveWhopCheckoutReference(id, checkoutId, listPrice = null) {
  if (!checkoutId) return null;
  try {
    const rows = await db()`
      UPDATE projects
      SET payment = COALESCE(payment, '{}'::jsonb) || ${json({
        whop_checkout_configuration_id: checkoutId,
        whop_checkout_session_id: checkoutId,
        checkout_created_at: new Date().toISOString(),
        method: "whop",
        status: "pending",
        list_price: listPrice,
        amount_paid: null,
        discount_amount: null,
        promo_code: null,
      })}::jsonb,
      updated_at = CURRENT_TIMESTAMP
      WHERE id = ${id}::text
      RETURNING *
    `;
    return rows[0] || null;
  } catch (err) {
    console.error("[store] saveWhopCheckoutReference:", err);
    return null;
  }
}

export function createProjectWriter(getSql) {
  return async function writeProject(project) {
    const rows = await getSql()`
      INSERT INTO projects (
        id, email, service, status, submitted_at, messages, referral_code,
        platform, tier, target_testers, test_timezone, test_length_days, test_status
      )
      VALUES (
        ${project.id},
        ${project.email},
        ${project.service},
        ${project.status || "active"},
        ${project.submittedAt || new Date().toISOString()},
        ${json(project.messages || [])}::jsonb,
        ${normalizeReferralCode(project.referralCode)},
        ${project.platform || "android"},
        ${project.tier || (String(project.service || "").toLowerCase().includes("assurance") ? "assurance" : String(project.service || "").toLowerCase().includes("intelligence") ? "intelligence" : "starter")},
        ${project.targetTesters || (String(project.service || "").toLowerCase().includes("assurance") ? 30 : String(project.service || "").toLowerCase().includes("intelligence") ? 20 : 12)},
        ${project.testTimezone || "UTC"},
        ${project.testLengthDays || 14},
        ${project.testStatus || "onboarding"}
      )
      RETURNING *
    `;
    return rows[0] || project;
  };
}

const writeProject = createProjectWriter(db);
export async function createProject(project) {
  await ensureReferralSchema();
  await ensureProjectTestingSchema();
  return writeProject(project);
}

export function genProjectId() {
  const num = String(Math.floor(1000 + Math.random() * 9000));
  return `TR-2026-${num}`;
}

export async function getAllProjects() {
  return getProjects();
}

export async function updateProjectStatus(id, status) {
  try {
    const rows = await db()`
      UPDATE projects
      SET status = ${status}, updated_at = CURRENT_TIMESTAMP
      WHERE id = ${id}
      RETURNING *
    `;
    return rows[0] || null;
  } catch (err) {
    console.error("[store] updateProjectStatus:", err);
    return null;
  }
}

export async function getProjectById(id) {
  try {
    await ensureReferralSchema();
    const rows = await db()`
      SELECT *
      FROM projects
      WHERE id = ${id}::text
      LIMIT 1
    `;
    return rows[0] || null;
  } catch (err) {
    console.error("[store] getProjectById:", err);
    return null;
  }
}

export async function updateDiscordIdentity(email, discordUserId, discordUsername = null) {
  await ensureDiscordSchema();
  const rows = await db()`
    UPDATE accounts SET discord_user_id = ${discordUserId || null}, discord_username = ${discordUsername || null}, updated_at = CURRENT_TIMESTAMP
    WHERE LOWER(email) = LOWER(${email}) RETURNING *
  `;
  return rows[0] || null;
}

export async function clearDiscordIdentity(email) {
  return updateDiscordIdentity(email, null, null);
}

export async function saveProjectDiscordTicket(id, { ticketId, channelId, url } = {}) {
  await ensureDiscordSchema();
  const rows = await db()`
    UPDATE projects SET
      discord_ticket_id = COALESCE(${ticketId || null}, discord_ticket_id),
      discord_ticket_channel_id = COALESCE(${channelId || null}, discord_ticket_channel_id),
      discord_ticket_url = COALESCE(${url || null}, discord_ticket_url),
      updated_at = CURRENT_TIMESTAMP
    WHERE id = ${id} RETURNING *
  `;
  return rows[0] || null;
}

// ── Payments ─────────────────────────────────────────────────────────────────
export async function savePaymentRequest(id, payment) {
  try {
    const rows = await db()`
      UPDATE projects
      SET payment = ${json({
        ...payment,
        status: "pending",
        method: payment.method === "whop" ? "manual" : payment.method,
        requested_at: payment.requested_at || new Date().toISOString(),
      })}::jsonb ||
      jsonb_build_object(
        'history',
        COALESCE(payment->'history', '[]'::jsonb) ||
        CASE
          WHEN payment IS NOT NULL AND payment->>'status' IS NOT NULL
            THEN jsonb_build_array(payment - 'history')
          ELSE '[]'::jsonb
        END
      ),
      updated_at = CURRENT_TIMESTAMP
      WHERE id = ${id}
        AND COALESCE(payment->>'status', '') <> 'paid'
      RETURNING *
    `;
    if (rows[0]) return rows[0];
    const latest = await getProjectById(id);
    return latest?.payment?.status === "paid" ? { ...latest, __payment_locked: true } : null;
  } catch (err) {
    console.error("[store] savePaymentRequest:", err);
    return null;
  }
}

export function createPaymentConfirmer({ getSql, findProject }) {
  return async function confirm(id, { amount, whopPaymentId = null, note = "", actor = "admin" } = {}) {
    const project = await findProject(id);
    if (!project) return null;
    if (project.payment?.status === "paid") return project;
    const confirmedAt = new Date().toISOString();
    const payment = {
      ...(project.payment || {}), status: "paid", amount: Number(amount), total: Number(amount), amount_paid: Number(amount),
      whop_payment_id: whopPaymentId || project.payment?.whop_payment_id || null, confirmation_note: note, confirmed_by: actor, confirmed_at: confirmedAt,
    };
    const rows = await getSql()`UPDATE projects SET payment = ${json(payment)}::jsonb, updated_at = CURRENT_TIMESTAMP WHERE id = ${id} AND COALESCE(payment->>'status','') <> 'paid' RETURNING *`;
    if (rows[0]) return rows[0];
    const latest = await findProject(id);
    return latest || null;
  };
}
const confirmProjectPayment = createPaymentConfirmer({getSql: db, findProject: getProjectById});
export async function confirmPayment(id, details) { return confirmProjectPayment(id, details); }

export async function rejectPayment(id) {
  const project = await getProjectById(id);
  if (!project) return null;
  if (project.payment?.status === "paid" || project.payment?.method === "whop") return project;

  const payment = {
    ...(project.payment || {}),
    status: "rejected",
    rejected_at: new Date().toISOString(),
  };

  try {
    const rows = await db()`
      UPDATE projects
      SET payment = ${json(payment)}::jsonb,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ${id}
      RETURNING *
    `;
    return rows[0] || null;
  } catch (err) {
    console.error("[store] rejectPayment:", err);
    return null;
  }
}


export function createWhopEventStore(getSql) {
  let processedTablePromise;

  async function ensureProcessedTable() {
    if (!processedTablePromise) {
      processedTablePromise = (async () => {
        await getSql()`
          CREATE TABLE IF NOT EXISTS whop_processed_events (
            event_id TEXT PRIMARY KEY,
            payment_id TEXT,
            event_type TEXT NOT NULL,
            received_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            processed_at TIMESTAMPTZ
          )
        `;
        await getSql()`
          CREATE UNIQUE INDEX IF NOT EXISTS whop_processed_success_payment_unique
          ON whop_processed_events (payment_id)
          WHERE event_type = 'payment.succeeded' AND payment_id IS NOT NULL
        `;
      })().catch((err) => {
        processedTablePromise = null;
        throw err;
      });
    }
    return processedTablePromise;
  }

  async function claimWhopEvent(eventId, paymentId, eventType) {
    if (!eventId) return false;
    await ensureProcessedTable();

    // Payment events are only checked here. Their IDs are written after the
    // project payment update succeeds, so a failed update cannot block replay.
    if (eventType === "payment.succeeded") {
      if (paymentId) {
        await getSql()`
          DELETE FROM whop_processed_events
          WHERE processed_at IS NULL
            AND (event_id = ${eventId}::text OR payment_id = ${paymentId}::text)
        `;
        const rows = await getSql()`
          SELECT processed.event_id
          FROM whop_processed_events AS processed
          WHERE processed.processed_at IS NOT NULL
            AND (processed.event_id = ${eventId}::text OR processed.payment_id = ${paymentId}::text)
          LIMIT 1
        `;
        return rows.length === 0;
      }
      await getSql()`
        DELETE FROM whop_processed_events
        WHERE processed_at IS NULL AND event_id = ${eventId}::text
      `;
    }

    const rows = await getSql()`
      SELECT event_id
      FROM whop_processed_events
      WHERE event_id = ${eventId}::text AND processed_at IS NOT NULL
      LIMIT 1
    `;
    return rows.length === 0;
  }

  async function completeWhopEvent(eventId, paymentId = null, eventType = "unknown") {
    if (!eventId) return;
    await ensureProcessedTable();
    const completedPaymentId = eventType === "payment.succeeded" ? paymentId : null;
    const updated = await getSql()`
      UPDATE whop_processed_events
      SET payment_id = ${completedPaymentId || null}::text,
          event_type = ${eventType || "unknown"}::text,
          processed_at = CURRENT_TIMESTAMP
      WHERE event_id = ${eventId}::text AND processed_at IS NULL
      RETURNING event_id
    `;
    if (updated.length) return;

    await getSql()`
      INSERT INTO whop_processed_events (event_id, payment_id, event_type, processed_at)
      VALUES (
        ${eventId}::text,
        ${completedPaymentId || null}::text,
        ${eventType || "unknown"}::text,
        CURRENT_TIMESTAMP
      )
      ON CONFLICT DO NOTHING
    `;
  }

  async function releaseWhopEvent(eventId) {
    if (!eventId) return;
    await ensureProcessedTable();
    await getSql()`
      DELETE FROM whop_processed_events
      WHERE event_id = ${eventId}::text AND processed_at IS NULL
    `;
  }

  async function hasProcessedWhopEvent(eventId) {
    if (!eventId) return false;
    await ensureProcessedTable();
    const rows = await getSql()`
      SELECT event_id
      FROM whop_processed_events
      WHERE event_id = ${eventId}::text AND processed_at IS NOT NULL
      LIMIT 1
    `;
    return Boolean(rows[0]);
  }

  return { claimWhopEvent, completeWhopEvent, releaseWhopEvent, hasProcessedWhopEvent };
}

const whopEventStore = createWhopEventStore(db);
export const claimWhopEvent = whopEventStore.claimWhopEvent;
export const completeWhopEvent = whopEventStore.completeWhopEvent;
export const releaseWhopEvent = whopEventStore.releaseWhopEvent;
export const hasProcessedWhopEvent = whopEventStore.hasProcessedWhopEvent;

export function createWhopPaymentRecorder({ getSql, findProject }) {
  return async function recordWhopPayment(id, payment, eventId) {
    try {
      const rows = await getSql()`
        UPDATE projects
        SET payment = ${json(payment)}::jsonb ||
          jsonb_build_object(
            'status', 'paid',
            'method', 'whop',
            'paid_at', COALESCE(${payment.paid_at || null}::timestamptz, CURRENT_TIMESTAMP)::text,
            'history',
              COALESCE(payment->'history', '[]'::jsonb) ||
              CASE
                WHEN payment IS NOT NULL AND payment->>'status' IS NOT NULL
                  THEN jsonb_build_array(payment - 'history')
                ELSE '[]'::jsonb
              END
          ) ||
          jsonb_build_object('whop_event_id', ${eventId}::text),
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ${id}::text
          AND COALESCE(payment->>'status', '') <> 'paid'
        RETURNING *
      `;
      if (rows[0]) return { kind: "updated", project: rows[0] };
      const latest = await findProject(id);
      if (!latest) return { kind: "missing" };
      if (latest.payment?.status === "paid" && latest.payment?.whop_payment_id === payment.whop_payment_id) {
        return { kind: "duplicate", project: latest };
      }
      if (latest.payment?.status === "paid") return { kind: "already-paid", project: latest };
      return { kind: "missing", project: latest };
    } catch (err) {
      console.error("[store] recordWhopPayment:", err?.message || String(err));
      throw err;
    }
  };
}

export const recordWhopPayment = createWhopPaymentRecorder({ getSql: db, findProject: getProjectById });

// ── Feedback ──────────────────────────────────────────────────────────────────
export async function saveFeedback(id, feedback) {
  try {
    const rows = await db()`
      UPDATE projects
      SET feedback = ${json({
        ...feedback,
        submitted_at: feedback.submitted_at || new Date().toISOString(),
      })}::jsonb,
      updated_at = CURRENT_TIMESTAMP
      WHERE id = ${id}
      RETURNING *
    `;
    return rows[0] || null;
  } catch (err) {
    console.error("[store] saveFeedback:", err);
    return null;
  }
}

// ── Chat Messages ─────────────────────────────────────────────────────────────
export async function saveMessage(id, message) {
  const project = await getProjectById(id);
  if (!project) return null;

  const messages = [...(project.messages || []), message];

  try {
    const rows = await db()`
      UPDATE projects
      SET messages = ${json(messages)}::jsonb,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ${id}
      RETURNING *
    `;
    return rows[0] || null;
  } catch (err) {
    console.error("[store] saveMessage:", err);
    return null;
  }
}

export async function getMessages(id) {
  const project = await getProjectById(id);
  return project?.messages || [];
}

export async function markMessageRead(id, msgId) {
  const project = await getProjectById(id);
  if (!project) return null;

  const messages = (project.messages || []).map((m) =>
    m.id === msgId ? { ...m, read: true } : m
  );

  try {
    const rows = await db()`
      UPDATE projects
      SET messages = ${json(messages)}::jsonb,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ${id}
      RETURNING *
    `;
    return rows[0] || null;
  } catch (err) {
    console.error("[store] markMessageRead:", err);
    return null;
  }
}

export async function markAllMessagesRead(id) {
  const project = await getProjectById(id);
  if (!project) return null;

  const messages = (project.messages || []).map((m) => ({ ...m, read: true }));

  try {
    const rows = await db()`
      UPDATE projects
      SET messages = ${json(messages)}::jsonb,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ${id}
      RETURNING *
    `;
    return rows[0] || null;
  } catch (err) {
    console.error("[store] markAllMessagesRead:", err);
    return null;
  }
}

// ── Analytics helpers ─────────────────────────────────────────────────────────
export async function getStats() {
  const projects = (await getProjects()).filter((project) => project.is_test !== true);
  const accounts = await getAccounts();

  return {
    totalProjects: projects.length,
    totalClients: accounts.length,
    byStatus: {
      active: projects.filter((p) => p.status === "active").length,
      "in-analysis": projects.filter((p) => p.status === "in-analysis").length,
      "pending-delivery": projects.filter((p) => p.status === "pending-delivery").length,
      completed: projects.filter((p) => p.status === "completed").length,
      cancelled: projects.filter((p) => p.status === "cancelled").length,
    },
    pendingPayments: projects.filter((p) => p.payment?.status === "pending").length,
    confirmedPayments: projects.filter((p) => p.payment?.status === "paid").length,
    totalRevenue: projects
      .filter((p) => p.payment?.status === "paid")
      .reduce((sum, p) => sum + (parseFloat(p.payment?.amount) || 0), 0),
    avgRating: (() => {
      const rated = projects.filter((p) => p.feedback?.rating);
      if (!rated.length) return null;
      return (
        rated.reduce((s, p) => s + Number(p.feedback.rating), 0) / rated.length
      ).toFixed(1);
    })(),
  };
}


// ── Streak checker data ───────────────────────────────────────────────────────
export async function getStreakAppsByEmail(email) {
  await ensureStreakSchema();
  const apps = await db()`
    SELECT id, name, test_start_date, reminder_opt_in, discord_reminder_opt_in, reminder_timezone, created_at, updated_at
    FROM streak_apps
    WHERE LOWER(email) = LOWER(${email})
    ORDER BY created_at DESC
  `;
  if (!apps.length) return [];
  const ids = apps.map((app) => app.id);
  const logs = await db()`
    SELECT app_id, log_date, tester_count
    FROM streak_logs
    WHERE app_id = ANY(${ids}::bigint[])
    ORDER BY log_date ASC
  `;
  return apps.map((app) => ({
    id: String(app.id), name: app.name, testStartDate: app.test_start_date,
    reminderOptIn: Boolean(app.reminder_opt_in), discordReminderOptIn: Boolean(app.discord_reminder_opt_in),
    reminderTimezone: app.reminder_timezone || "UTC", createdAt: app.created_at, updatedAt: app.updated_at,
    logs: logs.filter((log) => String(log.app_id) === String(app.id)).map((log) => ({
      logDate: log.log_date, testerCount: Number(log.tester_count),
    })),
  }));
}

export async function createStreakApp({ email, name, testStartDate, reminderOptIn = false, reminderTimezone = "UTC" }) {
  await ensureStreakSchema();
  const rows = await db()`
    INSERT INTO streak_apps (email, name, test_start_date, reminder_opt_in, reminder_timezone)
    VALUES (${email}, ${name}, ${testStartDate}::date, ${Boolean(reminderOptIn)}, ${reminderTimezone})
    RETURNING id, name, test_start_date, reminder_opt_in, discord_reminder_opt_in, reminder_timezone, created_at, updated_at
  `;
  return { ...rows[0], id: String(rows[0].id), testStartDate: rows[0].test_start_date, reminderOptIn: Boolean(rows[0].reminder_opt_in), discordReminderOptIn: Boolean(rows[0].discord_reminder_opt_in), reminderTimezone: rows[0].reminder_timezone || "UTC", logs: [] };
}

export async function saveStreakLog({ email, appId, logDate, testerCount }) {
  await ensureStreakSchema();
  const count = Math.max(0, Math.min(100000, Math.round(Number(testerCount))));
  const rows = await db()`
    INSERT INTO streak_logs (app_id, log_date, tester_count)
    SELECT id, ${logDate}::date, ${count}
    FROM streak_apps
    WHERE id = ${appId}::bigint AND LOWER(email) = LOWER(${email})
    ON CONFLICT (app_id, log_date) DO UPDATE SET tester_count = EXCLUDED.tester_count
    RETURNING app_id, log_date, tester_count
  `;
  return rows[0] ? { logDate: rows[0].log_date, testerCount: Number(rows[0].tester_count) } : null;
}

export async function updateStreakReminder({ email, appId, channel = "email", optIn, reminderTimezone = "UTC" }) {
  await ensureStreakSchema();
  const rows = channel === "discord"
    ? await db()`UPDATE streak_apps SET discord_reminder_opt_in = ${Boolean(optIn)}, reminder_timezone = ${reminderTimezone}, updated_at = CURRENT_TIMESTAMP WHERE id = ${appId}::bigint AND LOWER(email) = LOWER(${email}) RETURNING id, discord_reminder_opt_in`
    : await db()`UPDATE streak_apps SET reminder_opt_in = ${Boolean(optIn)}, reminder_timezone = ${reminderTimezone}, updated_at = CURRENT_TIMESTAMP WHERE id = ${appId}::bigint AND LOWER(email) = LOWER(${email}) RETURNING id, reminder_opt_in`;
  return rows[0] ? { id: String(rows[0].id), reminderOptIn: Boolean(channel === "discord" ? rows[0].discord_reminder_opt_in : rows[0].reminder_opt_in), channel } : null;
}

export async function getStreakReminderTargets() {
  await ensureStreakSchema();
  const rows = await db()`
    SELECT sa.id, sa.email, sa.name, sa.reminder_opt_in, sa.discord_reminder_opt_in, sa.reminder_timezone,
      account.discord_user_id, COALESCE(latest.tester_count, 0) AS latest_tester_count
    FROM streak_apps sa
    LEFT JOIN accounts account ON LOWER(account.email) = LOWER(sa.email)
    LEFT JOIN LATERAL (
      SELECT tester_count FROM streak_logs WHERE app_id = sa.id ORDER BY log_date DESC LIMIT 1
    ) latest ON TRUE
    WHERE sa.reminder_opt_in = TRUE OR sa.discord_reminder_opt_in = TRUE
  `;
  return rows.map((row) => ({
    appId: String(row.id), email: row.email, name: row.name,
    emailReminder: Boolean(row.reminder_opt_in), discordReminder: Boolean(row.discord_reminder_opt_in),
    reminderTimezone: row.reminder_timezone || "UTC", discordUserId: row.discord_user_id || null,
    latestTesterCount: Number(row.latest_tester_count || 0),
  }));
}

export async function claimStreakReminderDelivery({ appId, reminderDate, channel }) {
  await ensureStreakSchema();
  const rows = await db()`
    INSERT INTO streak_reminder_deliveries (app_id, reminder_date, channel, status)
    VALUES (${appId}::bigint, ${reminderDate}::date, ${channel}, 'pending')
    ON CONFLICT (app_id, reminder_date, channel) DO UPDATE
      SET status = 'pending', updated_at = CURRENT_TIMESTAMP
      WHERE streak_reminder_deliveries.status = 'failed'
        OR (streak_reminder_deliveries.status = 'pending' AND streak_reminder_deliveries.updated_at < CURRENT_TIMESTAMP - INTERVAL '20 minutes')
    RETURNING app_id
  `;
  return rows.length > 0;
}

export async function finishStreakReminderDelivery({ appId, reminderDate, channel, sent }) {
  await ensureStreakSchema();
  await db()`
    UPDATE streak_reminder_deliveries SET status = ${sent ? "sent" : "failed"}, updated_at = CURRENT_TIMESTAMP
    WHERE app_id = ${appId}::bigint AND reminder_date = ${reminderDate}::date AND channel = ${channel}
  `;
}

// Additive database accessor for the feature-flagged setter program.
export function getDatabase() { return db(); }

// ── Standard project testing foundation ──────────────────────────────────────
let projectTestingSchemaPromise;
export async function ensureProjectTestingSchema() {
  if (!projectTestingSchemaPromise) {
    projectTestingSchemaPromise = (async () => {
      const definitions = {
        platform: "TEXT NOT NULL DEFAULT 'android'", tier: "TEXT NOT NULL DEFAULT 'starter'", app_name: "TEXT", package_id: "TEXT", bundle_id: "TEXT", test_track: "TEXT", test_start_date: "DATE", test_started_at: "TIMESTAMPTZ", test_restart_reason: "TEXT", test_timezone: "TEXT NOT NULL DEFAULT 'UTC'", test_length_days: "INTEGER NOT NULL DEFAULT 14", test_status: "TEXT NOT NULL DEFAULT 'onboarding'", target_testers: "INTEGER NOT NULL DEFAULT 12", report_url: "TEXT", payment_flag: "TEXT NOT NULL DEFAULT 'none'", is_test: "BOOLEAN NOT NULL DEFAULT FALSE",
      };
      for (const [column, definition] of Object.entries(definitions)) {
        if (!/^[a-z_]+$/.test(column)) throw new Error("Invalid project test column");
        await db().query(`ALTER TABLE projects ADD COLUMN IF NOT EXISTS ${column} ${definition}`);
      }
      await db()`UPDATE projects SET platform='android' WHERE platform IS NULL OR platform NOT IN ('android','ios')`;
      await db()`UPDATE projects SET test_status='onboarding' WHERE test_status IS NULL OR test_status NOT IN ('onboarding','recruiting','ready_to_start','testing','at_risk','report_ready','complete')`;
      await db()`DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname='projects_test_status_check') THEN ALTER TABLE projects DROP CONSTRAINT projects_test_status_check; END IF; ALTER TABLE projects ADD CONSTRAINT projects_test_status_check CHECK (test_status IN ('onboarding','recruiting','ready_to_start','testing','at_risk','report_ready','complete')); EXCEPTION WHEN duplicate_object THEN NULL; END $$`;
      await db()`CREATE TABLE IF NOT EXISTS project_testers (id BIGSERIAL PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, handle TEXT NOT NULL CHECK (char_length(handle) BETWEEN 1 AND 80), discord_handle TEXT CHECK (discord_handle IS NULL OR char_length(discord_handle)<=80), status TEXT NOT NULL DEFAULT 'opted_in' CHECK (status IN ('opted_in','dropped','replaced')), added_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP, dropped_at TIMESTAMPTZ, replaced_by_id BIGINT REFERENCES project_testers(id) ON DELETE SET NULL)`;
      await db()`CREATE INDEX IF NOT EXISTS project_testers_project_idx ON project_testers(project_id,status)`;
      await db()`CREATE TABLE IF NOT EXISTS project_daily_counts (project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, date DATE NOT NULL, opted_in_count INTEGER NOT NULL CHECK (opted_in_count BETWEEN 0 AND 500), note TEXT CHECK (note IS NULL OR char_length(note)<=1000), recorded_by TEXT NOT NULL, PRIMARY KEY(project_id,date))`;
      await db()`CREATE TABLE IF NOT EXISTS project_events (id BIGSERIAL PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, type TEXT NOT NULL, actor TEXT NOT NULL, summary TEXT NOT NULL CHECK (char_length(summary) BETWEEN 1 AND 2000), visible_to_client BOOLEAN NOT NULL DEFAULT FALSE, created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP)`;
      await db()`CREATE INDEX IF NOT EXISTS project_events_project_idx ON project_events(project_id,created_at DESC)`;
      await db()`CREATE TABLE IF NOT EXISTS project_report_items (id BIGSERIAL PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, key TEXT NOT NULL, label TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','in_progress','pass','info')), value TEXT, visible_to_client BOOLEAN NOT NULL DEFAULT TRUE, sort INTEGER NOT NULL DEFAULT 0, UNIQUE(project_id,key))`;
      await db()`CREATE INDEX IF NOT EXISTS project_report_items_project_idx ON project_report_items(project_id,sort)`;
      await db()`INSERT INTO project_report_items(project_id,key,label,status,sort) SELECT p.id,v.key,v.label,'pending',v.sort FROM projects p CROSS JOIN (VALUES ('tester_participation','Tester Participation',1),('basic_completion_report','Basic Completion Report',2),('ux_friction_review','UX Friction Review',3),('bug_discovery','Bug Discovery',4),('device_compatibility','Device Compatibility',5),('regression_testing','Regression Testing',6),('launch_readiness','Launch Readiness',7)) v(key,label,sort) WHERE (p.tier='starter' AND v.key IN ('tester_participation','basic_completion_report')) OR (p.tier='intelligence' AND v.key IN ('tester_participation','basic_completion_report','ux_friction_review','bug_discovery')) OR (p.tier='assurance') ON CONFLICT(project_id,key) DO NOTHING`;
      await db()`CREATE TABLE IF NOT EXISTS project_testing_schema_versions (version TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP)`;
      await db()`CREATE TABLE IF NOT EXISTS whop_unmatched_payments (payment_id TEXT PRIMARY KEY, event_id TEXT NOT NULL, payment JSONB NOT NULL, received_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP, attached_project_id TEXT REFERENCES projects(id) ON DELETE SET NULL, attached_at TIMESTAMPTZ, attached_by TEXT)`;
      const firstBackfill = await db().query(`INSERT INTO project_testing_schema_versions(version) VALUES ('002_project_testing') ON CONFLICT DO NOTHING RETURNING version`);
      if (firstBackfill.length) {
        await db()`UPDATE projects SET tier=CASE WHEN LOWER(COALESCE(service,'')) LIKE '%assurance%' THEN 'assurance' WHEN LOWER(COALESCE(service,'')) LIKE '%intelligence%' THEN 'intelligence' ELSE 'starter' END`;
        await db()`UPDATE projects SET target_testers=CASE tier WHEN 'assurance' THEN 30 WHEN 'intelligence' THEN 20 ELSE 12 END`;
      }
      await db()`INSERT INTO project_testing_schema_versions(version) VALUES ('004_client_portal_redesign') ON CONFLICT DO NOTHING`;
    })().catch((error) => { projectTestingSchemaPromise = null; throw error; });
  }
  return projectTestingSchemaPromise;
}

export async function getProjectTestingSchemaStatus() {
  await ensureProjectTestingSchema();
  const rows = await db()`SELECT version, applied_at FROM project_testing_schema_versions ORDER BY version`;
  return { applied: rows, required: ["002_project_testing", "004_client_portal_redesign"], tables: ["project_testers", "project_daily_counts", "project_events", "project_report_items", "whop_unmatched_payments"] };
}
export async function saveUnmatchedWhopPayment(paymentId, eventId, payment) {
  await ensureProjectTestingSchema();
  await db()`INSERT INTO whop_unmatched_payments(payment_id,event_id,payment) VALUES(${paymentId},${eventId},${json(payment)}::jsonb) ON CONFLICT(payment_id) DO UPDATE SET event_id=EXCLUDED.event_id,payment=EXCLUDED.payment`;
}
export async function listUnmatchedWhopPayments() {
  await ensureProjectTestingSchema();
  return db()`SELECT payment_id,event_id,payment,received_at FROM whop_unmatched_payments WHERE attached_project_id IS NULL ORDER BY received_at DESC LIMIT 200`;
}
export async function attachUnmatchedWhopPayment(paymentId, projectId, actor) {
  await ensureProjectTestingSchema();
  const rows=await db()`UPDATE whop_unmatched_payments SET attached_project_id=${projectId},attached_at=CURRENT_TIMESTAMP,attached_by=${actor} WHERE payment_id=${paymentId} AND attached_project_id IS NULL RETURNING payment`;
  return rows[0]?.payment || null;
}
export async function deleteTestProject(projectId) {
  await ensureProjectTestingSchema();
  const rows=await db()`DELETE FROM projects WHERE id=${projectId} AND is_test=TRUE RETURNING id`;
  return rows[0] || null;
}
export async function getProjectTestData(projectId, clientVisibleOnly = false) {
  await ensureProjectTestingSchema();
  const [testers, counts, events, reportItems] = await Promise.all([
    clientVisibleOnly ? Promise.resolve([]) : db()`SELECT id,project_id,handle,discord_handle,status,added_at,dropped_at,replaced_by_id FROM project_testers WHERE project_id=${projectId} ORDER BY added_at ASC`,
    db()`SELECT project_id,date::text AS date,opted_in_count AS "optedInCount",note,recorded_by AS "recordedBy" FROM project_daily_counts WHERE project_id=${projectId} ORDER BY date ASC`,
    clientVisibleOnly ? db()`SELECT id,project_id,type,actor,summary,visible_to_client,created_at FROM project_events WHERE project_id=${projectId} AND visible_to_client=true ORDER BY created_at DESC LIMIT 200` : db()`SELECT id,project_id,type,actor,summary,visible_to_client,created_at FROM project_events WHERE project_id=${projectId} ORDER BY created_at DESC LIMIT 200`,
    clientVisibleOnly ? db()`SELECT id,project_id,key,label,status,value,visible_to_client,sort FROM project_report_items WHERE project_id=${projectId} AND visible_to_client=true ORDER BY sort,id` : db()`SELECT id,project_id,key,label,status,value,visible_to_client,sort FROM project_report_items WHERE project_id=${projectId} ORDER BY sort,id`,
  ]);
  return { testers, counts, events, reportItems };
}

export async function addProjectTester(projectId, { handle, discordHandle = null }) {
  await ensureProjectTestingSchema();
  const rows = await db()`INSERT INTO project_testers(project_id,handle,discord_handle) VALUES(${projectId},${handle},${discordHandle}) RETURNING *`;
  return rows[0] || null;
}
export async function changeProjectTester(projectId, testerId, status, replacedById = null) {
  await ensureProjectTestingSchema();
  const rows = await db()`UPDATE project_testers SET status=${status}, dropped_at=CASE WHEN ${status}='dropped' THEN CURRENT_TIMESTAMP ELSE dropped_at END, replaced_by_id=COALESCE(${replacedById}::bigint,replaced_by_id) WHERE project_id=${projectId} AND id=${testerId} RETURNING *`;
  return rows[0] || null;
}
export async function saveProjectDailyCount(projectId, date, count, note, actor) {
  await ensureProjectTestingSchema();
  const rows = await db()`INSERT INTO project_daily_counts(project_id,date,opted_in_count,note,recorded_by) VALUES(${projectId},${date},${count},${note},${actor}) ON CONFLICT(project_id,date) DO UPDATE SET opted_in_count=EXCLUDED.opted_in_count,note=EXCLUDED.note,recorded_by=EXCLUDED.recorded_by RETURNING project_id,date::text AS date,opted_in_count AS "optedInCount",note,recorded_by AS "recordedBy"`;
  return rows[0] || null;
}
export async function addProjectEvent(projectId, { type, actor, summary, visibleToClient = false }) {
  await ensureProjectTestingSchema();
  const rows = await db()`INSERT INTO project_events(project_id,type,actor,summary,visible_to_client) VALUES(${projectId},${type},${actor},${summary},${visibleToClient}) RETURNING *`;
  return rows[0] || null;
}
export async function updateProjectTestingFields(projectId, fields) {
  await ensureProjectTestingSchema();
  const columns = ["platform","tier","app_name","package_id","bundle_id","test_track","test_start_date","test_started_at","test_restart_reason","test_timezone","test_length_days","test_status","target_testers","report_url","payment_flag","is_test"];
  const values = columns.map((key) => fields[key] ?? null);
  const rows = await db()`UPDATE projects SET platform=COALESCE(${values[0]},platform),tier=COALESCE(${values[1]},tier),app_name=COALESCE(${values[2]},app_name),package_id=COALESCE(${values[3]},package_id),bundle_id=COALESCE(${values[4]},bundle_id),test_track=COALESCE(${values[5]},test_track),test_start_date=COALESCE(NULLIF(${values[6]}, '')::date,test_start_date),test_started_at=COALESCE(NULLIF(${values[7]}, '')::timestamptz,test_started_at),test_restart_reason=COALESCE(${values[8]},test_restart_reason),test_timezone=COALESCE(${values[9]},test_timezone),test_length_days=COALESCE(${values[10]}::integer,test_length_days),test_status=COALESCE(${values[11]},test_status),target_testers=COALESCE(${values[12]}::integer,target_testers),report_url=COALESCE(${values[13]},report_url),payment_flag=COALESCE(${values[14]},payment_flag),is_test=COALESCE(${values[15]}::boolean,is_test),updated_at=CURRENT_TIMESTAMP WHERE id=${projectId} RETURNING *`;
  return rows[0] || null;
}
export async function setProjectTestStatus(projectId, status) {
  await ensureProjectTestingSchema();
  const rows = await db()`UPDATE projects SET test_status=${status},updated_at=CURRENT_TIMESTAMP WHERE id=${projectId} RETURNING *`;
  return rows[0] || null;
}
