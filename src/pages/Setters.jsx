import React, { useEffect, useState } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { apiBase, getSession } from "../auth.js";
import { useAuth } from "../context/AuthContext.jsx";
import { setterErrorText, setterNetworkError } from "../setter-errors.js";
import "../setter-program.css";

const tabs = ["Applications", "Active setters", "Leads", "Check-ins", "Payouts", "Settings"];
const defaultSettings = { pay_per_qualified_lead: 5, weekly_lead_cap: 10, payout_minimum: 15, checkin_pause_days: 3, time_zones: ["UTC", "America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles", "Europe/London", "Europe/Berlin", "Africa/Lagos", "Asia/Dubai", "Asia/Kolkata", "Asia/Singapore", "Australia/Sydney"], application_questions: [
  { id: "full_name", label: "Full name", type: "text", required: true },
  { id: "discord_username", label: "Discord username", type: "text", required: true },
  { id: "platforms", label: "Which platforms will you use? Select all that apply", type: "multiselect", required: true, options: ["X (Twitter)", "Facebook", "Telegram", "Instagram", "Discord", "Other"] },
  { id: "other_platforms", label: "Please list the other platform(s)", type: "textarea", required: true, showWhen: { field: "platforms", includes: "Other" } },
  { id: "platforms_account_age", label: "How old are your accounts on these platforms?", type: "textarea", required: true },
  { id: "outreach_experience", label: "Tell us about your outreach experience", type: "textarea", required: true },
  { id: "time_zone", label: "Time zone", type: "select", required: true },
  { id: "why_join", label: "Why do you want to join?", type: "textarea", required: true },
  { id: "agree_rules", label: "I agree to the setter rules", type: "checkbox", required: true },
], stage_names: [], message_templates: {}, discord_ids: {}, invite_expiry_hours: 72, invite_max_uses: 1, training_required_before_logging: false };

Object.assign(defaultSettings, {
  discord_ids: { guild: "", setter_role: "", setter_category: "", invite_channel: "", training_channel: "", guide_channel: "", checkin_channel: "" },
  invite_expiry_days: 7,
  invite_max_uses: 1,
  training_link: "https://portal.trlabs.tech/setters",
  channel_name_pattern: "setter-{username}",
  stage_names: ["Applied", "Approved", "Invited", "Joined", "Connected", "Onboarded", "Active", "Paused", "Removed"],
  message_templates: {
    approval: "Welcome {{name}} — you are approved as setter {{code}}. Referral: {{referral_link}}. Log leads: {{log_link}}. Check-ins: {{checkin_link}}. Discord invite: {{invite_link}}.",
    decline: "Thanks for applying, {{name}}. We are unable to approve your application at this time.",
    next_steps: "Next steps for {{name}} ({{code}}): join Discord using {{invite_link}}. Your dashboard is coming soon.",
    welcome: "Welcome {{mention}}! Your setter code is {{code}}. Training: {{training_link}}. Guide channel: {{guide_channel}}. Check-in channel: {{checkin_channel}}. Log leads: {{log_link}}. Referral: {{referral_link}}.",
  },
});

function normalizeApplicationQuestions(configuredQuestions) {
  const questions = Array.isArray(configuredQuestions) && configuredQuestions.length ? configuredQuestions.map((question) => ({ ...question })) : [...defaultSettings.application_questions];
  const defaults = defaultSettings.application_questions;
  const platformQuestion = defaults.find((question) => question.id === "platforms");
  const otherQuestion = defaults.find((question) => question.id === "other_platforms");
  const accountAgeQuestion = defaults.find((question) => question.id === "platforms_account_age");
  let platformIndex = questions.findIndex((question) => question.id === "platforms");
  if (platformIndex < 0) {
    const legacyIndex = questions.findIndex((question) => question.id === "platforms_account_age");
    platformIndex = legacyIndex < 0 ? questions.findIndex((question) => question.id === "discord_username") + 1 : legacyIndex;
    if (platformIndex < 0) platformIndex = questions.length;
    questions.splice(platformIndex, 0, platformQuestion);
  } else {
    const existing = questions[platformIndex];
    const legacyOptions = ["X (formerly Twitter)", "Discord", "Facebook", "Other"];
    const hasCustomOptions = Array.isArray(existing.options) && existing.options.length && JSON.stringify(existing.options) !== JSON.stringify(legacyOptions);
    questions[platformIndex] = { ...platformQuestion, ...existing, type: "multiselect", options: hasCustomOptions ? existing.options : platformQuestion.options };
  }
  const otherIndex = questions.findIndex((question) => question.id === "other_platforms");
  if (otherIndex < 0) questions.splice(platformIndex + 1, 0, otherQuestion);
  else questions[otherIndex] = otherQuestion;
  const accountAgeIndex = questions.findIndex((question) => question.id === "platforms_account_age");
  if (accountAgeIndex >= 0) questions[accountAgeIndex] = accountAgeQuestion;
  return questions;
}

