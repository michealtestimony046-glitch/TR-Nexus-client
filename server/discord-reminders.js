export async function sendDiscordStreakReminder({ userId, appName, reminderDate, testerCount, botToken = process.env.DISCORD_BOT_TOKEN, fetchImpl = fetch }) {
  if (!botToken) throw new Error("discord_bot_not_configured");
  if (!/^\d{17,20}$/.test(String(userId || ""))) throw new Error("discord_user_id_invalid");

  const headers = {
    Authorization: `Bot ${botToken}`,
    "Content-Type": "application/json",
  };
  const channelResponse = await fetchImpl("https://discord.com/api/v10/users/@me/channels", {
    method: "POST",
    headers,
    body: JSON.stringify({ recipient_id: String(userId) }),
  });
  if (!channelResponse.ok) throw new Error(`discord_dm_create_http_${channelResponse.status}`);
  const channel = await channelResponse.json();
  if (!channel?.id) throw new Error("discord_dm_channel_missing");

  const messageResponse = await fetchImpl(`https://discord.com/api/v10/channels/${channel.id}/messages`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      content: `Daily tester check for **${String(appName).slice(0, 120)}** (${reminderDate}). Your latest saved count is **${testerCount}**. Add today’s count in My Tests: https://portal.trlabs.tech/my-tests`,
      allowed_mentions: { parse: [] },
    }),
  });
  if (!messageResponse.ok) throw new Error(`discord_dm_send_http_${messageResponse.status}`);
}
