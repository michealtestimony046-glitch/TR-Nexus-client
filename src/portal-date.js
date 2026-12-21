export function toValidPortalDate(value) {
  if (!value) return null;
  const date = value instanceof Date ? new Date(value) : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatPortalDate(value, options = {}) {
  const date = toValidPortalDate(value);
  if (!date) return "Date unavailable";

  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    ...options,
  });
}

export function elapsedPortalDays(value, now = Date.now()) {
  const date = toValidPortalDate(value);
  if (!date) return null;
  return Math.max(0, Math.floor((now - date.getTime()) / 86400000));
}
