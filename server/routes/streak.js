import { Router } from "express";
import {
  checkRateLimit,
  createStreakApp,
  getStreakAppsByEmail,
  saveStreakLog,
  updateStreakReminder,
  validateSession,
} from "../store.js";

const router = Router();
export const STREAK_API_PREFIX = "/api/streak";
export const STREAK_APPS_ROUTE = "/apps";
const usageEvents = new Map();

function getToken(req) {
  const auth = req.headers.authorization || "";
  return auth.startsWith("Bearer ") ? auth.slice(7) : null;
}

async function userFromRequest(req) {
  return validateSession(getToken(req));
}

function clientKey(req) {
  return String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "anonymous").split(",")[0].trim();
}

function validDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || ""));
}

function validTimezone(value) {
  const timezone = String(value || "UTC").trim().slice(0, 80);
  try { new Intl.DateTimeFormat("en-US", { timeZone: timezone }); return timezone; }
  catch { return "UTC"; }
}

function safeEvent(name) {
  const now = Date.now();
  const existing = usageEvents.get(name) || { count: 0, resetAt: now + 86400000 };
  if (now > existing.resetAt) { existing.count = 0; existing.resetAt = now + 86400000; }
  existing.count += 1;
  usageEvents.set(name, existing);
}

router.post("/calculate", (req, res) => {
  const key = `streak:${clientKey(req)}`;
  if (!checkRateLimit(key)) return res.status(429).json({ ok: false, error: "Please wait a minute before trying again." });
  safeEvent("calculate");
  return res.json({ ok: true });
});

router.use(async (req, res, next) => {
  const user = await userFromRequest(req);
  if (!user) return res.status(401).json({ ok: false, error: "Login required for My Tests." });
  req.streakUser = user;
  next();
});

router.get("/profile", (req, res) => {
  const user = req.streakUser;
  return res.json({ ok: true, profile: {
    name: user.name || "", email: user.email || "",
    discord: user.discordUserId ? { connected: true, id: user.discordUserId, username: user.discordUsername || null } : { connected: false },
    reminders: { emailAvailable: Boolean(process.env.RESEND_API_KEY), discordAvailable: Boolean(process.env.DISCORD_BOT_TOKEN) },
  }});
});

router.get("/apps", async (req, res) => {
  try { return res.json({ ok: true, apps: await getStreakAppsByEmail(req.streakUser.email) }); }
  catch (error) { console.error("[streak/apps] get failed", { reason: error.message }); return res.status(500).json({ ok: false, error: "Could not load saved apps." }); }
});

router.post(STREAK_APPS_ROUTE, async (req, res) => {
  const name = String(req.body?.name || "").trim().slice(0, 120);
  const testStartDate = String(req.body?.testStartDate || "");
  if (!name || !validDate(testStartDate)) return res.status(400).json({ ok: false, error: "Add an app name and a valid test start date." });
  try { return res.status(201).json({ ok: true, app: await createStreakApp({ email: req.streakUser.email, name, testStartDate, reminderOptIn: req.body?.reminderOptIn === true, reminderTimezone: validTimezone(req.body?.reminderTimezone) }) }); }
  catch (error) { console.error("[streak/apps] create failed", { reason: error.message }); return res.status(500).json({ ok: false, error: "Could not save this app." }); }
});

router.post("/apps/:id/logs", async (req, res) => {
  const logDate = String(req.body?.logDate || "");
  const testerCount = Number(req.body?.testerCount);
  if (!validDate(logDate) || !Number.isFinite(testerCount) || testerCount < 0) return res.status(400).json({ ok: false, error: "Add a valid date and tester count." });
  try {
    const log = await saveStreakLog({ email: req.streakUser.email, appId: req.params.id, logDate, testerCount });
    if (!log) return res.status(404).json({ ok: false, error: "Saved app not found." });
    return res.json({ ok: true, log });
  } catch (error) { console.error("[streak/logs] save failed", { reason: error.message }); return res.status(500).json({ ok: false, error: "Could not save this count." }); }
});

router.post("/apps/:id/reminder", async (req, res) => {
  const channel = req.body?.channel === "discord" ? "discord" : req.body?.channel === "email" || !req.body?.channel ? "email" : null;
  if (!channel) return res.status(400).json({ ok: false, error: "Choose email or Discord reminders." });
  if (channel === "discord" && !req.streakUser.discordUserId) return res.status(400).json({ ok: false, error: "Connect Discord before enabling Discord reminders." });
  if (channel === "discord" && !process.env.DISCORD_BOT_TOKEN) return res.status(503).json({ ok: false, error: "Daily Discord reminders are not configured yet." });
  if (channel === "email" && !process.env.RESEND_API_KEY) return res.status(503).json({ ok: false, error: "Daily email reminders are not configured yet." });
  try {
    const result = await updateStreakReminder({ email: req.streakUser.email, appId: req.params.id, channel, optIn: req.body?.optIn === true, reminderTimezone: validTimezone(req.body?.reminderTimezone) });
    if (!result) return res.status(404).json({ ok: false, error: "Saved app not found." });
    return res.json({ ok: true, ...result, channel });
  } catch (error) { console.error("[streak/reminder] update failed", { reason: error.message }); return res.status(500).json({ ok: false, error: "Could not update reminders." }); }
});

export default router;
