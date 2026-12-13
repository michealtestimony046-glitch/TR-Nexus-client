import { Router } from "express";
import crypto from "crypto";
import {
  findAccount, createAccount, hashPassword, updatePasswordHash,
  createSession, createVerifyPending, createResetPending, consumePending,
  checkRateLimit,
  updateDiscordIdentity, clearDiscordIdentity, validateSession,
  saveAccountReferralCodeOnce, getDatabase,
} from "../store.js";
import { createSetterSchemaEnsurer, setterDiscordMismatch } from "../setter-program.js";
import { sendVerificationEmail, sendResetEmail } from "../email.js";
import passportInstance from "../passport.js";
import { normalizeReferralCode } from "../referral.js";
import { safeInternalReturnPath } from "../safe-return-path.js";

const router = Router();

const FRONTEND_URL = (process.env.FRONTEND_URL || "").trim().replace(/\/$/, "");
const FRONTEND_BASE = FRONTEND_URL || "http://localhost:5173";
const ensureSetterSchema = createSetterSchemaEnsurer(getDatabase);

export function safeOAuthReturnPath(value) {
  return safeInternalReturnPath(value, FRONTEND_BASE);
}

function encodeOAuthReturnPath(value) {
  return Buffer.from(JSON.stringify({ returnPath: safeOAuthReturnPath(value) })).toString("base64url");
}

function decodeOAuthReturnPath(value) {
  try { return safeOAuthReturnPath(JSON.parse(Buffer.from(String(value || ""), "base64url").toString("utf8")).returnPath); }
  catch { return "/portal"; }
}

function oauthLoginRedirect(returnPath, error) {
  const target = new URL("/login", FRONTEND_BASE);
  target.searchParams.set("next", safeOAuthReturnPath(returnPath));
  if (error) target.searchParams.set("error", error);
  return target.toString();
}

function genCode() { return String(Math.floor(100000 + Math.random() * 900000)); }
function bearer(req) { const value = req.headers.authorization || ""; return value.startsWith("Bearer ") ? value.slice(7) : String(req.query.token || ""); }

// ── POST /api/auth/signup ─────────────────────────────────────────────────────
router.post("/signup", async (req, res) => {
  try {
    const { name, email, password, referralCode } = req.body;

    if (!name || !email || !password) {
      return res.json({ ok: false, error: "All fields are required." });
    }
    if (password.length < 8) {
      return res.json({ ok: false, error: "Password must be at least 8 characters." });
    }
    if (!checkRateLimit(`signup:${email.toLowerCase()}`)) {
      return res.json({ ok: false, error: "Too many attempts. Please wait a minute." });
    }
    if (await findAccount(email)) {
      return res.json({ ok: false, error: "An account with this email already exists." });
    }

    const code = genCode();

    await createVerifyPending({
      name, email, passwordHash: hashPassword(password), code,
      referralCode: normalizeReferralCode(referralCode),
    });

    console.log("[signup] Sending verification code");

    try {
      await sendVerificationEmail(email, code);
      console.log("[signup] Verification email sent successfully.");
    } catch (err) {
      console.error("[signup] Email send failed:", err);
      return res.json({ ok: false, error: "Unable to send verification email." });
    }

    return res.json({ ok: true, message: "Verification code sent." });

  } catch (err) {
    console.error("[signup]", err);
    return res.json({ ok: false, error: "Signup failed." });
  }
});

// ── POST /api/auth/verify ─────────────────────────────────────────────────────
router.post("/verify", async (req, res) => {
  try {
    const { email, code } = req.body;

    if (!email || !code) {
      return res.json({ ok: false, error: "Email and verification code are required." });
    }
    if (!checkRateLimit(`verify:${email.toLowerCase()}`)) {
      return res.json({ ok: false, error: "Too many attempts. Please wait a minute." });
    }

    const pending = await consumePending("verify", email, code.trim());
    if (!pending) {
      return res.json({ ok: false, error: "Incorrect or expired verification code." });
    }

    await createAccount({
      name: pending.name,
      email: pending.email,
      passwordHash: pending.passwordHash,
      referralCode: pending.referralCode,
    });

    const { token, expiresAt } = await createSession(pending.email);

    return res.json({
      ok: true,
      session: { name: pending.name, email: pending.email, token, expiresAt },
    });

  } catch (err) {
    console.error("[verify]", err);
    return res.json({ ok: false, error: "Verification failed." });
  }
});

