import { sendStreakDailyReminder } from "./email.js";
import { sendDiscordStreakReminder } from "./discord-reminders.js";
import {
  claimStreakReminderDelivery,
  finishStreakReminderDelivery,
  getStreakReminderTargets,
} from "./store.js";

export function getLocalReminderTime(timezone, now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone || "UTC",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now).reduce((result, part) => {
    if (part.type !== "literal") result[part.type] = part.value;
    return result;
  }, {});
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    hour: Number(parts.hour),
    minute: Number(parts.minute),
  };
}

export function isStreakReminderDue(timezone, now = new Date()) {
  const local = getLocalReminderTime(timezone, now);
  return local.hour === 9 && local.minute <= 5;
}

export async function dispatchDueStreakReminders({ now = new Date(), deps = {} } = {}) {
  const getTargets = deps.getTargets || getStreakReminderTargets;
  const claim = deps.claim || claimStreakReminderDelivery;
  const finish = deps.finish || finishStreakReminderDelivery;
  const sendEmail = deps.sendEmail || sendStreakDailyReminder;
  const sendDiscord = deps.sendDiscord || sendDiscordStreakReminder;
  const targets = await getTargets();
  let attempted = 0;

  for (const target of targets) {
    const local = getLocalReminderTime(target.reminderTimezone, now);
    if (local.hour !== 9 || local.minute > 5) continue;
    const channels = [];
    if (target.emailReminder) channels.push("email");
    if (target.discordReminder && target.discordUserId) channels.push("discord");

    for (const channel of channels) {
      if (!await claim({ appId: target.appId, reminderDate: local.date, channel })) continue;
      attempted += 1;
      try {
        const details = {
          email: target.email,
          userId: target.discordUserId,
          appName: target.name,
          reminderDate: local.date,
          localDate: local.date,
          testerCount: target.latestTesterCount,
        };
        if (channel === "email") await sendEmail(details);
        else await sendDiscord(details);
        await finish({ appId: target.appId, reminderDate: local.date, channel, sent: true });
      } catch (error) {
        await finish({ appId: target.appId, reminderDate: local.date, channel, sent: false });
        console.error("[streak-reminders] delivery failed", {
          appId: target.appId,
          channel,
          reason: String(error?.message || "delivery_failed").slice(0, 160),
        });
      }
    }
  }
  return { attempted };
}

export function startStreakReminderScheduler() {
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try { await dispatchDueStreakReminders(); }
    catch (error) { console.error("[streak-reminders] scheduler failed", { reason: String(error?.message || "scheduler_failed").slice(0, 160) }); }
    finally { running = false; }
  };
  const timer = setInterval(run, 60_000);
  timer.unref?.();
  void run();
  return () => clearInterval(timer);
}
