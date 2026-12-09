import React, { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { apiBase, getSession } from "../auth.js";
import {
  GOOGLE_MINIMUM_TESTERS, GOOGLE_REQUIRED_DAYS, RECOMMENDED_BUFFER_MIN, RECOMMENDED_BUFFER_MAX,
  addDays, calculateStreak, formatDate, getStatusFromLogs, simulateOptOut, toDateInputValue,
} from "../streak-calculator.js";

const GOOGLE_URL = "https://support.google.com/googleplay/android-developer/answer/14151465";

function RiskBadge({ risk }) {
  return <span className={`streak-risk streak-risk-${String(risk).replace(" ", "-")}`}>{risk}</span>;
}

function NumberField({ label, value, onChange, min = 0, ...props }) {
  return <label className="streak-field"><span>{label}</span><input type="number" min={min} value={value} onChange={(event) => onChange(event.target.value)} {...props} /></label>;
}

function DateField({ label, value, onChange }) {
  return <label className="streak-field"><span>{label}</span><input type="date" value={value} onChange={(event) => onChange(event.target.value)} /></label>;
}

function SummaryCard({ result }) {
  if (!result?.valid) return <div className="streak-empty-state">Add your numbers above to see the finish date and risk level.</div>;
  return <div className="streak-result-grid">
    <div className="streak-stat streak-stat-primary"><span>Current streak</span><strong>Day {result.currentDay}</strong><small>{result.daysRemaining ? `${result.daysRemaining} days remaining` : "14-day window complete"}</small></div>
    <div className="streak-stat"><span>Earliest apply date</span><strong>{formatDate(result.earliestApplyDate)}</strong><small>Based on continuous opt-in</small></div>
    <div className="streak-stat"><span>Risk level</span><strong><RiskBadge risk={result.risk} /></strong><small>{result.risk === "safe" ? "Buffer is above the minimum" : result.risk === "at risk" ? "Keep a few replacements ready" : "Below 12 can restart the count"}</small></div>
  </div>;
}

function Simulator({ currentTesters, reachedTwelveDate, targetBuffer }) {
  const [optOutCount, setOptOutCount] = useState(1);
  const [optOutDay, setOptOutDay] = useState(7);
  const result = useMemo(() => simulateOptOut({ currentTesters, reachedTwelveDate, optOutCount, optOutDay, targetBuffer }), [currentTesters, reachedTwelveDate, optOutCount, optOutDay, targetBuffer]);
  return <section className="streak-panel streak-simulator">
    <div className="streak-panel-heading"><div><div className="section-tag">// What if?</div><h2>Stress-test your streak</h2></div><span className="streak-icon">↗</span></div>
    <p className="streak-muted">See what happens if testers opt out during the qualifying window.</p>
    <div className="streak-two-col"><NumberField label="Testers who opt out" value={optOutCount} min={0} onChange={setOptOutCount} /><NumberField label="On streak day" value={optOutDay} min={1} onChange={setOptOutDay} /></div>
    <div className={`streak-simulation-result ${result.reset ? "is-reset" : ""}`}>
      <span>New finish date</span><strong>{formatDate(result.simulatedFinishDate)}</strong>
      <p>{result.reset ? `That drops the group to ${Math.max(0, result.simulatedTesters)}. The count can restart on day ${optOutDay + 1}.` : `You would still have ${result.simulatedTesters} testers opted in.`}</p>
    </div>
  </section>;
}

function RuleCard() {
  return <div className="streak-rule-card"><div className="streak-rule-mark">12</div><div><strong>Google’s minimum is 12.</strong><p>12 testers opted in continuously for 14 days. A drop below 12 can restart the count. <a href={GOOGLE_URL} target="_blank" rel="noopener noreferrer">Read Google’s official page ↗</a></p><small>Google makes the final decision. Check your Play Console.</small></div></div>;
}

function Chart({ logs }) {
  const width = 520; const height = 190; const pad = 26;
  const values = logs.map((log) => Number(log.testerCount));
  const max = Math.max(20, ...values, 12); const minDate = logs[0]?.logDate; const maxDate = logs.at(-1)?.logDate;
  const x = (index) => pad + (logs.length <= 1 ? 0 : index * ((width - pad * 2) / (logs.length - 1)));
  const y = (value) => height - pad - (value / max) * (height - pad * 2);
  const points = logs.map((log, index) => `${x(index)},${y(Number(log.testerCount))}`).join(" ");
  return <div className="streak-chart-wrap"><div className="streak-chart-label"><span>Tester count</span><span>12 minimum</span></div>{logs.length ? <svg className="streak-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Tester count compared with the 12 tester minimum"><line x1={pad} x2={width - pad} y1={y(12)} y2={y(12)} stroke="#f87171" strokeDasharray="5 5" /><polyline points={points} fill="none" stroke="#38bdf8" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />{logs.map((log, index) => <circle key={`${log.logDate}-${index}`} cx={x(index)} cy={y(Number(log.testerCount))} r="4" fill={Number(log.testerCount) < 12 ? "#f87171" : "#38bdf8"} />)}</svg> : <div className="streak-chart-empty">Add daily counts to see your trend.</div>}<div className="streak-chart-dates"><span>{minDate || "First log"}</span><span>{maxDate || "Latest log"}</span></div></div>;
}

function exportCsv(app) {
  const rows = [["Date", "Opted-in testers"], ...(app.logs || []).map((log) => [log.logDate, log.testerCount])];
  const blob = new Blob([rows.map((row) => row.join(",")).join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob); const anchor = document.createElement("a"); anchor.href = url; anchor.download = `${app.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-streak-log.csv`; anchor.click(); URL.revokeObjectURL(url);
}

function MyTests() {
  const { session } = useAuth();
  const [profile, setProfile] = useState(null); const [apps, setApps] = useState([]); const [name, setName] = useState(""); const [startDate, setStartDate] = useState(toDateInputValue()); const [selectedId, setSelectedId] = useState(null); const [logDate, setLogDate] = useState(toDateInputValue()); const [testerCount, setTesterCount] = useState(12); const [error, setError] = useState(""); const [saving, setSaving] = useState(false);
  const token = session?.token;
  async function load() { if (!token) return; const headers = { Authorization: `Bearer ${token}` }; const [profileRes, appsRes] = await Promise.all([fetch(`${apiBase}/api/streak/profile`, { headers }), fetch(`${apiBase}/api/streak/apps`, { headers })]); const profileData = await profileRes.json(); const appsData = await appsRes.json(); if (profileData.ok) setProfile(profileData.profile); if (appsData.ok) { setApps(appsData.apps); if (!selectedId && appsData.apps[0]) setSelectedId(appsData.apps[0].id); } }
  useEffect(() => { load(); }, [token]);
  const selected = apps.find((app) => app.id === selectedId) || apps[0];
  async function createApp(event) { event.preventDefault(); setSaving(true); setError(""); const res = await fetch(`${apiBase}/api/streak/apps`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ name, testStartDate: startDate }) }); const data = await res.json(); setSaving(false); if (!data.ok) return setError(data.error); setName(""); setApps((current) => [data.app, ...current]); setSelectedId(data.app.id); }
  async function saveLog(event) { event.preventDefault(); if (!selected) return; setSaving(true); const res = await fetch(`${apiBase}/api/streak/apps/${selected.id}/logs`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ logDate, testerCount }) }); const data = await res.json(); setSaving(false); if (!data.ok) return setError(data.error); setApps((current) => current.map((app) => app.id === selected.id ? { ...app, logs: [...app.logs.filter((log) => log.logDate !== data.log.logDate), data.log].sort((a, b) => a.logDate.localeCompare(b.logDate)) } : app)); }
  async function toggleReminder() { if (!selected) return; const optIn = !selected.reminderOptIn; const res = await fetch(`${apiBase}/api/streak/apps/${selected.id}/reminder`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ optIn }) }); const data = await res.json(); if (data.ok) setApps((current) => current.map((app) => app.id === selected.id ? { ...app, reminderOptIn: data.reminderOptIn } : app)); }
  if (!session) return <section className="streak-page page-pad-top"><div className="container"><div className="streak-login-card"><div className="section-tag">// My Tests</div><h1>Keep every test day in one place.</h1><p>Sign in to save apps, log daily tester counts, see your chart, and export your record.</p><Link className="btn btn-primary" to="/login?return_to=/streak-checker">Sign in to My Tests</Link></div></div></section>;
  return <section className="streak-page page-pad-top"><div className="container"><div className="streak-page-header"><div><div className="section-tag">// My Tests</div><h1>Your testing dashboard.</h1><p>Private to you. No Play Console login is needed.</p></div><Link className="btn btn-ghost" to="/streak-checker">Public checker</Link></div><div className="streak-profile"><div><strong>{profile?.name || "Your profile"}</strong><span>{profile?.email || session.email}</span></div><span className={profile?.discord?.connected ? "connected" : "not-connected"}>{profile?.discord?.connected ? `Discord connected${profile.discord.username ? ` as ${profile.discord.username}` : ""}` : "Discord not connected"}</span>{!profile?.discord?.connected && <Link to="/settings">Connect Discord</Link>}</div><div className="streak-my-grid"><form className="streak-panel" onSubmit={createApp}><div className="section-tag">// Save an app</div><h2>Start a test record</h2><label className="streak-field"><span>App name</span><input value={name} onChange={(event) => setName(event.target.value)} placeholder="My Android app" required /></label><DateField label="Test start date" value={startDate} onChange={setStartDate} /><button className="btn btn-primary" disabled={saving}>{saving ? "Saving…" : "Save app"}</button>{error && <p className="streak-error">{error}</p>}</form><div className="streak-panel"><div className="streak-panel-heading"><div><div className="section-tag">// Saved apps</div><h2>{apps.length ? "Choose an app" : "No apps yet"}</h2></div></div>{apps.length ? <div className="streak-app-list">{apps.map((app) => <button key={app.id} className={app.id === selected?.id ? "selected" : ""} onClick={() => setSelectedId(app.id)}><strong>{app.name}</strong><span>{app.logs.length} daily logs</span></button>)}</div> : <p className="streak-muted">Add your first app to start a private daily record.</p>}</div></div>{selected && <div className="streak-panel streak-app-detail"><div className="streak-page-header"><div><div className="section-tag">// {selected.name}</div><h2>Daily tester log</h2></div><button className="btn btn-ghost" onClick={() => exportCsv(selected)}>Export CSV</button></div><div className="streak-two-col"><DateField label="Log date" value={logDate} onChange={setLogDate} /><NumberField label="Testers opted in" value={testerCount} min={0} onChange={setTesterCount} /></div><button className="btn btn-primary" onClick={saveLog} disabled={saving}>Save daily count</button>{(() => { const status = getStatusFromLogs(selected.logs, selected.testStartDate); return <><div className="streak-app-status"><div><span>Status</span><strong><RiskBadge risk={status.risk} /></strong></div><div><span>Current day</span><strong>{status.currentDay || 0}</strong></div><div><span>Finish date</span><strong>{formatDate(status.earliestApplyDate)}</strong></div></div><Chart logs={selected.logs} />{status.hasBelowMinimum && <div className="streak-warning">A logged count fell below 12. Review that day and keep replacement testers ready.</div>}</>; })()}<div className="streak-reminder"><div><strong>Daily reminder</strong><p>Opt in to a reminder to check today’s tester count. You can unsubscribe with one tap.</p></div><button className={`streak-toggle ${selected.reminderOptIn ? "on" : ""}`} onClick={toggleReminder}>{selected.reminderOptIn ? "On · Unsubscribe" : "Off · Remind me"}</button></div></div>}</div></section>;
}

