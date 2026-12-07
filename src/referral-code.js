const REFERRAL_PATTERN = /^S\d{3,4}-[A-Z]{2,4}$/i;

export function normalizeReferralCode(value) {
  if (typeof value !== "string" || !REFERRAL_PATTERN.test(value)) return null;
  return value.toUpperCase();
}
