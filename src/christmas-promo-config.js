export const CHRISTMAS_PROMO = Object.freeze({
  enabled: true,
  code: "SHIPBYXMAS",
  percentOff: 40,
  headline: "Christmas Launch Offer: 40% off any package",
  endsAt: "2026-12-20T23:59:00.000Z",
  christmasTheme: false,
  dismissHours: 24,
});

export const CHRISTMAS_PROMO_DISMISSED_UNTIL_KEY = "tr_christmas_promo_dismissed_until_v1";
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export function isChristmasPromoActive(now = Date.now(), promo = CHRISTMAS_PROMO) {
  const end = Date.parse(promo.endsAt);
  return Boolean(promo.enabled) && Number.isFinite(end) && now <= end;
}

export function isChristmasPromoPage(pathname) {
  return pathname === "/" || pathname === "/services" || pathname === "/services/";
}

export function formatChristmasCountdown(now = Date.now(), promo = CHRISTMAS_PROMO) {
  const end = Date.parse(promo.endsAt);
  if (!Number.isFinite(end) || now >= end) return "Ends in 0m";
  const remaining = end - now;
  const days = Math.floor(remaining / DAY_MS);
  const hours = Math.floor((remaining % DAY_MS) / HOUR_MS);
  if (days > 0) return `Ends in ${days}d ${hours}h`;
  const minutes = Math.ceil((remaining % HOUR_MS) / 60_000);
  if (hours > 0) return `Ends in ${hours}h ${minutes}m`;
  return `Ends in ${minutes}m`;
}

export function isChristmasPromoDismissed(now = Date.now(), storage = globalThis.localStorage) {
  try {
    const dismissedUntil = Number(storage?.getItem(CHRISTMAS_PROMO_DISMISSED_UNTIL_KEY));
    return Number.isFinite(dismissedUntil) && dismissedUntil > now;
  } catch {
    return false;
  }
}

export function dismissChristmasPromo(now = Date.now(), storage = globalThis.localStorage, promo = CHRISTMAS_PROMO) {
  try {
    const dismissedUntil = now + (Number(promo.dismissHours) || 24) * HOUR_MS;
    storage?.setItem(CHRISTMAS_PROMO_DISMISSED_UNTIL_KEY, String(dismissedUntil));
    return dismissedUntil;
  } catch {
    return null;
  }
}

export async function copyChristmasPromoCode(clipboard = globalThis.navigator?.clipboard, promo = CHRISTMAS_PROMO) {
  if (!clipboard || typeof clipboard.writeText !== "function") return false;
  await clipboard.writeText(promo.code);
  return true;
}
