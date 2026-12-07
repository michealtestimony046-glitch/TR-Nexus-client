import { normalizeReferralCode } from "../src/referral-code.js";

export { normalizeReferralCode };

export function resolveReferralCode(accountCode, submittedCode) {
  return normalizeReferralCode(accountCode) || normalizeReferralCode(submittedCode) || null;
}

const PRIVATE_REFERRAL_KEYS = new Set([
  "ref",
  "refcode",
  "referral",
  "referralcode",
  "setterreferralcode",
  "setter",
  "settercode",
  "setterid",
  "settername",
]);

export function redactReferralFields(value) {
  if (Array.isArray(value)) return value.map(redactReferralFields);
  if (!value || typeof value !== "object") return value;
  if (value instanceof Date) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !PRIVATE_REFERRAL_KEYS.has(key.toLowerCase().replace(/[^a-z0-9]/g, "")))
      .map(([key, nested]) => [key, redactReferralFields(nested)])
  );
}