export default function StreakChecker() {
  const { session } = useAuth();
  const location = useLocation();
  const [currentTesters, setCurrentTesters] = useState(15); const [reachedTwelveDate, setReachedTwelveDate] = useState(toDateInputValue()); const [targetBuffer, setTargetBuffer] = useState(15);
  useEffect(() => { document.title = "Google Play 12 testers for 14 days | Streak Checker"; let meta = document.querySelector('meta[name="description"]'); if (!meta) { meta = document.createElement("meta"); meta.name = "description"; document.head.appendChild(meta); } meta.content = "Free Google Play 12 testers for 14 days streak checker. Calculate your earliest production-access date, buffer, risk level, and what-if scenarios."; return () => { document.title = "T&R Labs — App Testing & Launch QA"; }; }, []);
  const result = useMemo(() => calculateStreak({ currentTesters, reachedTwelveDate, targetBuffer }), [currentTesters, reachedTwelveDate, targetBuffer]);
  useEffect(() => {
    if (!result.valid) return undefined;
    const timer = setTimeout(() => { fetch(`${apiBase}/api/streak/calculate`, { method: "POST" }).catch(() => {}); }, 700);
    return () => clearTimeout(timer);
  }, [result.valid, currentTesters, reachedTwelveDate, targetBuffer]);
  const reset = () => { setCurrentTesters(15); setReachedTwelveDate(toDateInputValue()); setTargetBuffer(15); };
  return <>{location.pathname === "/my-tests" ? <MyTests /> : <section className="streak-page page-pad-top"><div className="container"><header className="streak-hero"><div className="section-tag">// Free tool · no login required</div><h1>Keep your <span>Google Play streak</span> safe.</h1><p>Check the 12 testers for 14 days requirement in seconds. Save a private test log when you want a daily record.</p><div className="streak-hero-actions"><a className="btn btn-primary" href="#checker">Run the checker</a>{session ? <Link className="btn btn-ghost" to="/my-tests">Open My Tests</Link> : <Link className="btn btn-ghost" to="/login?return_to=/my-tests">Save a test log</Link>}</div></header><div id="checker" className="streak-checker-layout"><div className="streak-panel"><div className="section-tag">// Streak calculator</div><h2>Where does your count stand?</h2><NumberField label="Testers currently opted in" value={currentTesters} min={0} onChange={setCurrentTesters} /><DateField label="Date the count first reached 12" value={reachedTwelveDate} onChange={setReachedTwelveDate} /><label className="streak-field"><span>Target buffer</span><select value={targetBuffer} onChange={(event) => setTargetBuffer(event.target.value)}><option value="12">12 · minimum</option><option value="15">15 · recommended</option><option value="16">16 · recommended</option><option value="17">17 · recommended</option><option value="18">18 · recommended</option><option value="19">19 · recommended</option><option value="20">20 · recommended</option></select></label><div className="streak-buffer-note">12 is the minimum. 15 to 20 is safe.</div><button className="btn btn-ghost" onClick={reset}>Reset inputs</button></div><div><SummaryCard result={result} /><RuleCard /></div></div><Simulator currentTesters={currentTesters} reachedTwelveDate={reachedTwelveDate} targetBuffer={targetBuffer} /><div className="streak-recommendation"><strong>Recommended buffer: 15 to 20 testers.</strong><span>That gives you room for ordinary opt-outs without falling below Google’s minimum.</span></div><section className="streak-faq"><div className="section-tag">// Quick answers</div><h2>Streak Checker FAQ</h2><details open><summary>What does Google require?</summary><p>12 testers opted in continuously for 14 days. A drop below 12 can restart the count.</p></details><details><summary>Does the checker guarantee production access?</summary><p>No. Google makes the final decision. Check your Play Console.</p></details><details><summary>Do I need to connect Play Console?</summary><p>No. This tool stores only the numbers and dates you enter. It never asks for Play Console access.</p></details></section><div className={`streak-sales-card ${result.risk === "safe" ? "quiet" : "urgent"}`}><div><span className="section-tag">// Keep your streak safe</span><h2>{result.risk === "safe" ? "You have a workable buffer." : "Your count needs attention."}</h2><p>{result.risk === "safe" ? "Keep logging daily and watch for unexpected opt-outs." : "If you need replacement testers or a recovery plan, see the Streak Rescue add-on."}</p></div><Link className="btn btn-ghost" to="/services#streak-rescue">See Streak Rescue</Link></div></div></section>}</>;
}