// ── POST /api/auth/login ──────────────────────────────────────────────────────
router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.json({ ok: false, error: "Email and password are required." });
    if (!checkRateLimit(`login:${email.toLowerCase()}`)) {
      return res.json({ ok: false, error: "Too many login attempts. Please wait a minute." });
    }
    const account = await findAccount(email);
    if (!account) return res.json({ ok: false, error: "No operational account found for this email." });
    if (!account.verified) return res.json({ ok: false, error: "Account not verified. Please complete email verification." });
    if (account.password_hash !== hashPassword(password)) return res.json({ ok: false, error: "Incorrect password." });

    const { token, expiresAt } = await createSession(account.email);
    return res.json({ ok: true, session: { name: account.name, email: account.email, token, expiresAt } });
  } catch (err) {
    console.error("[login]", err.message);
    return res.json({ ok: false, error: "Login failed." });
  }
});

router.post("/referral", async (req, res) => {
  try {
    const user = await validateSession(bearer(req));
    if (!user) return res.status(401).json({ ok: false, error: "Unauthorized." });
    const referralCode = normalizeReferralCode(req.body?.referralCode);
    if (referralCode) await saveAccountReferralCodeOnce(user.email, referralCode);
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ ok: false, error: "Unable to save referral attribution." });
  }
});

// ── POST /api/auth/forgot ─────────────────────────────────────────────────────
router.post("/forgot", async (req, res) => {
  try {
    const { email } = req.body;

    if (!email) return res.json({ ok: false, error: "Email is required." });
    if (!checkRateLimit(`forgot:${email.toLowerCase()}`)) {
      return res.json({ ok: false, error: "Too many attempts. Please wait a minute." });
    }

    const account = await findAccount(email);
    if (!account) {
      return res.json({ ok: false, error: "No operational account found for this email." });
    }

    const code = genCode();
    await createResetPending({ email, code });

    try {
      await sendResetEmail(email, code);
      console.log("[forgot] Password reset email sent");
    } catch (err) {
      console.error("[forgot] Failed sending reset email");
      console.error(err);
      return res.json({ ok: false, error: "Unable to send password reset email." });
    }

    return res.json({ ok: true, message: "Password reset code sent." });

  } catch (err) {
    console.error("[forgot]", err);
    return res.json({ ok: false, error: "Something went wrong. Please try again." });
  }
});

// ── POST /api/auth/reset ──────────────────────────────────────────────────────
router.post("/reset", async (req, res) => {
  try {
    const { email, code, newPassword } = req.body;

    if (!email || !code || !newPassword) {
      return res.json({ ok: false, error: "Email, verification code and new password are required." });
    }
    if (newPassword.length < 8) {
      return res.json({ ok: false, error: "Password must be at least 8 characters." });
    }
    if (!checkRateLimit(`reset:${email.toLowerCase()}`)) {
      return res.json({ ok: false, error: "Too many attempts. Please wait a minute." });
    }

    const account = await findAccount(email);
    if (!account) return res.json({ ok: false, error: "No account found for this email." });

    const pending = await consumePending("reset", email, code.trim());
    if (!pending) return res.json({ ok: false, error: "Invalid or expired reset code." });

    await updatePasswordHash(email, hashPassword(newPassword));
    console.log("[reset] Password successfully changed");

    return res.json({ ok: true });

  } catch (err) {
    console.error("[reset]", err);
    return res.json({ ok: false, error: "Password reset failed." });
  }
});

