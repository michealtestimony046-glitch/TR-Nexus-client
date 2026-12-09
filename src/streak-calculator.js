export const GOOGLE_MINIMUM_TESTERS = 12;
export const GOOGLE_REQUIRED_DAYS = 14;
export const RECOMMENDED_BUFFER_MIN = 15;
export const RECOMMENDED_BUFFER_MAX = 20;

function dateOnly(value) {
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatDate(value) {
  const date = value instanceof Date ? value : dateOnly(value);
  if (!date) return "—";
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(date);
}

export function toDateInputValue(date = new Date()) {
  const value = date instanceof Date ? date : new Date(date);
  return value.toISOString().slice(0, 10);
}

export function addDays(value, amount) {
  const date = value instanceof Date ? new Date(value) : dateOnly(value);
  if (!date) return null;
  date.setUTCDate(date.getUTCDate() + Number(amount || 0));
  return date;
}

export function daysBetween(startValue, endValue = new Date()) {
  const start = startValue instanceof Date ? startValue : dateOnly(startValue);
  const end = endValue instanceof Date ? endValue : dateOnly(endValue);
  if (!start || !end) return null;
  return Math.floor((Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate()) - Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate())) / 86400000);
}

export function getRisk(currentTesters, targetBuffer = RECOMMENDED_BUFFER_MIN) {
  const count = Number(currentTesters);
  const target = Math.max(GOOGLE_MINIMUM_TESTERS, Number(targetBuffer) || RECOMMENDED_BUFFER_MIN);
  if (!Number.isFinite(count) || count < GOOGLE_MINIMUM_TESTERS) return "reset";
  if (count < target) return "at risk";
  return "safe";
}

export function calculateStreak({ currentTesters, reachedTwelveDate, targetBuffer = RECOMMENDED_BUFFER_MIN, today = new Date() }) {
  const start = dateOnly(reachedTwelveDate);
  const testers = Number(currentTesters);
  if (!start || !Number.isFinite(testers)) {
    return { valid: false, currentDay: 0, daysRemaining: GOOGLE_REQUIRED_DAYS, earliestApplyDate: null, risk: "reset", finishDate: null };
  }
  const elapsed = Math.max(0, daysBetween(start, today));
  const currentDay = elapsed + 1;
  const daysRemaining = Math.max(0, GOOGLE_REQUIRED_DAYS - currentDay);
  const finishDate = addDays(start, GOOGLE_REQUIRED_DAYS - 1);
  return {
    valid: true,
    currentTesters: testers,
    currentDay,
    daysRemaining,
    earliestApplyDate: finishDate,
    finishDate,
    risk: getRisk(testers, targetBuffer),
    targetBuffer: Math.max(GOOGLE_MINIMUM_TESTERS, Number(targetBuffer) || RECOMMENDED_BUFFER_MIN),
  };
}

export function simulateOptOut({ currentTesters, reachedTwelveDate, optOutCount, optOutDay, targetBuffer = RECOMMENDED_BUFFER_MIN, today = new Date() }) {
  const base = calculateStreak({ currentTesters, reachedTwelveDate, targetBuffer, today });
  const count = Number(currentTesters) - Math.max(0, Number(optOutCount) || 0);
  const day = Math.max(1, Number(optOutDay) || base.currentDay);
  if (!base.valid || count >= GOOGLE_MINIMUM_TESTERS) {
    return { ...base, simulatedTesters: count, simulatedRisk: getRisk(count, targetBuffer), simulatedFinishDate: base.finishDate, reset: false };
  }
  const resetStart = addDays(reachedTwelveDate, day);
  const finishDate = addDays(resetStart, GOOGLE_REQUIRED_DAYS - 1);
  return {
    ...base,
    simulatedTesters: count,
    simulatedRisk: "reset",
    simulatedFinishDate: finishDate,
    reset: true,
    resetStartDate: resetStart,
  };
}

export function getStatusFromLogs(logs = [], testStartDate) {
  const sorted = [...logs].sort((a, b) => String(a.logDate || a.date).localeCompare(String(b.logDate || b.date)));
  const firstSafe = sorted.find((log) => Number(log.testerCount) >= GOOGLE_MINIMUM_TESTERS);
  const result = calculateStreak({
    currentTesters: sorted.at(-1)?.testerCount ?? 0,
    reachedTwelveDate: firstSafe?.logDate || firstSafe?.date || testStartDate,
    targetBuffer: RECOMMENDED_BUFFER_MIN,
  });
  return { ...result, hasBelowMinimum: sorted.some((log) => Number(log.testerCount) < GOOGLE_MINIMUM_TESTERS), logs: sorted };
}
