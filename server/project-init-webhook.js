import { normalizeReferralCode } from "./referral.js";

export function buildProjectInitializationWebhook(project = {}, referralCode = null) {
  return {
    username: "T&R Labs Intake — System",
    content: "**New Project Initialized** — admin-leads",
    embeds: [
      {
        title: `🚀 Project Initialized — ${project.service || "General Consult"}`,
        color: 0x38bdf8,
        fields: [
          { name: "Project ID", value: String(project.id || "—"), inline: true },
          { name: "Name", value: project.name || "—", inline: true },
          { name: "Email", value: project.email || "—", inline: true },
          { name: "Project URL", value: project.projectUrl || "—", inline: true },
          { name: "Project Type", value: project.projectType || "—", inline: true },
          { name: "Current Stage", value: project.stage || "—", inline: true },
          { name: "Referral Source", value: project.referralSource || "—", inline: true },
          { name: "Referral", value: normalizeReferralCode(referralCode) || "none", inline: true },
          ...(project.promoterCode
            ? [{ name: "Promoter Code", value: String(project.promoterCode), inline: true }]
            : []),
          { name: "Service", value: project.service || "General Consult", inline: false },
          { name: "Main Issue / Goal", value: project.mainIssue || "—", inline: false },
        ],
        footer: { text: "T&R Labs · Project Initialization" },
        timestamp: project.submittedAt || new Date().toISOString(),
      },
    ],
  };
}
