import { normalizeReferralCode } from "./referral-code.js";

export { normalizeReferralCode } from "./referral-code.js";

export const REFERRAL_STORAGE_KEY = "tr_referral_v1";
export const REFERRAL_COOKIE_NAME = "tr_referral_v1";
export const REFERRAL_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

function parseRecord(raw, now) {
  try {
    const record = typeof raw === "string" ? JSON.parse(raw) : raw;
    const code = normalizeReferralCode(record?.code);
    const capturedAt = Number(record?.capturedAt);
    if (!code || !Number.isFinite(capturedAt) || capturedAt > now || now - capturedAt > REFERRAL_MAX_AGE_MS) return null;
    return { code, capturedAt };
  } catch {
    return null;
  }
}

function readCookie(documentRef) {
  const entry = String(documentRef?.cookie || "")
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${REFERRAL_COOKIE_NAME}=`));
  if (!entry) return null;
  try { return decodeURIComponent(entry.slice(REFERRAL_COOKIE_NAME.length + 1)); } catch { return null; }
}

function writeCookie(documentRef, record, now) {
  if (!documentRef) return;
  const expiry = record.capturedAt + REFERRAL_MAX_AGE_MS;
  const remainingSeconds = Math.max(0, Math.floor((expiry - now) / 1000));
  if (!remainingSeconds) return;
  const secure = globalThis.location?.protocol === "https:" ? "; Secure" : "";
  documentRef.cookie = `${REFERRAL_COOKIE_NAME}=${encodeURIComponent(JSON.stringify(record))}; Path=/; Max-Age=${remainingSeconds}; Expires=${new Date(expiry).toUTCString()}; SameSite=Lax${secure}`;
}

function clearCookie(documentRef) {
  if (documentRef) documentRef.cookie = `${REFERRAL_COOKIE_NAME}=; Path=/; Max-Age=0; SameSite=Lax`;
}

function persistRecord(record, { storage, document: documentRef, now }) {
  try { storage?.setItem(REFERRAL_STORAGE_KEY, JSON.stringify(record)); } catch {}
  try { writeCookie(documentRef, record, now); } catch {}
}

export function getStoredReferral(options = {}) {
  const now = options.now ?? Date.now();
  const storage = options.storage ?? globalThis.localStorage;
  const documentRef = options.document ?? globalThis.document;
  let localRecord = null;
  try { localRecord = parseRecord(storage?.getItem(REFERRAL_STORAGE_KEY), now); } catch {}
  const cookieRecord = parseRecord(readCookie(documentRef), now);
  const records = [localRecord, cookieRecord].filter(Boolean);
  if (records.length) {
    // If local storage and the cookie ever diverge, retain the earliest valid capture.
    const record = records.reduce((first, next) => next.capturedAt < first.capturedAt ? next : first);
    persistRecord(record, { storage, document: documentRef, now });
    return record;
  }
  try { storage?.removeItem(REFERRAL_STORAGE_KEY); } catch {}
  try { clearCookie(documentRef); } catch {}
  return null;
}

export function getStoredReferralCode(options = {}) {
  return getStoredReferral(options)?.code || null;
}

export function captureReferralLink(search, options = {}) {
  const now = options.now ?? Date.now();
  const storage = options.storage ?? globalThis.localStorage;
  const documentRef = options.document ?? globalThis.document;
  const params = new URLSearchParams(String(search || ""));
  const existing = getStoredReferral({ ...options, now, storage, document: documentRef });
  const candidate = normalizeReferralCode(params.get("ref"));
  if (existing) return { record: existing, captured: false, keptExisting: true };
  if (!candidate) return { record: null, captured: false, keptExisting: false };
  const record = { code: candidate, capturedAt: now };
  persistRecord(record, { storage, document: documentRef, now });
  return { record, captured: true, keptExisting: false };
}

export function withReferralQuery(path, referralCode) {
  const code = normalizeReferralCode(referralCode);
  const value = String(path || "/portal");
  if (!code) return value;
  try {
    const url = new URL(value, "https://portal.invalid");
    if (url.origin !== "https://portal.invalid") return value;
    url.searchParams.set("ref", code);
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return value;
  }
}
