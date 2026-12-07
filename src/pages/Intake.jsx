import React, { useState, useEffect } from "react";
import { useSearchParams, Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { getSession, apiBase } from "../auth.js";
import { SERVICES } from "../services.js";
import { buildLoginPath, buildServiceIntakePath, clearStoredTicketLink, getTicketChannelId } from "../ticket-link.js";
import { getStoredReferralCode, withReferralQuery } from "../referral.js";

const DISCORD_URL = "https://discord.gg/G5cTHe87uQ";
const CALENDLY_URL = "https://calendly.com/benedictadogbo13";
const WEBHOOK_URL = import.meta.env.VITE_DISCORD_WEBHOOK_URL || "";
const LEAD_BACKUP_KEY = "tr_agency_lead_backups";

function getPriceForService(serviceName) {
  for (const cat of SERVICES) {
    for (const item of cat.items) {
      if (item.name === serviceName) return item.price;
    }
  }
  return "Custom";
}

function saveLeadBackup(payload) {
  try {
    const existing = JSON.parse(localStorage.getItem(LEAD_BACKUP_KEY) || "[]");
    existing.push(payload);
    localStorage.setItem(LEAD_BACKUP_KEY, JSON.stringify(existing.slice(-50)));
  } catch {}
}

function redirectToDiscord() {
  try {
    if (window.top && window.top !== window.self) {
      window.top.location.href = DISCORD_URL;
      return;
    }
  } catch {
    window.open(DISCORD_URL, "_blank", "noopener");
    return;
  }
  window.location.replace(DISCORD_URL);
}

async function fireWebhook(payload) {
  if (!WEBHOOK_URL) return { ok: false, reason: "no_webhook_configured" };
  const body = JSON.stringify({
    username: "T/R Intake — Safety Net",
    content: "**New Lead Submission** — admin-leads",
    embeds: [
      {
        title: `New Intake — ${payload.service}`,
        color: 0x38bdf8,
        fields: [
          { name: "Project ID", value: payload.projectId || "—", inline: true },
          { name: "Name", value: payload.name || "—", inline: true },
          { name: "Email", value: payload.email || "—", inline: true },
          { name: "Project URL", value: payload.projectUrl || "—", inline: true },
          { name: "Project Type", value: payload.projectType || "—", inline: true },
          { name: "Current Stage", value: payload.stage || "—", inline: true },
          { name: "Referral Source", value: payload.referralSource, inline: true },
          ...(payload.promoterCode ? [{ name: "Promoter Code", value: payload.promoterCode, inline: true }] : []),
          { name: "Service", value: payload.service, inline: false },
          { name: "Main Issue / Goal", value: payload.mainIssue || "—", inline: false },
        ],
        footer: { text: "T/R Agency · Safety Net Webhook" },
        timestamp: payload.submittedAt,
      },
    ],
  });
  for (let i = 0; i < 2; i++) {
    try {
      const res = await fetch(WEBHOOK_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        keepalive: true,
      });
      if (res.ok) return { ok: true };
    } catch {}
  }
  return { ok: false, reason: "webhook_failed" };
}

async function saveProject(payload, token) {
  const url = `${apiBase}/api/projects`;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    return { ...json, __debugUrl: url, __debugStatus: res.status };
  } catch (err) {
    return { ok: false, error: `Network error calling ${url}: ${err.message}`, __debugUrl: url };
  }
}

async function getDiscordStatus(token) {
  const response = await fetch(`${apiBase}/api/auth/discord/status`, { credentials: "include", headers: { Authorization: `Bearer ${token}` } });
  return response.json();
}

async function startDiscordConnect(token, returnTo, projectId) {
  const query = new URLSearchParams({ return_to: returnTo, project_id: projectId });
  const response = await fetch(`${apiBase}/api/auth/discord/start-token?${query}`, { headers: { Authorization: `Bearer ${token}` } });
  const result = await response.json();
  if (!result?.ok || !result.handoff) return result;
  const startQuery = new URLSearchParams({ handoff: result.handoff, return_to: returnTo });
  window.location.assign(`${apiBase}/api/auth/discord/start?${startQuery}`);
  return { ok: true };
}