// ── GitHub OAuth ──────────────────────────────────────────────────────────────
router.get("/github", (req, res, next) => {
  const returnPath = safeOAuthReturnPath(req.query.return_to);
  if (!process.env.GITHUB_CLIENT_ID || !process.env.GITHUB_CLIENT_SECRET) return res.redirect(oauthLoginRedirect(returnPath, "GitHub OAuth not configured"));
  const state = encodeOAuthReturnPath(returnPath);
  console.info("[ticket/link]", { event: "oauth_start", provider: "github", ticketParamCaptured: new URL(returnPath, FRONTEND_BASE).searchParams.has("ticket") ? "yes" : "no" });
  return passportInstance.authenticate("github", { scope: ["user:email"], state })(req, res, next);
});

router.get("/github/callback", (req, res, next) => {
  const returnPath = decodeOAuthReturnPath(req.query.state);
  return passportInstance.authenticate("github", {
    failureRedirect: oauthLoginRedirect(returnPath, "github_oauth_failed"),
  })(req, res, next);
}, (req, res) => {
  const returnPath = decodeOAuthReturnPath(req.query.state);
  createSession(req.user.email)
    .then(({ token, expiresAt }) => {
      const params = new URLSearchParams({ token, name: req.user.name, email: req.user.email, expiresAt: String(expiresAt), return_to: returnPath });
      console.info("[ticket/link]", { event: "oauth_callback", provider: "github", ticketParamCaptured: new URL(returnPath, FRONTEND_BASE).searchParams.has("ticket") ? "yes" : "no" });
      res.redirect(`${FRONTEND_BASE}/auth/callback?${params}`);
    })
    .catch((err) => {
      console.error("[github/callback]", err.message);
      res.redirect(oauthLoginRedirect(returnPath, "session_failed"));
    });
});

// ── Google OAuth ──────────────────────────────────────────────────────────────
router.get("/google", (req, res, next) => {
  const returnPath = safeOAuthReturnPath(req.query.return_to);
  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) return res.redirect(oauthLoginRedirect(returnPath, "Google OAuth not configured"));
  const state = encodeOAuthReturnPath(returnPath);
  console.info("[ticket/link]", { event: "oauth_start", provider: "google", ticketParamCaptured: new URL(returnPath, FRONTEND_BASE).searchParams.has("ticket") ? "yes" : "no" });
  return passportInstance.authenticate("google", { scope: ["profile", "email"], state })(req, res, next);
});

router.get("/google/callback", (req, res, next) => {
  const returnPath = decodeOAuthReturnPath(req.query.state);
  return passportInstance.authenticate("google", {
    failureRedirect: oauthLoginRedirect(returnPath, "google_oauth_failed"),
  })(req, res, next);
}, (req, res) => {
  const returnPath = decodeOAuthReturnPath(req.query.state);
  createSession(req.user.email)
    .then(({ token, expiresAt }) => {
      const params = new URLSearchParams({ token, name: req.user.name, email: req.user.email, expiresAt: String(expiresAt), return_to: returnPath });
      console.info("[ticket/link]", { event: "oauth_callback", provider: "google", ticketParamCaptured: new URL(returnPath, FRONTEND_BASE).searchParams.has("ticket") ? "yes" : "no" });
      res.redirect(`${FRONTEND_BASE}/auth/callback?${params}`);
    })
    .catch((err) => {
      console.error("[google/callback]", err.message);
      res.redirect(oauthLoginRedirect(returnPath, "session_failed"));
    });
});


// ── Discord OAuth2 linking (identify scope only) ─────────────────────────────
const DISCORD_STATE_TTL_SECONDS = 10 * 60;

function discordStateSecret() {
  return process.env.DISCORD_STATE_SECRET || process.env.SESSION_SECRET || "";
}

function base64Url(value) {
  return Buffer.from(value).toString("base64url");
}

function fromBase64Url(value) {
  return Buffer.from(String(value), "base64url").toString("utf8");
}

export function signDiscordState(payload) {
  const secret = discordStateSecret();
  if (!secret) throw new Error("secret_missing");
  const encoded = base64Url(JSON.stringify(payload));
  const signature = crypto.createHmac("sha256", secret).update(encoded).digest("base64url");
  return `${encoded}.${signature}`;
}

