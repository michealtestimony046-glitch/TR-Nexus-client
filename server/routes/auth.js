import { Router } from "express";
import crypto from "crypto";
import {
  findAccount, createAccount, hashPassword, updatePasswordHash,
  createSession, createVerifyPending, createResetPending, consumePending,
  checkRateLimit,
  updateDiscordIdentity, clearDiscordIdentity, validateSession,
} from "../store.js";
import { sendVerificationEmail, sendResetEmail } from "../email.js";
import passportInstance from "../passport.js";

const router = Router();

const FRONTEND_URL = (process.env.FRONTEND_URL || "").trim().replace(/\/$/, "");

function genCode() { return String(Math.floor(100000 + Math.random() * 900000)); }
function bearer(req) { const value = req.headers.authorization || ""; return value.startsWith("Bearer ") ? value.slice(7) : String(req.query.token || ""); }

// ── POST /api/auth/signup ─────────────────────────────────────────────────────
router.post("/signup", async (req, res) => {
  try {
    const { name, email, password } = req.body;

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
    });

    console.log(`[signup] Sending verification code to ${email}`);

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
      console.log(`[forgot] Password reset email sent to ${email}`);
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
    console.log(`[reset] Password successfully changed for ${email}`);

    return res.json({ ok: true });

  } catch (err) {
    console.error("[reset]", err);
    return res.json({ ok: false, error: "Password reset failed." });
  }
});

// ── GitHub OAuth ──────────────────────────────────────────────────────────────
router.get(
  "/github",
  (req, res, next) => {
    if (!process.env.GITHUB_CLIENT_ID) {
      return res.redirect(`${FRONTEND_URL}/login?error=GitHub+OAuth+not+configured`);
    }
    next();
  },
  passportInstance.authenticate("github", { scope: ["user:email"] })
);

router.get(
  "/github/callback",
  passportInstance.authenticate("github", {
    failureRedirect: `${FRONTEND_URL}/login?error=github_oauth_failed`,
  }),
  (req, res) => {
    createSession(req.user.email)
      .then(({ token, expiresAt }) => {
        const params = new URLSearchParams({
          token, name: req.user.name, email: req.user.email, expiresAt: String(expiresAt),
        });
        res.redirect(`${FRONTEND_URL}/auth/callback?${params}`);
      })
      .catch((err) => {
        console.error("[github/callback]", err.message);
        res.redirect(`${FRONTEND_URL}/login?error=session_failed`);
      });
  }
);

// ── Google OAuth ──────────────────────────────────────────────────────────────
router.get(
  "/google",
  (req, res, next) => {
    if (!process.env.GOOGLE_CLIENT_ID) {
      return res.redirect(`${FRONTEND_URL}/login?error=Google+OAuth+not+configured`);
    }
    next();
  },
  passportInstance.authenticate("google", { scope: ["profile", "email"] })
);

router.get(
  "/google/callback",
  passportInstance.authenticate("google", {
    failureRedirect: `${FRONTEND_URL}/login?error=google_oauth_failed`,
  }),
  (req, res) => {
    createSession(req.user.email)
      .then(({ token, expiresAt }) => {
        const params = new URLSearchParams({
          token, name: req.user.name, email: req.user.email, expiresAt: String(expiresAt),
        });
        res.redirect(`${FRONTEND_URL}/auth/callback?${params}`);
      })
      .catch((err) => {
        console.error("[google/callback]", err.message);
        res.redirect(`${FRONTEND_URL}/login?error=session_failed`);
      });
  }
);


// ── Discord OAuth2 linking (identify scope only) ─────────────────────────────
function setDiscordStateCookie(res, state) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  const sameSite = process.env.NODE_ENV === "production" ? "None" : "Lax";
  res.setHeader("Set-Cookie", `discord_oauth_state=${encodeURIComponent(state)}; Max-Age=600; Path=/api/auth/discord; HttpOnly; SameSite=${sameSite}${secure}`);
}

function readCookie(req, name) {
  const cookies = String(req.headers.cookie || "").split(";").map((part) => part.trim());
  const item = cookies.find((part) => part.startsWith(`${name}=`));
  return item ? decodeURIComponent(item.slice(name.length + 1)) : "";
}

function clearDiscordStateCookie(res) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  const sameSite = process.env.NODE_ENV === "production" ? "None" : "Lax";
  res.setHeader("Set-Cookie", `discord_oauth_state=; Max-Age=0; Path=/api/auth/discord; HttpOnly; SameSite=${sameSite}${secure}`);
}

function safeDiscordReturnPath(value) {
  const candidate = String(value || "/portal");
  return candidate.startsWith("/") && !candidate.startsWith("//") ? candidate : "/portal";
}

function discordRedirect(returnPath, status) {
  const base = FRONTEND_URL || "http://localhost:5173";
  const target = new URL(safeDiscordReturnPath(returnPath), base);
  target.searchParams.set("discord", status);
  return `${FRONTEND_URL}${target.pathname}${target.search}`;
}

