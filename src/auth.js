import { normalizeReferralCode } from "./referral-code.js";

const SESSION_KEY = "tr_session";

// Base URL for all API calls.
// VITE_API_URL remains the preferred deployment override. The production portal
// fallback prevents a missing Vercel variable from silently sending auth calls
// to the SPA host instead of the Render API. Local/same-origin development keeps
// using relative paths.
const PRODUCTION_API_URL = "https://tr-agency-api.onrender.com";
const isProductionPortal = typeof window !== "undefined" && window.location.hostname === "portal.trlabs.tech";
export const apiBase = import.meta.env.VITE_API_URL || (isProductionPortal ? PRODUCTION_API_URL : "");

export function getSession() {
  try {
    const s = JSON.parse(localStorage.getItem(SESSION_KEY));
    if (!s) return null;
    if (Date.now() > s.expiresAt) { localStorage.removeItem(SESSION_KEY); return null; }
    return s;
  } catch { return null; }
}

export function saveSession(session) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export function logout() { localStorage.removeItem(SESSION_KEY); }

async function post(path, body) {
  const res = await fetch(`${apiBase}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return res.json();
}

export async function signup(name, email, password, referralCode = null) {
  const res = await post("/api/auth/signup", { name, email, password, referralCode: normalizeReferralCode(referralCode) });
  if (res.ok && res.session) saveSession(res.session);
  return res;
}

export async function saveReferralOnAccount(referralCode, token) {
  const code = normalizeReferralCode(referralCode);
  if (!code || !token) return { ok: true, saved: false };
  const res = await fetch(`${apiBase}/api/auth/referral`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ referralCode: code }),
  });
  return res.json();
}

export async function verifyEmail(email, code) {
  const res = await post("/api/auth/verify", { email, code });
  if (res.ok && res.session) saveSession(res.session);
  return res;
}

export async function login(email, password) {
  const res = await post("/api/auth/login", { email, password });
  if (res.ok && res.session) saveSession(res.session);
  return res;
}

export async function forgotPassword(email) {
  return post("/api/auth/forgot", { email });
}

export async function resetPassword(email, code, newPassword) {
  return post("/api/auth/reset", {
    email,
    code,
    newPassword,
  });
}
