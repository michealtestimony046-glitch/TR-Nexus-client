export function isValidDiscordChannelId(value) {
  return /^\d{17,20}$/.test(String(value || ""));
}

export function getExistingTicketChannelId(project = {}) {
  const channelId = project.existing_ticket_channel_id || project.discord_ticket_channel_id || project.discord_ticket_id;
  return isValidDiscordChannelId(channelId) ? String(channelId) : null;
}

export function buildTicketServicePayload(project, user, intake = {}, { postProjectSummary = false, linkExistingTicketOnly = false } = {}) {
  const channelId = getExistingTicketChannelId(project);
  return {
    projectId: project.id,
    clientName: intake.name || user.name || "Client",
    clientEmail: user.email,
    service: project.service,
    projectType: intake.projectType,
    projectUrl: intake.projectUrl,
    currentStage: intake.stage,
    referralSource: intake.referralSource,
    mainIssue: intake.mainIssue,
    discordUserId: user.discordUserId || null,
    discordUsername: user.discordUsername || null,
    existingTicketChannelId: channelId,
    postProjectSummary: Boolean((postProjectSummary || linkExistingTicketOnly) && channelId),
    linkExistingTicketOnly: Boolean(linkExistingTicketOnly && channelId),
  };
}