export function verifyDiscordState(token) {
  const raw = String(token || "");
  if (!raw) throw new Error("missing_token");
  const parts = raw.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) throw new Error("malformed_token");
  const [encoded, signature] = parts;
  if (!discordStateSecret()) throw new Error("secret_missing");
  if (!/^[A-Za-z0-9_-]+$/.test(encoded) || !/^[A-Za-z0-9_-]+$/.test(signature)) throw new Error("malformed_token");
  const expected = crypto.createHmac("sha256", discordStateSecret()).update(encoded).digest("base64url");
  if (signature.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(signature, "ascii"), Buffer.from(expected, "ascii"))) throw new Error("bad_signature");
  let payload;
  try { payload = JSON.parse(fromBase64Url(encoded)); } catch { throw new Error("malformed_token"); }
  if (!payload.exp || payload.exp < Math.floor(Date.now() / 1000)) throw new Error("expired");
  if (!payload.user_id || !payload.nonce || !payload.return_path) throw new Error("malformed_token");
  return payload;
}

function unsignedDiscordReturnPath(token) {
  try { return safeDiscordReturnPath(JSON.parse(fromBase64Url(String(token || "").split(".")[0])).return_path); } catch { return "/portal"; }
}

function discordFailureReason(error, fallback = "callback_failed") {
  const code = String(error?.message || "");
    const allowed = new Set(["missing_token", "malformed_token", "bad_signature", "expired", "secret_missing", "handoff_invalid", "code_missing", "code_exchange", "identity_fetch", "identity_save", "setter_not_found"]);
  return allowed.has(code) ? code : fallback;
}

export function safeDiscordReturnPath(value) {
  return safeInternalReturnPath(value, FRONTEND_BASE);
}

function discordRedirect(returnPath, status) {
  const base = FRONTEND_URL || "http://localhost:5173";
  const target = new URL(safeDiscordReturnPath(returnPath), base);
  target.searchParams.set("discord", status);
  return `${base}${target.pathname}${target.search}`;
}

router.get("/discord/start", async (req, res) => {
  const returnPath = safeDiscordReturnPath(req.query.return_to);
  let handoff;
  try {
    handoff = verifyDiscordState(req.query.handoff);
    if (handoff.type !== "discord_start") throw new Error("handoff_invalid");
  } catch (error) {
    const reason = discordFailureReason(error, "malformed_token");
    console.warn("[discord/start] handoff_verification_failed", { reason, tokenLength: String(req.query.handoff || "").length, returnPath });
    return res.redirect(discordRedirect(returnPath, "failed") + `&reason=${reason}`);
  }
  const stateReturnPath = safeDiscordReturnPath(handoff.return_path);
  const clientId = process.env.DISCORD_CLIENT_ID;
  const redirectUri = process.env.DISCORD_REDIRECT_URI;
  if (!clientId || !redirectUri) {
    console.error("[discord/start] oauth_not_configured", { hasClientId: Boolean(clientId), hasRedirectUri: Boolean(redirectUri), returnPath: stateReturnPath });
    return res.redirect(discordRedirect(stateReturnPath, "failed") + "&reason=not_configured");
  }
  try {
    const projectId = handoff.project_id || null;
    const state = signDiscordState({
      user_id: handoff.user_id,
      return_path: stateReturnPath,
      project_id: projectId,
      nonce: crypto.randomBytes(16).toString("hex"),
      exp: Math.floor(Date.now() / 1000) + DISCORD_STATE_TTL_SECONDS,
    });
    console.info("[discord/start] signed_state_created", { returnPath: stateReturnPath, projectId });
    const query = new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri, response_type: "code", scope: "identify", state });
    return res.redirect(`https://discord.com/oauth2/authorize?${query}`);
  } catch (error) {
    console.error("[discord/start] signed_state_failed", { message: error?.message || "unknown", returnPath: stateReturnPath });
    return res.redirect(discordRedirect(stateReturnPath, "failed") + "&reason=state_create");
  }
});

