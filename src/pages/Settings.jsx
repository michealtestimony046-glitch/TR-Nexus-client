import React, { useEffect, useState } from "react";
import { Navigate, Link, useNavigate, useLocation } from "react-router-dom";
import { getSession, apiBase } from "../auth.js";
import { useAuth } from "../context/AuthContext.jsx";

export default function Settings() {
  const { session } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [linked, setLinked] = useState(false);
  const [username, setUsername] = useState("");

  useEffect(() => {
    if (!session) return;
    const current = getSession();
    fetch(`${apiBase}/api/auth/discord/status`, { credentials: "include", headers: { Authorization: `Bearer ${current.token}` } })
      .then((response) => response.json()).then((result) => { setLinked(Boolean(result.connected)); setUsername(result.username || ""); }).catch(() => {});
  }, [session]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const status = params.get("discord");
    const reason = params.get("reason");
    if (status === "connected") setMessage("Discord connected. Refreshing account status…");
    if (status === "failed") setMessage(`Discord could not be connected${reason ? ` (${reason})` : ""}. Please try again.`);
    if (status) navigate(location.pathname, { replace: true });
  }, [location.search, location.pathname, navigate]);

  if (!session) return <Navigate to="/login?next=/settings" replace />;

  async function connect() {
    setBusy(true); setMessage("");
    const current = getSession();
    if (!current?.token) { setMessage("Your session has expired."); setBusy(false); return; }
    try {
      const query = new URLSearchParams({ return_to: "/settings" });
      const response = await fetch(`${apiBase}/api/auth/discord/start-token?${query}`, { headers: { Authorization: `Bearer ${current.token}` } });
      const result = await response.json();
      if (!result?.ok || !result.handoff) { setMessage(result?.error || "Discord linking is unavailable."); setBusy(false); return; }
      const startQuery = new URLSearchParams({ handoff: result.handoff, return_to: "/settings" });
      window.location.assign(`${apiBase}/api/auth/discord/start?${startQuery}`);
    } catch { setMessage("Discord linking is unavailable right now."); setBusy(false); }
  }

  async function disconnect() {
    setBusy(true); setMessage("");
    const current = getSession();
    const response = await fetch(`${apiBase}/api/auth/discord`, { method: "DELETE", credentials: "include", headers: { Authorization: `Bearer ${current.token}` } });
    const result = await response.json();
    if (result.ok) { setLinked(false); setUsername(""); }
    setMessage(result.ok ? "Discord disconnected." : (result.error || "Unable to disconnect Discord."));
    setBusy(false);
  }

  return (
    <section className="page-pad-top">
      <div className="container" style={{ maxWidth: 680 }}>
        <div className="section-tag">// Account Settings</div>
        <h2>Account settings</h2>
        <div style={{ marginTop: 24, padding: 22, border: "1px solid rgba(255,255,255,0.1)", borderRadius: 12, background: "rgba(255,255,255,0.03)" }}>
          <h3 style={{ marginTop: 0 }}>Discord support chat</h3>
          <p style={{ color: "#8899aa", lineHeight: 1.55 }}>Connect Discord to let us open your private project support channel.</p>
          <p style={{ color: "#8899aa", fontSize: 12 }}>We only use this to open your private support chat. We can't see your messages or DMs.</p>
          {linked && username && <p style={{ color: "#4ade80", fontSize: 13 }}>Discord connected as {username}</p>}
          {message && <p style={{ color: message.includes("connected") || message.includes("disconnected") ? "#4ade80" : "#ff6b6b", fontSize: 13 }}>{message}</p>}
          <button className="btn btn-outline" disabled={busy} onClick={linked ? disconnect : connect}>
            {busy ? "Working…" : linked ? "Disconnect Discord" : "Connect Discord"}
          </button>
        </div>
        <div style={{ marginTop: 20 }}><Link className="back-link" to="/portal" onClick={() => navigate("/portal")}>← Back to portal</Link></div>
      </div>
    </section>
  );
}
