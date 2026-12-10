export const STREAK_APPS_PATH = "/api/streak/apps";

export function buildCreateStreakAppRequest({ apiBase = "", token, name, testStartDate, reminderTimezone = "UTC" }) {
  return {
    url: `${apiBase}${STREAK_APPS_PATH}`,
    init: {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ name, testStartDate, reminderTimezone }),
    },
  };
}