router.get("/discord/start-token", async (req, res) => {
  const sessionToken = bearer(req);
  const returnPath = safeDiscordReturnPath(req.query.return_to);
  const user = await validateSession(sessionToken);
  if (!user) {
    console.warn("[discord/start] unauthorized", { hasToken: Boolean(sessionToken), returnPath });
    return res.status(401).json({ ok: false, error: "Unauthorized." });
  }
  try {
    const returnUrl = new URL(returnPath, FRONTEND_URL || "http://localhost:5173");
    const projectId = String(req.query.project_id || returnUrl.searchParams.get("project_id") || "");
    const handoff = signDiscordState({
      type: "discord_start",
      user_id: user.email,
      return_path: returnPath,
      project_id: projectId || null,
      nonce: crypto.randomBytes(16).toString("hex"),
      exp: Math.floor(Date.now() / 1000) + 60,
    });
    console.info("[discord/start] start_handoff_created", { returnPath, projectId: projectId || null });
    return res.json({ ok: true, handoff });
  } catch (error) {
    console.error("[discord/start] start_handoff_failed", { message: error?.message || "unknown", returnPath });
    return res.status(500).json({ ok: false, error: "Unable to start Discord linking." });
  }
});

router.get("/discord/setter-start-token", async (req, res) => {
  const sessionToken = bearer(req);
  const returnPath = safeDiscordReturnPath(req.query.return_to || "/setters");
  const user = await validateSession(sessionToken);
  if (!user) return res.status(401).json({ ok: false, error: "Unauthorized." });
  try {
    await ensureSetterSchema();
    const setters = await getDatabase()`SELECT id FROM setters WHERE LOWER(user_id) = LOWER(${user.email}) AND LOWER(status) <> 'removed' ORDER BY id DESC LIMIT 1`;
    if (!setters.length) return res.status(403).json({ ok: false, error: "An approved Setter record is required to connect Discord." });
    const handoff = signDiscordState({
      type: "setter_discord_start", user_id: user.email, return_path: returnPath,
      nonce: crypto.randomBytes(16).toString("hex"), exp: Math.floor(Date.now() / 1000) + 60,
    });
    return res.json({ ok: true, handoff });
  } catch (error) {
    console.error("[discord/setter-start] handoff_failed", { reason: error?.message || "unknown" });
    return res.status(500).json({ ok: false, error: "Unable to start Setter Discord linking." });
  }
});

router.get("/discord/setter-start", async (req, res) => {
  const returnPath = safeDiscordReturnPath(req.query.return_to || "/setters");
  let handoff;
  try {
    handoff = verifyDiscordState(req.query.handoff);
    if (handoff.type !== "setter_discord_start") throw new Error("handoff_invalid");
  } catch {
    return res.redirect(`${discordRedirect(returnPath, "failed")}&reason=handoff_invalid`);
  }
  const stateReturnPath = safeDiscordReturnPath(handoff.return_path || "/setters");
  const clientId = process.env.DISCORD_CLIENT_ID;
  const redirectUri = process.env.DISCORD_REDIRECT_URI;
  if (!clientId || !redirectUri) return res.redirect(`${discordRedirect(stateReturnPath, "failed")}&reason=not_configured`);
  try {
    const state = signDiscordState({
      type: "setter_discord_start", user_id: handoff.user_id, return_path: stateReturnPath,
      nonce: crypto.randomBytes(16).toString("hex"), exp: Math.floor(Date.now() / 1000) + DISCORD_STATE_TTL_SECONDS,
    });
    const query = new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri, response_type: "code", scope: "identify", state });
    return res.redirect(`https://discord.com/oauth2/authorize?${query}`);
  } catch {
    return res.redirect(`${discordRedirect(stateReturnPath, "failed")}&reason=state_create`);
  }
});

// Backwards-compatible alias for older portal builds.
router.get("/discord", (req, res) => res.redirect(`/api/auth/discord/start${req.url.includes("?") ? req.url.slice(req.url.indexOf("?")) : ""}`));