function api(path, options = {}) {
  const session = getSession();
  const headers = { ...(options.body ? { "Content-Type": "application/json" } : {}), ...(session?.token ? { Authorization: `Bearer ${session.token}` } : {}) };
  return fetch(`${apiBase}${path}`, { ...options, headers: { ...headers, ...(options.headers || {}) } }).then(async (res) => ({ response: res, data: await res.json().catch(() => ({})) }));
}
function Card({ children, className = "" }) { return <div className={`setter-card ${className}`}>{children}</div>; }
function Badge({ children, tone = "cyan" }) { return <span className={`setter-badge ${tone}`}>{children}</span>; }
function SectionTitle({ eyebrow, title, children }) { return <header className="setter-section-title"><div><span className="setter-eyebrow">// {eyebrow}</span><h1>{title}</h1></div>{children}</header>; }
function ErrorCard({ message, onRetry }) { return <Card><p className="setter-error" role="alert">{message}</p>{onRetry && <button type="button" className="setter-secondary" onClick={onRetry}>Retry</button>}</Card>; }

function PublicPage({ config }) {
  return <main className="setter-page"><div className="setter-container">
    <SectionTitle eyebrow="Setter program" title="Setters Wanted"><Badge>Now accepting applications</Badge></SectionTitle>
    <Card className="setter-hero-card"><p className="setter-kicker">A practical way to help developers find real testers</p><h2>Turn useful outreach into weekly earnings.</h2><p>Setters connect developers with relevant people who can genuinely test their apps. No hype, no income guarantees, and no wallet needed to apply.</p><div className="setter-stat-row"><div><strong>${config?.settings?.pay_per_qualified_lead ?? 5}</strong><span>per qualified lead</span></div><div><strong>{config?.settings?.weekly_lead_cap ?? 10}</strong><span>weekly leads to start</span></div><div><strong>USDT</strong><span>paid weekly</span></div></div><Link className="setter-primary" to="/setters?apply=1">Apply to become a setter <span>→</span></Link></Card>
    <div className="setter-grid two"><Card><span className="setter-eyebrow">01 — What you do</span><h3>Find the right people</h3><p>Use the platforms you already understand, share honest context, and log leads that match the qualification checklist.</p></Card><Card><span className="setter-eyebrow">02 — What we need</span><h3>Consistency over volume</h3><p>Clear communication, respectful outreach, and accurate links matter more than sending a high number of messages.</p></Card></div>
    <Card><span className="setter-eyebrow">How it works</span><div className="setter-steps">{["Apply and tell us about your outreach", "We review your answers", "Get your setter code and next steps", "Share qualified leads and check in", "Earn based on approved leads"].map((step, i) => <div className="setter-step" key={step}><b>0{i + 1}</b><span>{step}</span></div>)}</div></Card>
    <div className="setter-grid two"><Card><span className="setter-eyebrow">Good fit</span><ul><li>You already participate in relevant communities</li><li>You can communicate clearly and respectfully</li><li>You can keep simple records and follow up</li></ul></Card><Card><span className="setter-eyebrow">Please do not</span><ul><li>Spam, mislead, impersonate, or promise rewards</li><li>Submit duplicates or people who are not relevant</li><li>Guarantee income or app approval to anyone</li></ul></Card></div>
    <Card><span className="setter-eyebrow">FAQ</span><details open><summary>Is income guaranteed?</summary><p>No. Earnings depend on the number of leads that meet the qualification rules and are approved.</p></details><details><summary>Do I need a crypto wallet to apply?</summary><p>No. Wallet details are collected only after approval.</p></details><details><summary>How will you contact me?</summary><p>We will message you on Discord after review.</p></details></Card>
  </div></main>;
}

function LoginPrompt() { return <Card className="setter-login-prompt"><span className="setter-eyebrow">Step 1 of 2</span><h2>Sign in to apply</h2><p>Use the existing portal login with Google, GitHub, or Discord. After sign-in, the application form opens automatically and stays connected to your account.</p><Link className="setter-primary" to="/login?next=%2Fsetters%3Fapply%3D1">Sign in and continue →</Link></Card>; }

function OnboardingView({ setter, accountDiscordLinked, onRefresh, config }) {
  const location = useLocation();
  const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const [notMember, setNotMember] = useState(false); const [autoCompleteStarted, setAutoCompleteStarted] = useState(false);
  const params = new URLSearchParams(location.search);
  const callbackError = params.get("discord") === "failed" ? (params.get("reason") || "oauth_failed") : "";
  const isDone = setter.status === "Onboarded" && Boolean(setter.private_channel_url);
  const hasIdentity = Boolean(setter.discord_id);
  const joinedAck = Boolean(setter.join_acknowledged_at);
  const stepIndex = isDone ? 4 : setter.status === "Connected" ? 3 : setter.status === "Joined" ? 2 : setter.status === "Invited" ? (joinedAck ? 2 : 1) : accountDiscordLinked ? 2 : 0;
  const steps = ["Approved", "Join the server", "Connect Discord", "Private channel", "Done"];

  async function post(path, body = {}) {
    setBusy(true); setError("");
    try {
      const result = await api(path, { method: "POST", body: JSON.stringify(body) });
      if (!result.response.ok || !result.data.ok) {
        const code = result.data.code || "request_failed";
        throw new Error(`${code}: ${result.data.error || "Please retry this step."}`);
      }
      setNotMember(result.data.status === "not_member");
      if (result.data.status !== "not_member") onRefresh?.();
      return result.data;
    } catch (requestError) {
      const message = requestError.message || "network_error: Please retry this step.";
      setError(message.includes(":") ? message : `network_error: ${message}`);
      return null;
    } finally { setBusy(false); }
  }

  useEffect(() => {
    if (params.get("discord") !== "connected" || !setter.discord_id || autoCompleteStarted) return;
    setAutoCompleteStarted(true);
    window.history.replaceState({}, "", `${location.pathname}`);
    post("/api/setters/onboarding/complete");
  }, [setter.discord_id, autoCompleteStarted]);

  async function connectDiscord() {
    setBusy(true); setError("");
    try {
      const result = await api("/api/auth/discord/setter-start-token?return_to=%2Fsetters");
      if (!result.response.ok || !result.data.ok || !result.data.handoff) throw new Error(`${result.data.code || "oauth_start_failed"}: ${result.data.error || "Unable to start Discord linking."}`);
      window.location.assign(`${apiBase}/api/auth/discord/setter-start?handoff=${encodeURIComponent(result.data.handoff)}`);
    } catch (requestError) { setError(requestError.message?.includes(":") ? requestError.message : `network_error: ${requestError.message || "Unable to start Discord linking."}`); setBusy(false); }
  }

  async function getInvite() {
    const result = await post("/api/setters/onboarding/invite");
    if (result?.inviteUrl) window.location.assign(result.inviteUrl);
  }

  return <main className="setter-page setter-onboarding-page"><div className="setter-container">
    <SectionTitle eyebrow="Your Setter onboarding" title="Get set up on Discord"><Badge tone={isDone ? "green" : "gold"}>{setter.status}</Badge></SectionTitle>
    <Card>
      <div className="setter-timeline">{steps.map((step, index) => <div className={`setter-timeline-item ${index <= stepIndex ? "active" : ""}`} key={step}><span>{index + 1}</span><div><strong>{step}</strong><small>{index === 0 ? `Setter code ${setter.setter_code}` : index === 1 ? "Join our server to continue" : index === 2 ? "Link the Discord account you joined with" : index === 3 ? "Your private Setter channel" : "Your onboarding is complete"}</small></div></div>)}</div>
      {setter.discord_username_mismatch && <p className="setter-warning"><Badge tone="gold">Discord mismatch</Badge> Your connected Discord username differs from your application answer. An admin will review it; you can continue.</p>}
      {notMember && <p className="setter-warning" role="status">You haven't joined yet. Use your invite, join the server, then retry verification.</p>}
      {callbackError && <p className="setter-error" role="alert">Discord connection failed ({callbackError}). Retry the connection step.</p>}
      {error && <p className="setter-error" role="alert">{error}</p>}
      {setter.onboarding_error_code && !error && <p className="setter-error" role="alert">Last error: {setter.onboarding_error_code}</p>}
      {isDone ? <><p className="setter-note">Your Setter role is assigned and your private channel is ready.</p><a className="setter-primary" href={setter.private_channel_url} target="_blank" rel="noreferrer">Open your private channel →</a></>
        : setter.status === "Connected" ? <><p className="setter-note">Your membership is verified. We’re creating your private channel.</p><button type="button" className="setter-primary" disabled={busy} onClick={() => post("/api/setters/onboarding/complete")}>{busy ? "Retrying…" : "Retry private channel →"}</button></>
          : stepIndex === 0 ? <><p className="setter-note">Join our server, or connect directly if you’re already a member.</p><div className="setter-onboarding-actions"><button type="button" className="setter-secondary" disabled={busy} onClick={connectDiscord}>{accountDiscordLinked ? "Connect Discord" : "Already a member? Connect"}</button><button type="button" className="setter-primary" disabled={busy} onClick={getInvite}>{busy ? "Getting invite…" : "Get my invite →"}</button></div></>
            : stepIndex === 1 ? <><p className="setter-note">Step 1: Join our Discord server. After joining, tell us so we can connect your account.</p><button type="button" className="setter-primary" disabled={busy} onClick={getInvite}>{busy ? "Opening invite…" : setter.invite_url ? "Open my invite →" : "Get my invite →"}</button><button type="button" className="setter-secondary" disabled={busy} onClick={() => post("/api/setters/onboarding/ack-joined")}>I’ve joined</button>{hasIdentity && <button type="button" className="setter-secondary" disabled={busy} onClick={() => post("/api/setters/onboarding/complete")}>Retry membership check</button>}</>
              : stepIndex === 2 ? <><p className="setter-note">We only need your Discord username to open your private channel. We can't see your messages or DMs.</p><button type="button" className="setter-primary" disabled={busy} onClick={connectDiscord}>{busy ? "Opening Discord…" : hasIdentity ? "Reconnect Discord →" : "Connect Discord →"}</button>{notMember && <button type="button" className="setter-secondary" disabled={busy} onClick={getInvite}>Get my invite</button>}</>
                : <><p className="setter-note">Connect Discord first. Once we verify that you joined, we’ll create your private channel automatically.</p><button type="button" className="setter-primary" disabled={busy} onClick={connectDiscord}>Connect Discord →</button></>}
    </Card>
    {config?.training_link && <p className="setter-muted">Training link: <a href={config.training_link} target="_blank" rel="noreferrer">{config.training_link}</a></p>}
    {(error || notMember || setter.onboarding_error_code) && <button type="button" className="setter-secondary" disabled={busy} onClick={() => post("/api/setters/onboarding/complete")}>{busy ? "Retrying…" : "Retry"}</button>}
  </div></main>;
}

function ApplicantView() {
  const [data, setData] = useState(null); const [config, setConfig] = useState(defaultSettings); const [answers, setAnswers] = useState({}); const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const [loadError, setLoadError] = useState(""); const [reload, setReload] = useState(0); const [done, setDone] = useState(false); const wantsApply = new URLSearchParams(useLocation().search).has("apply");
  useEffect(() => { Promise.all([api("/api/setters/me"), api("/api/setters/config")]).then(([me, cfg]) => { if (!me.response.ok || !me.data.ok) throw new Error(setterErrorText(me, "GET /api/setters/me")); if (!cfg.response.ok || !cfg.data.ok) throw new Error(setterErrorText(cfg, "GET /api/setters/config")); setData(me.data); if (cfg.data.settings) setConfig({ ...defaultSettings, ...cfg.data.settings, application_questions: normalizeApplicationQuestions(cfg.data.settings.application_questions) }); setLoadError(""); }).catch((requestError) => { console.error("[Setters] applicant data request failed:", requestError); setLoadError(requestError.message?.startsWith("Error ") ? requestError.message : setterNetworkError(requestError, "GET /api/setters/me, GET /api/setters/config")); }); }, [reload]);
  if (loadError) return <main className="setter-page"><div className="setter-container"><ErrorCard message={loadError} onRetry={() => { setLoadError(""); setReload((value) => value + 1); }} /></div></main>;
  if (data?.setter) return <OnboardingView setter={data.setter} accountDiscordLinked={data.accountDiscordLinked} onRefresh={() => setReload((value) => value + 1)} config={config} />;
  if (data?.application) { const a = data.application; const status = a.status; return <main className="setter-page"><div className="setter-container"><SectionTitle eyebrow="Your setter application" title="Application status"><Badge tone={status === "declined" ? "red" : status === "approved" ? "green" : "gold"}>{status}</Badge></SectionTitle><Card><div className="setter-timeline">{["Applied", "Under review", status === "declined" ? "Declined" : "Approved"].map((step, i) => <div className={`setter-timeline-item ${i <= (status === "approved" ? 2 : status === "declined" ? 2 : 1) ? "active" : ""}`} key={step}><span>{i + 1}</span><div><strong>{step}</strong><small>{i === 0 ? new Date(a.applied_at).toLocaleDateString() : i === 1 ? "Our team reviews each application" : status === "approved" ? "Your setter code is ready" : a.decline_reason || a.admin_message || "We will be in touch"}</small></div></div>)}</div><p className="setter-note">{status === "approved" ? "Your Setter onboarding will appear here." : "We'll message you on Discord with the next steps."}</p></Card></div></main>; }
  if (!wantsApply) return <PublicPage config={{ settings: config }} />;
  const questions = normalizeApplicationQuestions(config.application_questions);
  function update(key, value) { setAnswers((old) => ({ ...old, [key]: value })); }
  function toggleSelection(key, option, checked) { update(key, checked ? [...new Set([...(answers[key] || []), option])] : (answers[key] || []).filter((value) => value !== option)); }
  async function submit(e) { e.preventDefault(); setError(""); if (!Array.isArray(answers.platforms) || !answers.platforms.length) { setError("Select at least one platform you will use."); return; } if (answers.platforms.includes("Other") && !String(answers.other_platforms || "").trim()) { setError("Please list the other platform(s) you will use."); return; } setBusy(true); try { const result = await api("/api/setters/applications", { method: "POST", body: JSON.stringify({ answers }) }); if (!result.response.ok || !result.data.ok) setError(setterErrorText(result, "POST /api/setters/applications")); else { setDone(true); setData({ application: result.data.application, role: "client" }); } } catch (submitError) { console.error("[Setters] application submit failed:", submitError); setError(setterNetworkError(submitError, "POST /api/setters/applications")); } finally { setBusy(false); } }
  if (done) return <main className="setter-page"><div className="setter-container"><Card className="setter-success"><span className="setter-success-mark">✓</span><span className="setter-eyebrow">Application received</span><h1>Thanks for applying.</h1><p>We’ll review your answers and message you on Discord. You can return here any time to check your status.</p><Link className="setter-primary" to="/setters">View application status →</Link></Card></div></main>;
  return <main className="setter-page"><div className="setter-container setter-form-wrap"><SectionTitle eyebrow="Application" title="Tell us how you work"><span className="setter-muted">No wallet required</span></SectionTitle><form className="setter-form" onSubmit={submit}><Card><p className="setter-form-intro">Answer honestly and keep it specific. Fields marked required must be completed.</p>{questions.filter((q) => !q.showWhen || (answers[q.showWhen.field] || []).includes(q.showWhen.includes)).map((q) => <div className="setter-field" key={q.id}><span>{q.label}{q.required && <em> required</em>}</span>{q.type === "textarea" ? <textarea aria-label={q.label} required={q.required} value={answers[q.id] || ""} onChange={(e) => update(q.id, e.target.value)} rows={4} /> : q.type === "select" ? <select aria-label={q.label} required={q.required} value={answers[q.id] || ""} onChange={(e) => update(q.id, e.target.value)}><option value="">Select a time zone</option>{config.time_zones.map((tz) => <option key={tz}>{tz}</option>)}</select> : q.type === "multiselect" ? <details className="setter-multiselect"><summary>{(answers[q.id] || []).length ? answers[q.id].join(", ") : "Choose one or more platforms"}</summary><div className="setter-multiselect-options">{(q.options || []).map((option) => <label key={option}><input type="checkbox" checked={(answers[q.id] || []).includes(option)} onChange={(e) => toggleSelection(q.id, option, e.target.checked)} /><span>{option}</span></label>)}</div></details> : q.type === "checkbox" ? <label className="setter-check"><input type="checkbox" required={q.required} checked={answers[q.id] === true} onChange={(e) => update(q.id, e.target.checked)} /><span>I agree</span></label> : <input aria-label={q.label} required={q.required} value={answers[q.id] || ""} onChange={(e) => update(q.id, e.target.value)} />}</div>)}{error && <div><p className="setter-error" role="alert">{error}</p><button type="button" className="setter-secondary small" onClick={() => document.querySelector(".setter-form")?.requestSubmit()}>Retry</button></div>}<button className="setter-primary" disabled={busy}>{busy ? "Submitting…" : "Submit application →"}</button></Card></form></div></main>;
}

function AdminAccessRequired() { return <main className="setter-page"><div className="setter-container"><Card className="setter-admin-login"><span className="setter-eyebrow">// Setter operations</span><h1>Please log in to the admin first</h1><p>Setter operations use the same OPS admin login as the rest of the portal.</p><Link className="setter-primary" to="/admin">Go to admin login →</Link></Card></div></main>; }

function AdminShell({ password, onUnauthorized, onApplicationCount }) {
  const [tab, setTab] = useState("Applications");
  const [apps, setApps] = useState([]); const [setters, setSetters] = useState([]); const [items, setItems] = useState([]); const [settings, setSettings] = useState(defaultSettings); const [message, setMessage] = useState(""); const [error, setError] = useState(""); const [approvalMessage, setApprovalMessage] = useState(""); const [copied, setCopied] = useState(false); const [listFailed, setListFailed] = useState(false); const [retryLoad, setRetryLoad] = useState(0); const [stageFilter, setStageFilter] = useState("all"); const [setterActionBusy, setSetterActionBusy] = useState(null);
  const headers = { "x-admin-key": password };
  function checkAuth(result) { if (result.response.status === 401) { onUnauthorized(); return false; } return true; }
  async function load() {
    let route = "GET /api/setters/admin/applications";
    try {
      setListFailed(false); setError("");
      const result = await api("/api/setters/admin/applications", { headers });
      if (!checkAuth(result)) return;
      if (!result.response.ok || !result.data.ok) throw new Error(setterErrorText(result, route));
      const rows = result.data.applications || [];
      if (tab === "Applications") {
        route = "GET /api/setters/admin/setters";
        const response = await api("/api/setters/admin/setters", { headers });
        if (!checkAuth(response)) return;
        if (!response.response.ok || !response.data.ok) throw new Error(setterErrorText(response, route));
        setSetters(response.data.setters || []);
      }
      setApps(rows); onApplicationCount?.(rows.filter((application) => application.status === "applied").length);
      if (tab === "Active setters") {
        route = "GET /api/setters/admin/setters";
        const response = await api("/api/setters/admin/setters", { headers });
        if (!checkAuth(response)) return;
        if (!response.response.ok || !response.data.ok) throw new Error(setterErrorText(response, route));
        setSetters(response.data.setters || []);
      }
      if (["Leads", "Check-ins", "Payouts"].includes(tab)) {
        const name = tab === "Leads" ? "leads" : tab.toLowerCase(); route = `GET /api/setters/admin/${name}`;
        const response = await api(`/api/setters/admin/${name}`, { headers });
        if (!checkAuth(response)) return;
        if (!response.response.ok || !response.data.ok) throw new Error(setterErrorText(response, route));
        setItems(response.data.items || []);
      }
      if (tab === "Settings") {
        route = "GET /api/setters/admin/settings";
        const response = await api("/api/setters/admin/settings", { headers });
        if (!checkAuth(response)) return;
        if (!response.response.ok || !response.data.ok) throw new Error(setterErrorText(response, route));
        setSettings({ ...defaultSettings, ...response.data.settings });
      }
    } catch (loadError) {
      console.error("[Setters admin] load failed:", loadError);
      setError(loadError.message?.startsWith("Error ") ? loadError.message : setterNetworkError(loadError, route)); setListFailed(true);
    }
  }
  useEffect(() => { load(); }, [tab, retryLoad]);

  async function approve(application) {
    if (!window.confirm(`Approve ${application.answers?.full_name || application.email}?`)) return;
    const nameParts = String(application.answers?.full_name || application.email).trim().split(/\s+/).filter(Boolean);
    const initials = (nameParts.length > 1 ? `${nameParts[0][0]}${nameParts[nameParts.length - 1][0]}` : `${nameParts[0]?.[0] || "X"}X`).toUpperCase().replace(/[^A-Z]/g, "X").slice(0, 4).padEnd(2, "X");
    const nextSequence = Math.max(0, ...setters.map((setter) => Number(/^S(\d{3,4})-/.exec(setter.setter_code || "")?.[1] || 0))) + 1;
    const code = window.prompt("Review or edit the setter code before approval:", `S${String(nextSequence).padStart(3, "0")}-${initials}`);
    if (code === null) return;
    const route = `POST /api/setters/admin/applications/${application.id}/approve`;
    try {
      const result = await api(`/api/setters/admin/applications/${application.id}/approve`, { method: "POST", headers, body: JSON.stringify({ setter_code: code.trim().toUpperCase() }) });
      if (!checkAuth(result)) return;
      if (!result.response.ok || !result.data.ok) throw new Error(setterErrorText(result, route));
      setApprovalMessage(result.data.message || "Approved."); setCopied(false); setError(""); await load();
    } catch (actionError) { console.error("[Setters admin] approval failed:", actionError); setError(actionError.message?.startsWith("Error ") ? actionError.message : setterNetworkError(actionError, route)); }
  }
  async function decline(application) {
    if (!window.confirm(`Decline ${application.answers?.full_name || application.email}?`)) return;
    const reason = window.prompt("Optional decline reason:") || ""; const route = `POST /api/setters/admin/applications/${application.id}/decline`;
    try { const result = await api(`/api/setters/admin/applications/${application.id}/decline`, { method: "POST", headers, body: JSON.stringify({ reason }) }); if (!checkAuth(result)) return; if (!result.response.ok || !result.data.ok) throw new Error(setterErrorText(result, route)); setError(""); await load(); }
    catch (actionError) { console.error("[Setters admin] decline failed:", actionError); setError(actionError.message?.startsWith("Error ") ? actionError.message : setterNetworkError(actionError, route)); }
  }
  async function askQuestion(application) {
    const question = window.prompt(`Question for ${application.answers?.full_name || application.email}:`); if (!question?.trim()) return;
    const route = `POST /api/setters/admin/applications/${application.id}/question`;
    try { const result = await api(`/api/setters/admin/applications/${application.id}/question`, { method: "POST", headers, body: JSON.stringify({ message: question.trim() }) }); if (!checkAuth(result)) return; if (!result.response.ok || !result.data.ok) throw new Error(setterErrorText(result, route)); setMessage("Question saved."); setError(""); }
    catch (actionError) { console.error("[Setters admin] question failed:", actionError); setError(actionError.message?.startsWith("Error ") ? actionError.message : setterNetworkError(actionError, route)); }
  }
  async function setterAction(setter, action) {
    const labels = { invite: "Regenerate this Setter’s invite?", verify: "Re-run Discord membership verification?", channel: "Check the existing private channel and recreate it only if it is missing?", "mark-joined": "Manually mark this Setter as Joined? This action will be audit logged." };
    if (action === "mark-joined" && !window.confirm(labels[action])) return;
    if (action !== "mark-joined" && !window.confirm(labels[action])) return;
    const route = `POST /api/setters/admin/setters/${setter.id}/${action}`;
    setSetterActionBusy(`${setter.id}:${action}`); setError(""); setMessage("");
    try {
      const result = await api(`/api/setters/admin/setters/${setter.id}/${action}`, { method: "POST", headers, body: "{}" });
      if (!checkAuth(result)) return;
      if (!result.response.ok || !result.data.ok) throw new Error(setterErrorText(result, route));
      setMessage(action === "invite" ? "Invite regenerated." : action === "verify" ? `Verification result: ${result.data.status}.` : action === "channel" ? "Private channel checked." : "Setter marked as Joined.");
      await load();
    } catch (actionError) { setError(actionError.message?.startsWith("Error ") ? actionError.message : setterNetworkError(actionError, route)); }
    finally { setSetterActionBusy(null); }
  }
  async function copySetterApproval(setter) {
    const route = `POST /api/setters/admin/setters/${setter.id}/approval-message-copied`;
    try {
      const result = await api(`/api/setters/admin/setters/${setter.id}/approval-message-copied`, { method: "POST", headers, body: "{}" });
      if (!checkAuth(result)) return;
      if (!result.response.ok || !result.data.ok) throw new Error(setterErrorText(result, route));
      await navigator.clipboard.writeText(result.data.message || setter.approval_message || "");
      setMessage("Approval message copied."); setError("");
    } catch (copyError) { setError(copyError.message?.startsWith("Error ") ? copyError.message : "clipboard_failed: Could not copy the approval message."); }
  }
  async function saveSettings(event) {
    event.preventDefault(); const route = "PUT /api/setters/admin/settings";
    try { const result = await api("/api/setters/admin/settings", { method: "PUT", headers, body: JSON.stringify({ settings }) }); if (!checkAuth(result)) return; if (!result.response.ok || !result.data.ok) throw new Error(setterErrorText(result, route)); setSettings({ ...defaultSettings, ...result.data.settings }); setMessage("Settings saved."); setError(""); }
    catch (saveError) { console.error("[Setters admin] settings save failed:", saveError); setError(saveError.message?.startsWith("Error ") ? saveError.message : setterNetworkError(saveError, route)); }
  }
  function updatePlatformOptions(value) {
    const options = [...new Set(value.split(",").map((option) => option.trim()).filter(Boolean))];
    setSettings((current) => ({ ...current, application_questions: current.application_questions.map((question) => question.id === "platforms" ? { ...question, options } : question) }));
  }
  function updateDiscordId(key, value) {
    setSettings((current) => ({ ...current, discord_ids: { ...defaultSettings.discord_ids, ...(current.discord_ids || {}), [key]: value } }));
  }
  const retryButton = () => { setError(""); setListFailed(false); setRetryLoad((value) => value + 1); };
  return <main className="setter-page setter-admin-page"><div className="setter-container">
    <SectionTitle eyebrow="Admin shell" title="Setter operations"><button className="setter-secondary" onClick={onUnauthorized}>Sign out</button></SectionTitle>
    <nav className="setter-admin-tabs">{tabs.map((item) => <button className={tab === item ? "active" : ""} onClick={() => setTab(item)} key={item}>{item}{item === "Applications" && apps.filter((application) => application.status === "applied").length > 0 && <span className="setter-count-badge">{apps.filter((application) => application.status === "applied").length}</span>}</button>)}</nav>
    {listFailed ? <ErrorCard message={error} onRetry={retryButton} /> : <>
      {message && <p className="setter-success-text">{message}</p>}
      {error && <div><p className="setter-error" role="alert">{error}</p><button type="button" className="setter-secondary small" onClick={retryButton}>Retry</button></div>}
      {approvalMessage && <Card className="setter-approval-message"><h3>Approval message</h3><p>{approvalMessage}</p><button className="setter-primary small" onClick={async () => { try { await navigator.clipboard.writeText(approvalMessage); setCopied(true); } catch (copyError) { console.error("[Setters admin] copy failed:", copyError); setError("Error 0: clipboard access failed (CLIPBOARD_FAILED)"); } }}>{copied ? "Copied" : "Copy message"}</button></Card>}
{tab === "Applications" && <div className="setter-list">{apps.length ? apps.map((application) => <Card key={application.id}><div className="setter-card-head"><div><Badge tone={application.status === "declined" ? "red" : application.status === "approved" ? "green" : "gold"}>{application.status}</Badge>{application.discord_username_mismatch && <Badge tone="red">Discord mismatch</Badge>}<h3>{application.answers?.full_name || application.email}</h3><p>{application.email} · {application.answers?.discord_username || "No Discord"}</p></div><span className="setter-muted">{new Date(application.applied_at).toLocaleDateString()}</span></div><dl className="setter-answer-grid">{Object.entries(application.answers || {}).map(([key, value]) => <div key={key}><dt>{key.replaceAll("_", " ")}</dt><dd>{Array.isArray(value) ? value.join(", ") : typeof value === "boolean" ? (value ? "Yes" : "No") : String(value)}</dd></div>)}</dl>{application.duplicate_flags?.length > 0 && <p className="setter-warning">Possible duplicate match detected.</p>}{application.status === "applied" && <div className="setter-actions"><button className="setter-primary small" onClick={() => approve(application)}>Approve</button><button className="setter-secondary small" onClick={() => decline(application)}>Decline</button><button className="setter-secondary small" onClick={() => askQuestion(application)}>Ask a question</button></div>}</Card>) : <Card><p className="setter-empty">No applications yet.</p></Card>}</div>}
{tab === "Active setters" && <><label className="setter-field"><span>Filter by onboarding stage</span><select value={stageFilter} onChange={(event) => setStageFilter(event.target.value)}><option value="all">All stages</option>{["Approved", "Invited", "Joined", "Connected", "Onboarded", "Active", "Paused", "Removed"].map((stage) => <option key={stage}>{stage}</option>)}</select></label><div className="setter-list">{setters.filter((setter) => stageFilter === "all" || setter.status === stageFilter).map((setter) => <Card key={setter.id}><div className="setter-card-head"><div><Badge tone={setter.status === "Onboarded" ? "green" : "gold"}>{setter.status}</Badge>{setter.discord_username_mismatch && <Badge tone="red">Discord mismatch</Badge>}<h3>{setter.full_name}</h3><p>{setter.setter_code} · {setter.discord_username}{setter.discord_id ? ` · Discord ID ${setter.discord_id}` : ""}</p></div><span>{setter.wallet_address || "Wallet not collected"}</span></div>{setter.onboarding_error_code && <p className="setter-error">Last error code: <strong>{setter.onboarding_error_code}</strong></p>}{setter.private_channel_url && <p><a href={setter.private_channel_url} target="_blank" rel="noreferrer">Open private channel</a></p>}<div className="setter-actions"><button className="setter-secondary small" disabled={Boolean(setterActionBusy)} onClick={() => setterAction(setter, "invite")}>Resend / regenerate invite</button><button className="setter-secondary small" disabled={Boolean(setterActionBusy)} onClick={() => setterAction(setter, "verify")}>Re-run verify</button><button className="setter-secondary small" disabled={Boolean(setterActionBusy)} onClick={() => setterAction(setter, "channel")}>{setter.private_channel_id ? "Re-create missing private channel" : "Create private channel"}</button><button className="setter-secondary small" disabled={Boolean(setterActionBusy)} onClick={() => setterAction(setter, "mark-joined")}>Mark as Joined</button><button className="setter-secondary small" disabled={Boolean(setterActionBusy)} onClick={() => copySetterApproval(setter)}>Copy approval message</button></div></Card>)}{!setters.filter((setter) => stageFilter === "all" || setter.status === stageFilter).length && <Card><p className="setter-empty">No setters at this stage.</p></Card>}</div></>}
      {["Leads", "Check-ins", "Payouts"].includes(tab) && <Card><p className="setter-muted">Read-only list. Actions are coming soon.</p>{items.map((item) => <pre className="setter-json" key={item.id}>{JSON.stringify(item, null, 2)}</pre>)}</Card>}
      {tab === "Settings" && <form onSubmit={saveSettings} className="setter-settings"><Card><h3>Program defaults</h3><div className="setter-grid two"><label className="setter-field"><span>Pay per qualified lead</span><input type="number" value={settings.pay_per_qualified_lead} onChange={(event) => setSettings({ ...settings, pay_per_qualified_lead: Number(event.target.value) })} /></label><label className="setter-field"><span>Weekly lead cap</span><input type="number" value={settings.weekly_lead_cap} onChange={(event) => setSettings({ ...settings, weekly_lead_cap: Number(event.target.value) })} /></label><label className="setter-field"><span>Payout minimum</span><input type="number" value={settings.payout_minimum} onChange={(event) => setSettings({ ...settings, payout_minimum: Number(event.target.value) })} /></label><label className="setter-field"><span>Check-in pause days</span><input type="number" value={settings.checkin_pause_days} onChange={(event) => setSettings({ ...settings, checkin_pause_days: Number(event.target.value) })} /></label></div><label className="setter-field"><span>Application platform options (comma-separated)</span><textarea value={(settings.application_questions.find((question) => question.id === "platforms")?.options || []).join(", ")} onChange={(event) => updatePlatformOptions(event.target.value)} rows={2} /></label><h3>Discord onboarding</h3><p className="setter-muted">Paste Discord IDs as 17–20 digit strings. These values are sent to the ticket service with each request.</p><div className="setter-grid two">{[["setter_role", "Setter role ID"], ["setter_category", "Setter category ID"], ["invite_channel", "Invite channel ID"], ["guide_channel", "Guide channel ID"], ["checkin_channel", "Check-in channel ID"]].map(([key, label]) => <label className="setter-field" key={key}><span>{label}</span><input type="text" inputMode="numeric" pattern="[0-9]{17,20}" value={settings.discord_ids?.[key] || ""} onChange={(event) => updateDiscordId(key, event.target.value.trim())} placeholder="Empty until configured" /></label>)}<label className="setter-field"><span>Training link</span><input type="url" value={settings.training_link || "https://portal.trlabs.tech/setters"} onChange={(event) => setSettings({ ...settings, training_link: event.target.value })} /></label><label className="setter-field"><span>Invite expiry (days)</span><input type="number" min="1" max="7" step="1" value={settings.invite_expiry_days ?? 7} onChange={(event) => setSettings({ ...settings, invite_expiry_days: Number(event.target.value) })} /></label><label className="setter-field"><span>Invite max uses</span><input type="number" min="1" max="100" step="1" value={settings.invite_max_uses ?? 1} onChange={(event) => setSettings({ ...settings, invite_max_uses: Number(event.target.value) })} /></label><label className="setter-field"><span>Private channel name pattern</span><input type="text" maxLength="100" value={settings.channel_name_pattern || "setter-{username}"} onChange={(event) => setSettings({ ...settings, channel_name_pattern: event.target.value })} /></label></div><p className="setter-muted">Welcome template supports: <code>{"{{mention}} {{name}} {{code}} {{referral_link}} {{log_link}} {{checkin_link}} {{training_link}} {{guide_channel}} {{checkin_channel}}"}</code></p><h3>Message templates</h3>{Object.entries(settings.message_templates || {}).map(([key, value]) => <label className="setter-field" key={key}><span>{key}</span><textarea value={value} onChange={(event) => setSettings({ ...settings, message_templates: { ...settings.message_templates, [key]: event.target.value } })} rows={3} /></label>)}<label className="setter-check"><input type="checkbox" checked={Boolean(settings.training_required_before_logging)} onChange={(event) => setSettings({ ...settings, training_required_before_logging: event.target.checked })} /> Training required before logging leads</label><button className="setter-primary">Save settings</button></Card></form>}
    </>}
  </div></main>;
}

export default function Setters({ admin = false, onApplicationCount }) {
  const { session } = useAuth(); const location = useLocation(); const wantsApply = new URLSearchParams(location.search).has("apply");
  const [adminKey, setAdminKey] = useState(() => typeof window === "undefined" ? "" : window.localStorage.getItem("tr_admin_session") || ""); const [enabled, setEnabled] = useState(admin ? null : true); const [loadError, setLoadError] = useState(""); const [retry, setRetry] = useState(0);
  useEffect(() => {
    let live = true;
    api("/api/setters/config").then((result) => {
      if (!live) return;
      if (result.response.status === 404) setEnabled(false);
      else if (!result.response.ok || result.data.enabled !== true) { setLoadError(setterErrorText(result, "GET /api/setters/config")); console.error("[Setters] config request failed", result.response.status, result.data); }
      else { setEnabled(true); setLoadError(""); }
    }).catch((error) => { if (live) { setLoadError(setterNetworkError(error, "GET /api/setters/config")); console.error("[Setters] config request failed", error); } });
    return () => { live = false; };
  }, [retry]);
  if (loadError) return <main className="setter-page"><div className="setter-container"><ErrorCard message={loadError} onRetry={() => { setLoadError(""); setRetry((value) => value + 1); }} /></div></main>;
  if (enabled === null) return <main className="setter-page"><div className="setter-container"><Card><p role="status">Loading Setter Program…</p></Card></div></main>;
  if (!enabled) return <Navigate to="/" replace />;
  if (admin) {
    function requireAdminLogin() { localStorage.removeItem("tr_admin_session"); setAdminKey(""); }
    return adminKey ? <AdminShell password={adminKey} onUnauthorized={requireAdminLogin} onApplicationCount={onApplicationCount} /> : <AdminAccessRequired />;
  }
  if (session) return <ApplicantView />;
  if (wantsApply) return <main className="setter-page"><div className="setter-container setter-form-wrap"><SectionTitle eyebrow="Application" title="Ready to apply?"><Badge tone="gold">Step 1 of 2</Badge></SectionTitle><LoginPrompt /></div></main>;
  return <main className="setter-page"><div className="setter-container"><PublicPage config={{ settings: defaultSettings }} /><LoginPrompt /></div></main>;
}
