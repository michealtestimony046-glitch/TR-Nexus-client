import test from "node:test";
import assert from "node:assert/strict";
import { dispatchDueStreakReminders, getLocalReminderTime, isStreakReminderDue } from "../streak-reminders.js";

test("daily reminder due window follows the saved timezone", () => {
  const now = new Date("2026-12-10T08:03:00.000Z");
  assert.deepEqual(getLocalReminderTime("Europe/Paris", now), { date: "2026-12-10", hour: 9, minute: 3 });
  assert.equal(isStreakReminderDue("Europe/Paris", now), true);
  assert.equal(isStreakReminderDue("Europe/Paris", new Date("2026-12-10T08:06:00.000Z")), false);
});

test("dispatch sends only enabled channels and claims each app/channel/date", async () => {
  const claims = [];
  const sent = [];
  const finished = [];
  const result = await dispatchDueStreakReminders({
    now: new Date("2026-12-10T09:02:00.000Z"),
    deps: {
      getTargets: async () => [{
        appId: "42", email: "user@example.test", name: "Example app", reminderTimezone: "UTC",
        emailReminder: true, discordReminder: true, discordUserId: "12345678901234567", latestTesterCount: 13,
      }],
      claim: async (claim) => { claims.push(claim); return true; },
      finish: async (delivery) => { finished.push(delivery); },
      sendEmail: async (details) => { sent.push({ channel: "email", details }); },
      sendDiscord: async (details) => { sent.push({ channel: "discord", details }); },
    },
  });

  assert.equal(result.attempted, 2);
  assert.deepEqual(claims.map(({ channel }) => channel), ["email", "discord"]);
  assert.deepEqual(sent.map(({ channel }) => channel), ["email", "discord"]);
  assert.equal(sent[0].details.testerCount, 13);
  assert.equal(sent[1].details.userId, "12345678901234567");
  assert.equal(finished.length, 2);
  assert.ok(finished.every((delivery) => delivery.sent));
});