function CalendlyModal({ onClose }) {
  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = ""; };
  }, []);

  return (
    <div
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      style={{
        position: "fixed", inset: 0, zIndex: 1000,
        background: "rgba(2,4,8,0.88)", backdropFilter: "blur(10px)",
        display: "flex", alignItems: "flex-end", justifyContent: "center",
      }}
    >
      <div className="calendly-panel">
        <div className="calendly-panel-header">
          <div>
            <span className="drawer-badge">Book a Call</span>
            <h3 style={{ margin: "6px 0 0", fontSize: 18, fontWeight: 800, color: "#f1f5f9" }}>
              Book an Operational Call
            </h3>
          </div>
          <button
            className="drawer-close"
            onClick={onClose}
            aria-label="Close"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className="calendly-frame-wrap">
          <iframe
            src={CALENDLY_URL}
            width="100%"
            height="100%"
            frameBorder="0"
            title="Book an Operational Call"
          />
        </div>
      </div>
    </div>
  );
}

function InitializedScreen({ projectId, onDiscord, onConnectDiscord, onPortal, discordState, onRetryDiscord }) {
  return (
    <div className="initialized-screen">
      <div className="init-icon">
        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z"/>
        </svg>
      </div>
      <div className="init-tag">// Project Initialized</div>
      <h2 className="init-id">{projectId}</h2>
      <p className="init-msg">
        Your project has been initialized — check your portal to see your full project details and timeline.
      </p>
      <p className="init-msg-sub">
        Where would you like to go next?
      </p>
      <div className="init-steps">
        <div className="init-step done"><span>✓</span> Project record created</div>
        <div className="init-step done"><span>✓</span> Team notification sent</div>
        <div className="init-step done"><span>✓</span> Portal updated</div>
      </div>
      {discordState?.needs_connect ? (
        <div style={{ margin: "18px auto", maxWidth: 420, padding: "14px 16px", borderRadius: 9, background: "#ffffff08", border: "1px solid #ffffff12", textAlign: "left" }}>
          <div style={{ color: "#fff", fontSize: 13, lineHeight: 1.5, marginBottom: 12 }}>Connect Discord to open your private support chat. We only use this to open your chat. We can't see your messages or DMs.</div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="btn btn-outline" onClick={onConnectDiscord}>Connect Discord</button>
            <button className="btn btn-ghost btn-sm" onClick={onPortal}>Skip, use Portal chat instead</button>
          </div>
        </div>
      ) : (
        <div className="init-button-group">
          <button className="btn btn-primary" onClick={onPortal}>
            💬 Chat in Portal
            <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M5 12h14M13 5l7 7-7 7"/></svg>
          </button>
          <button className="btn btn-outline" onClick={onDiscord} disabled={discordState?.loading}>
            {discordState?.loading ? "Opening Discord…" : "Chat in Discord"}
            <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M5 12h14M13 5l7 7-7 7"/></svg>
          </button>
        </div>
      )}
      {discordState?.status === "needs_join" && <p className="init-note" style={{ color: "#ffaa00" }}>
        Join our server first: <a href={import.meta.env.VITE_DISCORD_INVITE_URL || DISCORD_URL} target="_blank" rel="noreferrer">Join Discord</a>. <button className="btn btn-ghost btn-sm" onClick={onRetryDiscord}>I've joined, continue</button>
      </p>}
      {discordState?.status === "staff_only" && <p className="init-note" style={{ color: "#ffaa00" }}>Your ticket was created for staff. Join Discord to access the private client channel.</p>}
      {discordState?.error && <p className="init-note" style={{ color: "#ff6b6b" }}>Discord ticket failed{discordState?.code ? ` [${discordState.code}]` : ""}{discordState?.reason ? ` (${discordState.reason})` : ""}: {discordState.error}. Portal chat is still available.</p>}
      <p className="init-note">
        You can access both chat and Discord anytime from your portal. Chat is available 24/7, or continue to Discord for real-time support.
      </p>
    </div>
  );
}

