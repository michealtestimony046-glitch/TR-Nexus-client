import { elapsedPortalDays } from "./portal-date.js";

export function getClientTestingProgress(data) {
  const journey = data?.journey;
  if (journey?.progress != null) {
    return Math.min(100, Math.max(0, Math.round(Number(journey.progress) || 0)));
  }
  if (journey?.day && journey?.totalDays) {
    return Math.min(100, Math.round((journey.day / journey.totalDays) * 100));
  }

  const project = data?.project || data || {};
  if (["complete", "report_ready"].includes(project.test_status)) return 100;

  const length = Number(project.test_length_days) || 14;
  if (project.test_start_date) {
    const elapsed = elapsedPortalDays(project.test_start_date);
    if (elapsed !== null) return Math.min(100, Math.round(Math.max(0, elapsed) / length * 100));
  }

  return 0;
}