function saveDiscordOAuthSession(req) {
  return new Promise((resolve, reject) => {
    req.session.save((error) => (error ? reject(error) : resolve()));
  });
}

router.get("/discord/start", async (req, res) => {
  const user = await validateSession(bearer(req));
  if (!user) {
    console.warn("[discord/start] unauthorized", { hasBearer: Boolean(bearer(req)) });
    if (String(req.headers.accept || "").includes("application/json")) return res.status(401).json({ ok: false, error: "Unauthorized." });
    return res.redirect(`${FRONTEND_URL}/login?next=${encodeURIComponent("/portal")}`);
  }
  const returnPath = safeDiscordReturnPath(req.query.return_to);
  const clientId = process.env.DISCORD_CLIENT_ID;
  const redirectUri = process.env.DISCORD_REDIRECT_URI;
  if (!clientId || !redirectUri) {
    console.error("[discord/start] oauth_not_configured", { hasClientId: Boolean(clientId), hasRedirectUri: Boolean(redirectUri), returnPath });
    if (String(req.headers.accept || "").includes("application/json")) return res.status(503).json({ ok: false, error: "Discord linking is not configured." });
    return res.redirect(discordRedirect(returnPath, "failed"));
  }
  const state = crypto.randomBytes(32).toString("hex");
  req.session.discordOAuthState = state;
  req.session.discordOAuthEmail = user.email;
  req.session.discordOAuthReturnTo = returnPath;
  setDiscordStateCookie(res, state);
  try {
    await saveDiscordOAuthSession(req);
    console.info("[discord/start] oauth_state_saved", { returnPath, email: user.email });
  } catch (error) {
    console.error("[discord/start] oauth_state_save_failed", { message: error?.message || "unknown" });
    clearDiscordStateCookie(res);
    if (String(req.headers.accept || "").includes("application/json")) return res.status(500).json({ ok: false, error: "Unable to start Discord linking." });
    return res.redirect(discordRedirect(returnPath, "failed"));
  }
  const query = new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri, response_type: "code", scope: "identify", state });
  const url = `https://discord.com/oauth2/authorize?${query}`;
  if (String(req.headers.accept || "").includes("application/json")) return res.json({ ok: true, url });
  return res.redirect(url);
});

// Backwards-compatible alias for older portal builds.
router.get("/discord", (req, res) => res.redirect(`/api/auth/discord/start${req.url.includes("?") ? req.url.slice(req.url.indexOf("?")) : ""}`));

router.get("/discord/callback", async (req, res) => {
  const state = String(req.query.state || "");
  const cookieState = readCookie(req, "discord_oauth_state");
  const email = req.session.discordOAuthEmail;
  const returnPath = safeDiscordReturnPath(req.session.discordOAuthReturnTo);
  const redirect = (status) => discordRedirect(returnPath, status);
  if (!state || !cookieState || state !== cookieState || state !== req.session.discordOAuthState || !email) {
    console.warn("[discord/callback] oauth_state_validation_failed", {
      hasState: Boolean(state), hasCookieState: Boolean(cookieState), stateMatchesCookie: Boolean(state && cookieState && state === cookieState),
      stateMatchesSession: Boolean(state && state === req.session.discordOAuthState), hasSessionEmail: Boolean(email), returnPath,
    });
    clearDiscordStateCookie(res);
    return res.redirect(redirect("failed"));
  }
  try {
    if (!req.query.code) throw new Error("Discord OAuth code missing");
    const tokenResponse = await fetch("https://discord.com/api/oauth2/token", {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: process.env.DISCORD_CLIENT_ID || "", client_secret: process.env.DISCORD_CLIENT_SECRET || "", grant_type: "authorization_code", code: String(req.query.code), redirect_uri: process.env.DISCORD_REDIRECT_URI || "" }),
    });
    if (!tokenResponse.ok) throw new Error(`Discord OAuth token exchange failed (${tokenResponse.status})`);
    const token = await tokenResponse.json();
    const userResponse = await fetch("https://discord.com/api/users/@me", { headers: { Authorization: `Bearer ${token.access_token}` } });
    if (!userResponse.ok) throw new Error(`Discord identity request failed (${userResponse.status})`);
    const discordUser = await userResponse.json();
    const saved = await updateDiscordIdentity(email, discordUser.id, discordUser.username || discordUser.global_name || null);
    if (!saved) throw new Error("Discord identity account update returned no account");
    console.info("[discord/callback] identity_saved", { email, discordUserId: discordUser.id, username: discordUser.username || discordUser.global_name || null, returnPath });
    delete req.session.discordOAuthEmail;
    delete req.session.discordOAuthState;
    delete req.session.discordOAuthReturnTo;
    clearDiscordStateCookie(res);
    return res.redirect(redirect("connected"));
  } catch (error) {
    console.error("[discord/callback] oauth_exchange_or_save_failed", { message: error?.message || "unknown", returnPath, hasCode: Boolean(req.query.code) });
    clearDiscordStateCookie(res);
    return res.redirect(redirect("failed"));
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