export default function Intake() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { session } = useAuth();
  const presetService = params.get("service") || "";
  const ticketChannelId = getTicketChannelId(window.location.search);

  const [name, setName] = useState(session?.name || "");
  const [projectUrl, setProjectUrl] = useState("");
  const [projectType, setProjectType] = useState("");
  const [stage, setStage] = useState("Idea");
  const [mainIssue, setMainIssue] = useState("");
  const [referral, setReferral] = useState("Official Website");
  const [code, setCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [initialized, setInitialized] = useState(false);
  const [projectId, setProjectId] = useState("");
  const [calendlyOpen, setCalendlyOpen] = useState(false);
  const [discordState, setDiscordState] = useState({});
  const [discordConnected, setDiscordConnected] = useState(false);

  useEffect(() => {
    const s = getSession();
    if (!s?.token) return;
    getDiscordStatus(s.token).then((result) => setDiscordConnected(Boolean(result.connected))).catch(() => {});
  }, [session]);

  if (!session) {
    return (
      <section className="intake page-pad-top">
        <div className="container">
          <div className="auth-gate">
            <div className="section-tag">// Smart Intake</div>
            <h2>Operational Access Required</h2>
            <p>
              You need a free operational account to submit a project intake.
              This keeps your details secure and routed correctly to our team.
            </p>
            <div className="auth-gate-actions">
              <button className="btn btn-primary" onClick={() => navigate(buildLoginPath(buildServiceIntakePath(presetService, ticketChannelId)))}>
                Sign In or Create Account
                <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M5 12h14M13 5l7 7-7 7" />
                </svg>
              </button>
              <Link to="/services" className="back-link">← Back to services</Link>
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (initialized) {
    return (
      <section className="intake page-pad-top">
        <div className="container">
          <InitializedScreen
            projectId={projectId}
            discordState={discordState}
            onDiscord={openDiscordTicket}
            onConnectDiscord={connectDiscord}
            onRetryDiscord={openDiscordTicket}
            onPortal={() => navigate("/portal", { state: { openChat: true, projectId: projectId } })}
          />
        </div>
      </section>
    );
  }

  async function openDiscordTicket() {
    const s = getSession();
    if (!s?.token) return;
    if (!discordConnected) {
      setDiscordState({ needs_connect: true });
      return;
    }
    setDiscordState({ loading: true });
    try {
      const response = await fetch(`${apiBase}/api/projects/${projectId}/ticket`, { method: "POST", headers: { Authorization: `Bearer ${s.token}` } });
      const result = await response.json();
      if (result.url) window.open(result.url, "_blank", "noopener");
      setDiscordState({ ...result, loading: false });
    } catch (error) { setDiscordState({ loading: false, error: error.message }); }
  }

  function connectDiscord() {
    const s = getSession();
    if (!s?.token) return;
    setDiscordState({ loading: true });
    const portalParams = new URLSearchParams({ discord_action: "chat", project_id: projectId });
    if (ticketChannelId) portalParams.set("ticket", ticketChannelId);
    const returnTo = withReferralQuery(`/portal?${portalParams}`, getStoredReferralCode());
    startDiscordConnect(s.token, returnTo, projectId)
      .then((result) => { if (!result?.ok) setDiscordState({ error: result?.error || "Discord linking is unavailable." }); })
      .catch((error) => setDiscordState({ error: error.message || "Discord linking is unavailable." }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setSubmitError("");

    const s = getSession();

    // ── Guard: if session/token is missing, stop immediately ────────────────
    if (!s?.token) {
      setSubmitError("Your session has expired. Please sign in again.");
      setSubmitting(false);
      navigate(buildLoginPath(buildServiceIntakePath(presetService, ticketChannelId)));
      return;
    }

    const price = getPriceForService(presetService);

    const payload = {
      service: presetService || "Custom QA Solutions",
      price,
      name,
      email: session.email,
      projectUrl,
      projectType,
      stage,
      mainIssue,
      referralSource: referral,
      promoterCode: referral === "Promoter Code" ? code : null,
      referralCode: getStoredReferralCode(),
      existingTicketChannelId: ticketChannelId,
      submittedAt: new Date().toISOString(),
    };

    const backupPayload = { ...payload };
    delete backupPayload.referralCode;
    saveLeadBackup(backupPayload);

    const [webhookResult, projectResult] = await Promise.all([
      fireWebhook(payload),
      saveProject(payload, s.token),
    ]);

    if (!webhookResult.ok) console.error("[T/R Intake] Webhook failed:", webhookResult.reason);

    // ── CRITICAL FIX: only show success if the project ACTUALLY saved ───────
    // Previously this always ran regardless of success/failure, showing a
    // fake "TR-2026-XXXX" ID even when nothing was saved to the database.
    if (!projectResult?.ok || !projectResult?.project?.id) {
      console.error("[T/R Intake] Project save failed:", projectResult?.error || "unknown error");

      if (projectResult?.error === "Unauthorized.") {
        setSubmitError("Your session has expired. Please sign in again.");
        setSubmitting(false);
        navigate(buildLoginPath(buildServiceIntakePath(presetService, ticketChannelId)));
        return;
      }

setSubmitError(
  `${projectResult?.error || "Unknown error"} | URL: ${projectResult?.__debugUrl} | Status: ${projectResult?.__debugStatus}`
);
      setSubmitting(false);
      return;
    }

    setProjectId(projectResult.project.id);
    if (ticketChannelId) {
      let linkResult = null;
      let sentToTicketService = false;
      try {
        sentToTicketService = true;
        console.info("[ticket/link]", { event: "service_request", ticketParamCaptured: "yes", savedOnProject: projectResult.project.existingTicketChannelId ? "yes" : "no", sentToTicketService: "yes" });
        const response = await fetch(`${apiBase}/api/projects/${encodeURIComponent(projectResult.project.id)}/ticket/link`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${s.token}` },
          body: JSON.stringify({}),
        });
        linkResult = await response.json();
        setDiscordState({ ...linkResult, loading: false });
        console.info("[ticket/link]", { event: "service_result", ticketParamCaptured: "yes", savedOnProject: projectResult.project.existingTicketChannelId ? "yes" : "no", sentToTicketService: "yes", serviceResultStatus: linkResult?.status || "error" });
        if (linkResult?.channelId && linkResult?.url) {
          // The server returns the canonical channel after validating the link;
          // subsequent portal clicks use that persisted project channel ID.
          console.info("[ticket/link]", {
            event: "project_linked",
            ticketParamCaptured: "yes",
            savedOnProject: "yes",
            sentToTicketService: sentToTicketService ? "yes" : "no",
            serviceResultStatus: linkResult.status || "unknown",
          });
        }
      } catch (error) {
        console.warn("[ticket/link]", {
          event: "service_call_failed",
          ticketParamCaptured: "yes",
          savedOnProject: projectResult.project.existingTicketChannelId ? "yes" : "no",
          sentToTicketService: sentToTicketService ? "yes" : "no",
          serviceResultStatus: "unavailable",
        });
      }
      if (!sentToTicketService || !linkResult?.ok) {
        console.warn("[ticket/link]", {
          event: "link_not_completed",
          ticketParamCaptured: "yes",
          savedOnProject: projectResult.project.existingTicketChannelId ? "yes" : "no",
          sentToTicketService: sentToTicketService ? "yes" : "no",
          serviceResultStatus: linkResult?.status || "error",
        });
      }
      clearStoredTicketLink();
    }
    setInitialized(true);
    setSubmitting(false);
  }

  return (
    <section className="intake page-pad-top">
      <div className="container">

        <div className="consult-block">
          <div className="consult-block-left">
            <span className="section-tag">// Live Operations</span>
            <h3>Start Live Consult</h3>
            <p>Need direct technical discussion, project evaluation, or operational guidance?</p>
          </div>
          <button className="btn btn-outline consult-btn" onClick={() => setCalendlyOpen(true)}>
            Book Operational Consult
            <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="M5 12h14M13 5l7 7-7 7" />
            </svg>
          </button>
        </div>

        <div className="intake-wrap">
          <div className="intake-side">
            <div className="section-tag">// Smart Intake</div>
            <h2>Tell us about your project.</h2>
            <p className="lead-sm">
              Submissions route to our Discord <strong>Command Center</strong>. A real-time
              ping also fires to our private <strong>#admin-leads</strong> channel — your
              details never get lost.
            </p>
            <ul className="step-list">
              <li>
                <span className="step-n">1</span>
                <div><strong>Submit</strong><em>Form posts to the operations channel.</em></div>
              </li>
              <li>
                <span className="step-n">2</span>
                <div><strong>Portal Updated</strong><em>Your project appears in your dashboard.</em></div>
              </li>
              <li>
                <span className="step-n">3</span>
                <div><strong>Choose Your Path</strong><em>Chat in portal or Discord Command Center.</em></div>
              </li>
            </ul>
            <Link to="/portal" className="back-link">← Back to portal</Link>
          </div>

          <form className="intake-form" onSubmit={handleSubmit}>
            <div className="form-head">
              <h3>Smart Intake</h3>
              <div className="modal-svc">
                {presetService ? `// ${presetService}` : "// Custom & Enterprise"}
              </div>
              {!presetService && (
                <p style={{ color: "#8899aa", fontSize: 12, margin: "6px 0 0" }}>
                  Just have a question? Open a ticket in our Discord.
                </p>
              )}
            </div>

            {submitError && (
              <div style={{
                background: "#ff444411", border: "1px solid #ff444433",
                borderRadius: 8, padding: "10px 14px", color: "#ff6b6b",
                fontSize: 13, marginBottom: 4,
              }}>
                {submitError}
              </div>
            )}

            <div className="field">
              <label>Full Name</label>
              <input type="text" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Your full name" />
            </div>

            <div className="field">
              <label>Project URL / Link</label>
              <input type="text" value={projectUrl} onChange={(e) => setProjectUrl(e.target.value)} placeholder="https://your-project.com or Play Store link" />
            </div>

            <div className="field">
              <label>Project Type</label>
              <input type="text" required value={projectType} onChange={(e) => setProjectType(e.target.value)} placeholder="e.g. Mobile App, Web App, E-commerce..." />
            </div>

            <div className="field">
              <label>Current Stage</label>
              <select value={stage} onChange={(e) => setStage(e.target.value)}>
                <option>Idea</option>
                <option>MVP</option>
                <option>Closed Testing</option>
                <option>Live Product</option>
                <option>Scaling</option>
              </select>
            </div>

            <div className="field">
              <label>Main Issue / Goal</label>
              <textarea required rows={4} value={mainIssue} onChange={(e) => setMainIssue(e.target.value)} placeholder="Describe your main challenge or what you want to achieve..." />
            </div>

            <div className="field">
              <label>Referral Source</label>
              <select value={referral} onChange={(e) => setReferral(e.target.value)}>
                <option>Official Website</option>
                <option>Promoter Code</option>
              </select>
            </div>

            {referral === "Promoter Code" && (
              <div className="field">
                <label>Promoter Code</label>
                <input type="text" required value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="e.g. MK101" />
              </div>
            )}

            <div className="notice">
              <strong>What Happens Next?</strong>
              After submission, choose to chat in your portal or join our Discord Command Center. Both keep you connected to our ops team.
            </div>

            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? "Initializing…" : "Submit & Initialize Project"}
              <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M5 12h14M13 5l7 7-7 7" />
              </svg>
            </button>
          </form>
        </div>
      </div>

      {calendlyOpen && <CalendlyModal onClose={() => setCalendlyOpen(false)} />}
    </section>
  );
}
