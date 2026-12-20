const VALID_PLATFORMS = new Set(["android", "ios"]);

function datePartsInZone(value, timeZone = "UTC") {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = Object.fromEntries(parts.map(({ type, value: partValue }) => [type, partValue]));
  return `${part.year}-${part.month}-${part.day}`;
}

function dayNumber(isoDate) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(isoDate || ""))) return NaN;
  const date = new Date(`${isoDate}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== isoDate) return NaN;
  return Math.floor(date.getTime() / 86400000);
}

export function classifyTesterCount(value) {
  const count = Number(value);
  if (!Number.isFinite(count) || count < 12) return "not_running";
  if (count === 12) return "at_risk";
  if (count <= 14) return "low_buffer";
  return "safe";
}

export function getPlatformJourney({ platform, testStartDate, testLengthDays = 14, testTimezone = "UTC", counts = [], now = new Date() }) {
  if (!VALID_PLATFORMS.has(platform)) throw new TypeError("platform must be android or ios");
  const start = dayNumber(testStartDate);
  if (!Number.isFinite(start)) throw new TypeError("testStartDate must be a valid YYYY-MM-DD date");
  const length = Math.max(1, Math.min(365, Math.trunc(Number(testLengthDays) || 14)));
  const today = dayNumber(datePartsInZone(now, testTimezone));
  const day = Math.max(0, today - start + 1);
  const target = platform === "android" ? 14 : length;
  const sorted = [...counts].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const dated = sorted.filter((item) => Number.isFinite(dayNumber(item.date)) && dayNumber(item.date) >= start && dayNumber(item.date) <= today);
  const latest = dated.at(-1);
  if (platform === "ios") {
    return { platform, day: Math.min(day, target), totalDays: target, elapsedDays: Math.min(Math.max(0, day - 1), target), progress: Math.min(100, Math.round(Math.max(0, day - 1) / target * 100)), status: "testing_window", countStatus: latest ? classifyTesterCount(latest.optedInCount) : "not_logged", restartWarning: false, streakStartDate: null };
  }
  let streakStart = null;
  let prior = null;
  for (const entry of dated) {
    const count = Number(entry.optedInCount);
    const currentDate = String(entry.date).slice(0, 10);
    const currentDay = dayNumber(currentDate);
    if (!Number.isFinite(count) || count < 12) {
      streakStart = null;
      prior = currentDay;
      continue;
    }
    if (streakStart === null || prior === null || currentDay !== prior + 1) streakStart = currentDate;
    prior = currentDay;
  }
  if (dated.length && !latest) streakStart = null;
  const countStatus = latest ? classifyTesterCount(latest.optedInCount) : "not_logged";
  const restartWarning = dated.some((entry) => Number(entry.optedInCount) < 12);
  if (latest && Number(latest.optedInCount) < 12) streakStart = null;
  const currentDay = streakStart ? Math.min(target, Math.max(1, today - dayNumber(streakStart) + 1)) : 0;
  const status = restartWarning ? "at_risk" : latest ? (classifyTesterCount(latest.optedInCount) === "not_running" ? "not_running" : classifyTesterCount(latest.optedInCount)) : "onboarding";
  return { platform, day: currentDay, totalDays: target, elapsedDays: Math.max(0, day - 1), progress: Math.min(100, Math.round(currentDay / target * 100)), status, countStatus, restartWarning, streakStartDate: streakStart };
}

export function getTestWindowEnd(startDate, lengthDays = 14) {
  const start = dayNumber(startDate);
  if (!Number.isFinite(start)) return null;
  return new Date((start + Math.max(1, Math.trunc(Number(lengthDays) || 14) - 1)) * 86400000).toISOString().slice(0, 10);
}