router.get("/discord/callback", async (req, res) => {
  const state = String(req.query.state || "");
  const returnPath = unsignedDiscordReturnPath(state);
  let signedState;
  try { signedState = verifyDiscordState(state); }
  catch (error) {
    const reason = discordFailureReason(error, "state_invalid");
    console.warn("[discord/callback] state_verification_failed", { reason, returnPath });
    return res.redirect(`${discordRedirect(returnPath, "failed")}&reason=${reason}`);
  }
  const email = signedState.user_id;
  const redirect = (status, reason = "") => {
    const target = discordRedirect(signedState.return_path, status);
    return reason ? `${target}&reason=${encodeURIComponent(reason)}` : target;
  };
  if (req.query.error) {
    console.warn("[discord/callback] provider_denied", { error: String(req.query.error), returnPath: signedState.return_path });
    return res.redirect(redirect("failed", "oauth_denied"));
  }
  try {
    if (!req.query.code) throw new Error("code_missing");
    const tokenResponse = await fetch("https://discord.com/api/oauth2/token", {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: process.env.DISCORD_CLIENT_ID || "", client_secret: process.env.DISCORD_CLIENT_SECRET || "", grant_type: "authorization_code", code: String(req.query.code), redirect_uri: process.env.DISCORD_REDIRECT_URI || "" }),
    });
    if (!tokenResponse.ok) throw new Error("code_exchange");
    const token = await tokenResponse.json();
    const userResponse = await fetch("https://discord.com/api/users/@me", { headers: { Authorization: `Bearer ${token.access_token}` } });
    if (!userResponse.ok) throw new Error("identity_fetch");
    const discordUser = await userResponse.json();
    if (signedState.type === "setter_discord_start") {
      await ensureSetterSchema();
      const db = getDatabase();
      const setters = await db`SELECT id, discord_username FROM setters WHERE LOWER(user_id) = LOWER(${email}) AND LOWER(status) <> 'removed' ORDER BY id DESC LIMIT 1`;
      const setter = setters[0];
      if (!setter) throw new Error("setter_not_found");
      const username = String(discordUser.username || discordUser.global_name || "").trim() || null;
      const mismatch = setterDiscordMismatch(setter.discord_username, username);
      const saved = await db`UPDATE setters SET discord_id = ${String(discordUser.id)}, discord_username = ${username}, discord_username_mismatch = ${mismatch}, onboarding_error_code = NULL WHERE id = ${setter.id} RETURNING id`;
      if (!saved.length) throw new Error("identity_save");
      await db`INSERT INTO setter_audit_log (actor_email, action, entity, entity_id, details) VALUES (${email}, 'discord_identity_connected', 'setter', ${String(setter.id)}, ${JSON.stringify({ discord_username: username, mismatch })}::jsonb)`;
    } else {
      const saved = await updateDiscordIdentity(email, discordUser.id, discordUser.username || discordUser.global_name || null);
      if (!saved) throw new Error("identity_save");
    }
    console.info("[discord/callback] identity_saved", { discordUserId: String(discordUser.id), returnPath: signedState.return_path, mode: signedState.type === "setter_discord_start" ? "setter" : "client", projectId: signedState.project_id || null });
    return res.redirect(redirect("connected"));
  } catch (error) {
    const reason = discordFailureReason(error);
    console.error("[discord/callback] oauth_exchange_or_save_failed", { reason, returnPath: signedState.return_path, hasCode: Boolean(req.query.code) });
    return res.redirect(redirect("failed", reason));
  }
});

router.delete("/discord", async (req, res) => {
  const user = await validateSession(bearer(req));
  if (!user) return res.status(401).json({ ok: false, error: "Unauthorized." });
  try {
    await clearDiscordIdentity(user.email);
    return res.json({ ok: true });
  } catch (error) {
    console.error("[discord/disconnect]", error?.message || error);
    return res.status(500).json({ ok: false, error: "Unable to disconnect Discord." });
  }
});

router.get("/discord/status", async (req, res) => {
  const user = await validateSession(bearer(req));
  if (!user) return res.status(401).json({ ok: false, error: "Unauthorized." });
  return res.json({ ok: true, connected: Boolean(user.discordUserId), username: user.discordUsername || null });
});

export default router;
