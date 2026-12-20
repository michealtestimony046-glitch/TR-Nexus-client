import React, { useState, useEffect, useRef, useCallback } from "react";
import { apiBase } from "../auth.js";
import Setters from "./Setters.jsx";
import ProjectOnboardingAdmin, { ProjectOnboardingSettings } from "../components/ProjectOnboardingAdmin.jsx";

const ADMIN_KEY = "tr_admin_session";

function getAdminKey() { return localStorage.getItem(ADMIN_KEY) || ""; }
function saveAdminKey(pw) { localStorage.setItem(ADMIN_KEY, pw); }
function clearAdminKey() { localStorage.removeItem(ADMIN_KEY); }

function fmt(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-US", {
    month: "short", day: "numeric", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  });
}

function fmtShort(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  const today = new Date();
  const isToday = d.toDateString() === today.toDateString();
  return isToday
    ? d.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

function timeAgo(iso) {
  if (!iso) return "";
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

function AdminFileAttachment({ projectId, message, adminPw }) {
  const [url, setUrl] = useState("");
  const [failed, setFailed] = useState(false);
  const meta = (() => { try { return JSON.parse(message.content || "{}"); } catch { return {}; } })();
  useEffect(() => { let live=true; fetch(`${apiBase}/api/project-onboarding/${encodeURIComponent(projectId)}/files/${encodeURIComponent(meta.fileId)}/download`,{headers:{"x-admin-key":adminPw}}).then(async r=>{const d=await r.json();if(!r.ok||!d.ok)throw new Error();if(live)setUrl(d.url)}).catch(()=>{if(live)setFailed(true)});return()=>{live=false}; },[projectId,meta.fileId,adminPw]);
  if(!url)return <div style={{fontSize:11,color:failed?"#ffaaaa":"#789"}}>{failed?"Attachment unavailable":"Loading secure attachment…"}</div>;
  if(meta.mime?.startsWith("image/"))return <a href={url} target="_blank" rel="noreferrer"><img src={url} alt={meta.filename||"Project attachment"} style={{maxWidth:"100%",maxHeight:220,borderRadius:9,display:"block"}}/></a>;
  return <a href={url} target="_blank" rel="noreferrer" style={{color:"inherit",fontSize:12,overflowWrap:"anywhere"}}>▤ {meta.filename||"Project file"} · Download</a>;
}

function StatusBadge({ status }) {
  const map = {
    active:                 { label: "ACTIVE",           color: "#38bdf8" },
    "in-analysis":          { label: "IN ANALYSIS",      color: "#38bdf8" },
    "pending-delivery":     { label: "PENDING DELIVERY", color: "#ffaa00" },
    completed:              { label: "COMPLETED",        color: "#4ade80" },
    "pending-cancellation": { label: "PENDING CANCEL",   color: "#ff6b6b" },
    cancelled:              { label: "CANCELLED",        color: "#6b7280" },
  };
  const s = map[status] || { label: status?.toUpperCase(), color: "#6b7280" };
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: 4,
      fontSize: 10, fontWeight: 700, letterSpacing: "0.07em",
      color: s.color, border: `1px solid ${s.color}33`,
      background: `${s.color}11`, borderRadius: 4, padding: "2px 7px",
    }}>
      {status === "active" && (
        <span style={{ width: 5, height: 5, borderRadius: "50%", background: s.color, display: "inline-block" }} />
      )}
      {s.label}
    </span>
  );
}

function PaymentBadge({ status }) {
  if (!status) return null;
  const map = {
    pending:  { label: "⏳ PENDING PAYMENT", color: "#38bdf8" },
    paid:     { label: "✅ PAID",            color: "#4ade80" },
    rejected: { label: "❌ REJECTED",        color: "#ff6b6b" },
  };
  const s = map[status];
  if (!s) return null;
  return (
    <span style={{
      fontSize: 10, fontWeight: 700, letterSpacing: "0.06em",
      color: s.color, border: `1px solid ${s.color}33`,
      background: `${s.color}11`, borderRadius: 4, padding: "2px 7px",
    }}>
      {s.label}
    </span>
  );
}

// ── Admin Login ───────────────────────────────────────────────────────────────
function AdminLogin({ onLogin }) {
  const [pw, setPw] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [show, setShow] = useState(false);

  async function handleLogin(e) {
    e.preventDefault();
    setLoading(true); setError("");
    try {
      const res = await fetch(`${apiBase}/api/projects/all`, { headers: { "x-admin-key": pw } });
      const data = await res.json();
      if (data.ok) { saveAdminKey(pw); onLogin(pw); }
      else setError("Invalid admin password.");
    } catch { setError("Connection error. Try again."); }
    setLoading(false);
  }

  return (
    <section style={{
      minHeight: "100vh", display: "flex", alignItems: "center",
      justifyContent: "center", background: "#050505", padding: 24,
    }}>
      <div style={{
        width: "100%", maxWidth: 360,
        background: "#0f0f0f", border: "1px solid #1a1a1a",
        borderRadius: 16, padding: "32px 28px",
        boxShadow: "0 0 0 1px #38bdf80a, 0 32px 64px #00000099",
      }}>
        <div style={{
          width: 48, height: 48,
          background: "linear-gradient(135deg,#38bdf8,#0ea5e9)",
          borderRadius: 12, display: "flex", alignItems: "center",
          justifyContent: "center", fontSize: 22, marginBottom: 24,
          fontWeight: 900, color: "#000",
        }}>T</div>
        <div style={{ fontSize: 10, color: "#38bdf8", letterSpacing: "0.14em", marginBottom: 6, fontWeight: 700 }}>
          // ADMIN ACCESS
        </div>
        <h2 style={{ margin: "0 0 4px", fontSize: 20, fontWeight: 800, color: "#fff" }}>
          T&R Labs
        </h2>
        <p style={{ margin: "0 0 28px", color: "#3a3a3a", fontSize: 13 }}>
          Operations Control Panel
        </p>
        <form onSubmit={handleLogin}>
          <div style={{ position: "relative", marginBottom: 12 }}>
            <input
              type={show ? "text" : "password"}
              required value={pw}
              onChange={(e) => setPw(e.target.value)}
              placeholder="Admin password"
              style={{
                width: "100%", boxSizing: "border-box",
                background: "#0a0a0a", border: "1px solid #1e1e1e",
                borderRadius: 10, padding: "12px 44px 12px 14px",
                color: "#fff", fontSize: 14, outline: "none",
                transition: "border-color 0.15s",
              }}
              onFocus={e => e.currentTarget.style.borderColor = "#38bdf8"}
              onBlur={e => e.currentTarget.style.borderColor = "#1e1e1e"}
            />
            <button type="button" onClick={() => setShow(v => !v)} style={{
              position: "absolute", right: 12, top: "50%", transform: "translateY(-50%)",
              background: "none", border: "none", color: "#444", cursor: "pointer", fontSize: 14,
            }}>
              {show ? "🙈" : "👁️"}
            </button>
          </div>
          {error && (
            <div style={{
              background: "#ff444411", border: "1px solid #ff444433",
              borderRadius: 8, padding: "9px 14px", color: "#ff6b6b",
              fontSize: 12, marginBottom: 12,
            }}>{error}</div>
          )}
          <button type="submit" disabled={loading} style={{
            width: "100%", padding: "13px 0", borderRadius: 10,
            background: "linear-gradient(135deg,#38bdf8,#0ea5e9)", color: "#000",
            fontWeight: 800, fontSize: 14, border: "none", cursor: "pointer",
            opacity: loading ? 0.7 : 1, transition: "all 0.15s",
          }}>
            {loading ? "Verifying…" : "Access Panel →"}
          </button>
        </form>
      </div>
    </section>
  );
}

// ── Messages Panel ─────────────────────────────────────────────────────────────
function MessagesPanel({ projects, adminPw }) {
  const [selected,    setSelected   ] = useState(null);
  const [messages,    setMessages   ] = useState([]);
  const [text,        setText       ] = useState("");
  const [sending,     setSending    ] = useState(false);
  const [initialLoad, setInitialLoad] = useState(false);
  const bottomRef    = useRef(null);
  const knownIds     = useRef(new Set());
  const fileRef      = useRef(null);

  const projectList = [...projects].sort((a, b) => {
    const aMsg = a.messages?.length || 0;
    const bMsg = b.messages?.length || 0;
    return bMsg - aMsg;
  });

  // ── Initial load (shows spinner once) ────────────────────────────────────
  async function loadInitial(projectId) {
    setInitialLoad(true);
    try {
      const res = await fetch(`${apiBase}/api/projects/${projectId}/messages`, {
        headers: { "x-admin-key": adminPw },
      });
      const data = await res.json();
      if (data.ok) {
        const msgs = data.messages || [];
        setMessages(msgs);
        knownIds.current = new Set(msgs.map(m => m.id));
      }
    } catch (e) { console.error(e); }
    setInitialLoad(false);
  }

  // ── Silent poll — only appends NEW messages, no flicker ──────────────────
  const pollMessages = useCallback(async (projectId) => {
    try {
      const res = await fetch(`${apiBase}/api/projects/${projectId}/messages`, {
        headers: { "x-admin-key": adminPw },
      });
      const data = await res.json();
      if (!data.ok) return;
      const incoming = data.messages || [];
      const newMsgs = incoming.filter(m => !knownIds.current.has(m.id));
      if (newMsgs.length > 0) {
        newMsgs.forEach(m => knownIds.current.add(m.id));
        setMessages(prev => [...prev, ...newMsgs]);
      }
    } catch { /* silent */ }
  }, [adminPw]);

  useEffect(() => {
    if (!selected) return;
    knownIds.current = new Set();
    setMessages([]);
    loadInitial(selected);
  }, [selected]);

  // Poll every 5 seconds silently
  useEffect(() => {
    if (!selected) return;
    const interval = setInterval(() => pollMessages(selected), 5000);
    return () => clearInterval(interval);
  }, [selected, pollMessages]);

  // Auto-scroll only when new message added
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  async function handleSend() {
    if (!text.trim() || !selected || sending) return;
    setSending(true);
    try {
      const res = await fetch(`${apiBase}/api/projects/${selected}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-admin-key": adminPw },
        body: JSON.stringify({
          type: "text", content: text,
          senderName: "T&R Labs Team", sender: "admin",
        }),
      });
      const data = await res.json();
      if (data.ok && data.message) {
        knownIds.current.add(data.message.id);
        setMessages(prev => [...prev, data.message]);
        setText("");
      }
    } catch (e) { console.error(e); }
    setSending(false);
  }

  async function handleImageSend(e) {
    const file = e.target.files?.[0];
    if (!file || !selected) return;
    setSending(true);
    try {
      const allowed={png:"image/png",jpg:"image/jpeg",jpeg:"image/jpeg",webp:"image/webp",pdf:"application/pdf",csv:"text/csv",docx:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",txt:"text/plain"};
      const ext=file.name.split(".").pop()?.toLowerCase();if(!allowed[ext])throw new Error("Choose PNG, JPG, WEBP, PDF, CSV, DOCX or TXT.");if(file.size>10*1024*1024)throw new Error("Files must be 10 MB or smaller.");if(file.type&&file.type!==allowed[ext])throw new Error("File type does not match its extension.");
      const root=`${apiBase}/api/project-onboarding/${encodeURIComponent(selected)}`;const prepRes=await fetch(`${root}/files/prepare`,{method:"POST",headers:{"Content-Type":"application/json","x-admin-key":adminPw},body:JSON.stringify({filename:file.name,mime:allowed[ext],size:file.size,kind:allowed[ext].startsWith("image/")?"screenshot":"other"})});const prep=await prepRes.json();if(!prepRes.ok||!prep.ok)throw new Error(prep.error||"Could not prepare upload.");
      await new Promise((resolve,reject)=>{const xhr=new XMLHttpRequest();xhr.open("PUT",prep.uploadUrl);xhr.setRequestHeader("Content-Type",allowed[ext]);xhr.onload=()=>xhr.status>=200&&xhr.status<300?resolve():reject(new Error("Secure upload failed."));xhr.onerror=()=>reject(new Error("Upload connection failed."));xhr.send(file)});
      const saveRes=await fetch(`${root}/files/complete`,{method:"POST",headers:{"Content-Type":"application/json","x-admin-key":adminPw},body:JSON.stringify({storageKey:prep.storageKey,filename:prep.filename||file.name,mime:prep.mime||allowed[ext],size:prep.size||file.size,kind:allowed[ext].startsWith("image/")?"screenshot":"other"})});const saved=await saveRes.json();if(!saveRes.ok||!saved.ok)throw new Error(saved.error||"Upload verification failed.");
      const res=await fetch(`${apiBase}/api/projects/${selected}/messages`,{method:"POST",headers:{"Content-Type":"application/json","x-admin-key":adminPw},body:JSON.stringify({type:"file",content:JSON.stringify({fileId:saved.file.id,filename:saved.file.filename,mime:saved.file.mime,size:saved.file.size}),senderName:"T&R Labs Team",sender:"admin"})});const data=await res.json();if(!res.ok||!data.ok)throw new Error(data.error||"File uploaded but chat message failed.");knownIds.current.add(data.message.id);setMessages(prev=>[...prev,data.message]);
    }catch(e){window.alert(e.message||"Attachment upload failed.")}finally{setSending(false);if(fileRef.current)fileRef.current.value=""}
  }

  const selectedProject = projectList.find(p => p.id === selected);

  return (
    <div style={{
      display: "flex", height: "calc(100vh - 120px)", minHeight: 400,
      border: "1px solid #1a1a1a", borderRadius: 12, overflow: "hidden",
    }}>
      {/* ── Sidebar ── */}
      <div style={{
        width: 220, minWidth: 180, background: "#080808",
        borderRight: "1px solid #111",
        display: "flex", flexDirection: "column",
        flexShrink: 0,
      }}>
        <div style={{
          padding: "14px 14px 10px",
          borderBottom: "1px solid #111",
        }}>
          <div style={{ fontSize: 10, color: "#38bdf8", fontWeight: 700, letterSpacing: "0.1em" }}>
            THREADS
          </div>
        </div>
        <div style={{ flex: 1, overflowY: "auto" }}>
          {projectList.length === 0 ? (
            <div style={{ padding: 16, color: "#333", fontSize: 12, textAlign: "center" }}>
              No projects
            </div>
          ) : projectList.map(p => {
            const unreadCount = (p.messages || []).filter(m => !m.read && m.sender === "client").length;
            const lastMsg = (p.messages || []).slice(-1)[0];
            return (
              <button
                key={p.id}
                onClick={() => setSelected(p.id)}
                style={{
                  width: "100%", textAlign: "left",
                  padding: "11px 14px",
                  background: selected === p.id ? "#38bdf80a" : "transparent",
                  border: "none",
                  borderBottom: "1px solid #0d0d0d",
                  borderLeft: selected === p.id ? "2px solid #38bdf8" : "2px solid transparent",
                  cursor: "pointer", transition: "all 0.12s",
                }}
                onMouseEnter={e => { if (selected !== p.id) e.currentTarget.style.background = "#ffffff04"; }}
                onMouseLeave={e => { if (selected !== p.id) e.currentTarget.style.background = "transparent"; }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 3 }}>
                  <span style={{ fontSize: 10, color: "#38bdf8", fontWeight: 700, fontFamily: "monospace" }}>
                    {p.id}
                  </span>
                  {unreadCount > 0 && (
                    <span style={{
                      fontSize: 9, fontWeight: 800, color: "#000",
                      background: "#38bdf8", borderRadius: 10,
                      padding: "1px 6px", minWidth: 16, textAlign: "center",
                    }}>
                      {unreadCount}
                    </span>
                  )}
                </div>
                <div style={{
                  fontSize: 11, color: selected === p.id ? "#ccc" : "#666",
                  fontWeight: 600, marginBottom: 2,
                  whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
                }}>
                  {p.service?.slice(0, 22)}{(p.service?.length || 0) > 22 ? "…" : ""}
                </div>
                {lastMsg && (
                  <div style={{
                    fontSize: 10, color: "#333",
                    whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
                  }}>
                    {lastMsg.sender === "admin" ? "You: " : ""}
                    {lastMsg.type === "image" ? "📷 Image" : lastMsg.content?.slice(0, 24)}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* ── Chat area ── */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", background: "#0b0b0b", minWidth: 0 }}>
        {!selected ? (
          <div style={{
            flex: 1, display: "flex", flexDirection: "column",
            alignItems: "center", justifyContent: "center", color: "#2a2a2a", gap: 8,
          }}>
            <div style={{ fontSize: 36 }}>💬</div>
            <div style={{ fontSize: 13, fontWeight: 600, color: "#333" }}>Select a thread</div>
          </div>
        ) : (
          <>
            {/* Header */}
            <div style={{
              padding: "12px 16px", borderBottom: "1px solid #111",
              background: "#080808", display: "flex", alignItems: "center", gap: 10,
              flexShrink: 0,
            }}>
              <div style={{
                width: 34, height: 34, borderRadius: "50%",
                background: "linear-gradient(135deg,#38bdf8,#0ea5e9)",
                display: "flex", alignItems: "center", justifyContent: "center",
                fontSize: 14, fontWeight: 900, color: "#000", flexShrink: 0,
              }}>
                {selectedProject?.name?.charAt(0)?.toUpperCase() || "C"}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13, color: "#fff", fontWeight: 700,
                  whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  {selectedProject?.name}
                </div>
                <div style={{ fontSize: 10, color: "#38bdf8", marginTop: 1 }}>
                  {selectedProject?.id} · {selectedProject?.service?.slice(0, 28)}
                </div>
              </div>
              <StatusBadge status={selectedProject?.status} />
            </div>

            {/* Messages */}
            <div style={{
              flex: 1, overflowY: "auto",
              padding: "14px 16px",
              display: "flex", flexDirection: "column", gap: 8,
            }}>
              {initialLoad ? (
                <div style={{ textAlign: "center", color: "#333", padding: 40, fontSize: 12 }}>
                  Loading messages…
                </div>
              ) : messages.length === 0 ? (
                <div style={{
                  flex: 1, display: "flex", flexDirection: "column",
                  alignItems: "center", justifyContent: "center",
                  color: "#2a2a2a", gap: 6, paddingTop: 60,
                }}>
                  <div style={{ fontSize: 28 }}>✉️</div>
                  <div style={{ fontSize: 12, color: "#333" }}>No messages yet</div>
                  <div style={{ fontSize: 11, color: "#222" }}>Send the first message to the client</div>
                </div>
              ) : messages.map(msg => {
                const isAdmin = msg.sender === "admin";
                return (
                  <div key={msg.id} style={{
                    display: "flex",
                    justifyContent: isAdmin ? "flex-end" : "flex-start",
                  }}>
                    <div style={{
                      maxWidth: "72%",
                      background: isAdmin
                        ? "linear-gradient(135deg,#38bdf8,#0ea5e9)"
                        : "#1a1a1a",
                      color: isAdmin ? "#000" : "#ccc",
                      borderRadius: isAdmin ? "14px 14px 3px 14px" : "14px 14px 14px 3px",
                      padding: msg.type === "image" ? "4px" : "9px 13px",
                      fontSize: 13, lineHeight: 1.45,
                      boxShadow: isAdmin ? "0 2px 8px rgba(56,189,248,0.2)" : "none",
                    }}>
                      {msg.type === "image" ? (
                        <img src={msg.content} alt="img" style={{
                          maxWidth: "100%", borderRadius: 10,
                          display: "block", maxHeight: 220,
                        }}/>
                      ) : msg.type === "file" ? (
                        <AdminFileAttachment projectId={selected} message={msg} adminPw={adminPw} />
                      ) : (
                        <div style={{ wordBreak: "break-word" }}>{msg.content}</div>
                      )}
                      <div style={{
                        fontSize: 10, marginTop: msg.type === "image" ? 3 : 5,
                        opacity: 0.55, textAlign: "right",
                        padding: msg.type === "image" ? "0 6px 4px" : "0",
                        color: isAdmin ? "rgba(0,0,0,0.7)" : "#555",
                      }}>
                        {fmtShort(msg.timestamp)}
                      </div>
                    </div>
                  </div>
                );
              })}
              <div ref={bottomRef}/>
            </div>

            {/* Input */}
            <div style={{
              padding: "10px 12px",
              borderTop: "1px solid #111", background: "#080808",
              display: "flex", gap: 8, alignItems: "flex-end", flexShrink: 0,
            }}>
              {/* Image upload */}
              <button
                onClick={() => fileRef.current?.click()}
                disabled={sending}
                style={{
                  width: 36, height: 36, borderRadius: 8, flexShrink: 0,
                  background: "#1a1a1a", border: "1px solid #222",
                  color: "#555", cursor: sending ? "not-allowed" : "pointer",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: 16, transition: "all 0.15s",
                }}
                onMouseEnter={e => { if (!sending) { e.currentTarget.style.borderColor = "#38bdf8"; e.currentTarget.style.color = "#38bdf8"; }}}
                onMouseLeave={e => { e.currentTarget.style.borderColor = "#222"; e.currentTarget.style.color = "#555"; }}
              >
                📎
              </button>
              <input ref={fileRef} type="file" accept=".png,.jpg,.webp,.pdf,.csv,.docx,.txt" capture="environment" onChange={handleImageSend} style={{ display: "none" }}/>

              <textarea
                value={text}
                onChange={e => setText(e.target.value)}
                onKeyPress={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend(); } }}
                placeholder="Reply to client…"
                rows={1}
                disabled={sending}
                style={{
                  flex: 1, padding: "9px 12px", borderRadius: 8,
                  border: "1px solid #1e1e1e", background: "#111",
                  color: "#fff", fontSize: 13, fontFamily: "inherit",
                  outline: "none", resize: "none", maxHeight: 100, overflowY: "auto",
                  transition: "border-color 0.15s", lineHeight: 1.4,
                }}
                onFocus={e => e.currentTarget.style.borderColor = "#38bdf8"}
                onBlur={e => e.currentTarget.style.borderColor = "#1e1e1e"}
              />
              <button
                onClick={handleSend}
                disabled={!text.trim() || sending}
                style={{
                  width: 36, height: 36, borderRadius: 8, flexShrink: 0,
                  background: text.trim() && !sending
                    ? "linear-gradient(135deg,#38bdf8,#0ea5e9)" : "#1a1a1a",
                  border: "none", color: "#000",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  cursor: text.trim() && !sending ? "pointer" : "not-allowed",
                  opacity: text.trim() && !sending ? 1 : 0.4,
                  transition: "all 0.15s",
                }}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M3.478 2.405a.75.75 0 00-.926.94l2.432 7.905H13.5a.75.75 0 010 1.5H4.984l-2.432 7.905a.75.75 0 00.926.94 60.519 60.519 0 0018.445-8.986.75.75 0 000-1.218A60.517 60.517 0 003.478 2.405z"/>
                </svg>
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ── Main Admin ─────────────────────────────────────────────────────────────────

function ProjectTestingDetail({ project, adminPw, onClose }) {
  const [data, setData] = useState(null);
  const [fields, setFields] = useState({});
  const [handle, setHandle] = useState("");
  const [discordHandle, setDiscordHandle] = useState("");
  const [count, setCount] = useState("");
  const [countDate, setCountDate] = useState(new Date().toISOString().slice(0,10));
  const [note, setNote] = useState("");
  const [update, setUpdate] = useState("");
  const [notify, setNotify] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [retryEventId, setRetryEventId] = useState(null);
  const headers = { "Content-Type": "application/json", "x-admin-key": adminPw };
  const url = `${apiBase}/api/project-testing/${encodeURIComponent(project.id)}`;
  async function load() {
    try { const response=await fetch(url,{headers}); const result=await response.json(); if(!response.ok||!result.ok) throw new Error(`${response.status}: ${result.error||"Could not load testing details."}`); setData(result); setFields({platform:result.project.platform||"android",tier:result.project.tier||"starter",app_name:result.project.app_name||"",package_id:result.project.package_id||"",bundle_id:result.project.bundle_id||"",test_track:result.project.test_track||"",test_start_date:result.project.test_start_date?String(result.project.test_start_date).slice(0,10):"",test_timezone:result.project.test_timezone||"UTC",test_length_days:result.project.test_length_days||14,test_status:result.project.test_status||"onboarding",target_testers:result.project.target_testers||12,report_url:result.project.report_url||"",payment_flag:result.project.payment_flag||"none"}); }
    catch(e){setError(e.message);} }
  useEffect(()=>{load();},[project.id]);
  async function request(path, method, body) { setBusy(true); setError(""); try {const response=await fetch(`${url}${path}`,{method,headers,body:body===undefined?undefined:JSON.stringify(body)}); const result=await response.json(); if(!response.ok||!result.ok) { if(result.retry_available&&result.update?.id)setRetryEventId(result.update.id); throw new Error(result.error||`Request failed (${response.status})`); } setRetryEventId(null); setToast("Saved."); setTimeout(()=>setToast(""),2500); await load(); return result;} catch(e){setError(e.message);return null;} finally{setBusy(false);} }
  async function saveFields(e){e.preventDefault(); const changedStatus=fields.test_status!== (data?.project?.test_status||"onboarding"); const changedPayment=fields.payment_flag!== (data?.project?.payment_flag||"none"); if((changedStatus||changedPayment)&&!window.confirm("Confirm the test status or payment exception change?"))return; await request("","PATCH",{...fields,confirmed:changedStatus||changedPayment});}
  async function addTester(e){e.preventDefault(); if(await request("/testers","POST",{handle,discord_handle:discordHandle||null})){setHandle("");setDiscordHandle("");}}
  async function logCount(e){e.preventDefault();if(await request("/counts","PUT",{date:countDate,opted_in_count:Number(count)})){setCount("");}}
  async function internalNote(e){e.preventDefault();if(await request("/notes","POST",{summary:note})){setNote("");}}
  async function clientUpdate(e){e.preventDefault();if(await request("/updates","POST",{summary:update,notify_discord:notify})){setUpdate("");}}
  async function retryDiscord(){if(retryEventId)await request(`/updates/${retryEventId}/retry`,"POST",{});}
  const inputStyle={width:"100%",boxSizing:"border-box",padding:"9px 10px",borderRadius:7,border:"1px solid #262626",background:"#101010",color:"#fff",fontSize:13};
  const labelStyle={display:"grid",gap:5,color:"#999",fontSize:11};
  const buttonStyle={border:"1px solid #38bdf844",background:"#38bdf811",color:"#38bdf8",borderRadius:7,padding:"8px 11px",fontWeight:700,cursor:"pointer",fontSize:12};
  return <div role="dialog" aria-modal="true" aria-labelledby="testing-title" onClick={e=>{if(e.target===e.currentTarget)onClose();}} style={{position:"fixed",inset:0,zIndex:500,background:"#000c",display:"flex",justifyContent:"center",alignItems:"flex-start",padding:"max(12px,env(safe-area-inset-top)) 10px 12px",overflowY:"auto"}}>
    <div style={{width:"100%",maxWidth:850,maxHeight:"calc(100vh - 24px)",overflowY:"auto",background:"#090909",border:"1px solid #252525",borderRadius:14,padding:16,color:"#eee",boxShadow:"0 24px 80px #000"}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,position:"sticky",top:-16,background:"#090909",padding:"8px 0",zIndex:2}}><div><h2 id="testing-title" style={{fontSize:18,margin:0}}>Testing · {project.id}</h2><div style={{fontSize:11,color:"#888",marginTop:4}}>{project.service||"Project"} · standard portal foundation</div></div><button type="button" onClick={onClose} aria-label="Close project details" style={{...buttonStyle,color:"#ddd",borderColor:"#444"}}>Close</button></div>
      {error&&<div role="alert" style={{margin:"8px 0",padding:10,border:"1px solid #ff666655",borderRadius:7,color:"#ff9292",fontSize:12}}>{error}{retryEventId&&<button type="button" onClick={retryDiscord} disabled={busy} style={{...buttonStyle,display:"block",marginTop:8}}>Retry Discord delivery</button>}</div>}{toast&&<div role="status" style={{color:"#4ade80",padding:"6px 0",fontSize:12}}>{toast}</div>}
      {!data?<div style={{padding:20,color:"#aaa"}}>Loading project testing data…</div>:<>
        <section style={{padding:"12px 0",borderTop:"1px solid #222"}}><h3 style={{fontSize:14}}>Overview</h3>
          <form onSubmit={saveFields} style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,210px),1fr))",gap:10}}>
            <label style={labelStyle}>Platform<select style={inputStyle} value={fields.platform} onChange={e=>setFields({...fields,platform:e.target.value})}><option value="android">Android</option><option value="ios">iOS</option></select></label>
            <label style={labelStyle}>Tier<select style={inputStyle} value={fields.tier} onChange={e=>setFields({...fields,tier:e.target.value})}>{["starter","intelligence","assurance"].map(x=><option key={x}>{x}</option>)}</select></label>
            <label style={labelStyle}>App name<input style={inputStyle} value={fields.app_name} onChange={e=>setFields({...fields,app_name:e.target.value})}/></label>
            {fields.platform==="android"?<label style={labelStyle}>Package ID<input style={inputStyle} value={fields.package_id} onChange={e=>setFields({...fields,package_id:e.target.value})}/></label>:<label style={labelStyle}>Bundle ID<input style={inputStyle} value={fields.bundle_id} onChange={e=>setFields({...fields,bundle_id:e.target.value})}/></label>}
            <label style={labelStyle}>Test track<input style={inputStyle} value={fields.test_track} onChange={e=>setFields({...fields,test_track:e.target.value})}/></label>
            <label style={labelStyle}>Start date<input type="date" style={inputStyle} value={fields.test_start_date||""} onChange={e=>setFields({...fields,test_start_date:e.target.value})}/></label>
            <label style={labelStyle}>Timezone<input style={inputStyle} value={fields.test_timezone} onChange={e=>setFields({...fields,test_timezone:e.target.value})}/></label>
            <label style={labelStyle}>Testing window (days)<input type="number" min="1" max="365" style={inputStyle} value={fields.test_length_days} onChange={e=>setFields({...fields,test_length_days:Number(e.target.value)})}/></label>
            <label style={labelStyle}>Test status<select style={inputStyle} value={fields.test_status} onChange={e=>setFields({...fields,test_status:e.target.value})}>{["onboarding","recruiting","testing","at_risk","report_ready","complete"].map(x=><option key={x}>{x}</option>)}</select></label>
            <label style={labelStyle}>Tester target<input type="number" min="1" max="500" style={inputStyle} value={fields.target_testers} onChange={e=>setFields({...fields,target_testers:Number(e.target.value)})}/></label>
            <label style={labelStyle}>Report URL<input type="url" style={inputStyle} value={fields.report_url} onChange={e=>setFields({...fields,report_url:e.target.value})}/></label>
            <label style={labelStyle}>Payment exception<select style={inputStyle} value={fields.payment_flag} onChange={e=>setFields({...fields,payment_flag:e.target.value})}>{["none","refunded","disputed"].map(x=><option key={x}>{x}</option>)}</select></label>
            <div style={{display:"flex",alignItems:"end",gap:8}}><button disabled={busy} style={buttonStyle}>Save overview</button>{fields.payment_flag!=="none"&&<strong role="status" style={{color:"#ffbd66",fontSize:11}}>EXCEPTION: {fields.payment_flag.toUpperCase()}</strong>}</div>
          </form>
        </section>
        <section style={{padding:"12px 0",borderTop:"1px solid #222"}}><h3 style={{fontSize:14}}>Testers <small style={{color:"#888",fontWeight:400}}>{data.testers.filter(t=>t.status==="opted_in").length} opted in / {fields.target_testers} target</small></h3>
          <form onSubmit={addTester} style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,180px),1fr))",gap:8}}><label style={labelStyle}>Handle (no email)<input style={inputStyle} value={handle} onChange={e=>setHandle(e.target.value)} required maxLength="80"/></label><label style={labelStyle}>Discord handle (optional)<input style={inputStyle} value={discordHandle} onChange={e=>setDiscordHandle(e.target.value)} maxLength="80"/></label><button style={buttonStyle} disabled={busy}>Add tester</button></form>
          <div style={{display:"grid",gap:6,marginTop:10}}>{data.testers.map(t=><div key={t.id} style={{display:"flex",justifyContent:"space-between",gap:8,alignItems:"center",padding:8,background:"#111",borderRadius:6,fontSize:12}}><span>{t.handle}{t.discord_handle?` · ${t.discord_handle}`:""} · {t.status}</span>{t.status==="opted_in"&&<div style={{display:"flex",gap:5}}><button style={buttonStyle} disabled={busy} onClick={()=>request(`/testers/${t.id}`,"PATCH",{status:"dropped"})}>Mark dropped</button><button style={buttonStyle} disabled={busy} onClick={async()=>{const replacement=window.prompt("Replacement tester handle (no email):")?.trim();if(replacement)await request(`/testers/${t.id}`,"PATCH",{status:"replaced",replacement_handle:replacement});}}>Replace</button></div>}</div>)}</div>
        </section>
        <section style={{padding:"12px 0",borderTop:"1px solid #222"}}><h3 style={{fontSize:14}}>Counts {data.journey&&<small style={{color:"#9ad"}}>· Day {data.journey.day} of {data.journey.totalDays} · {data.journey.status.replaceAll("_"," ")}{data.journey.restartWarning?" · Restart warning":""}</small>}</h3>
          <form onSubmit={logCount} style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,160px),1fr))",gap:8}}><label style={labelStyle}>Date<input type="date" style={inputStyle} value={countDate} onChange={e=>setCountDate(e.target.value)} required/></label><label style={labelStyle}>Opted-in count<input type="number" min="0" max="500" style={inputStyle} value={count} onChange={e=>setCount(e.target.value)} required/></label><button style={buttonStyle} disabled={busy}>Save count</button></form>
          {data.counts.length>0&&<div aria-label="Daily opted-in tester counts. The horizontal line marks 12 testers." style={{marginTop:10,background:"#101010",borderRadius:8,padding:8}}><svg role="img" aria-label="Daily counts versus the 12 tester minimum" viewBox="0 0 600 150" preserveAspectRatio="none" style={{width:"100%",height:130}}><line x1="30" x2="590" y1={130-(12/Math.max(15,...data.counts.map(item=>item.optedInCount)))*105} y2={130-(12/Math.max(15,...data.counts.map(item=>item.optedInCount)))*105} stroke="#fb7185" strokeDasharray="5 4"/><text x="32" y={124-(12/Math.max(15,...data.counts.map(item=>item.optedInCount)))*105} fill="#fb7185" fontSize="10">12 minimum</text>{data.counts.slice(-20).map((item,index,array)=>{const max=Math.max(15,...array.map(entry=>entry.optedInCount));const x=44+index*(530/Math.max(1,array.length));const height=item.optedInCount/max*105;return <g key={item.date}><rect x={x} y={130-height} width={Math.max(4,Math.min(18,480/array.length))} height={height} rx="2" fill={item.optedInCount<12?"#fb7185":"#38bdf8"}/><title>{item.date}: {item.optedInCount} opted-in</title></g>;})}</svg></div>}
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(110px,1fr))",gap:6,marginTop:10}}>{data.counts.map(row=><div key={row.date} style={{padding:8,background:"#111",borderRadius:6,fontSize:11}}>{row.date}<strong style={{display:"block",fontSize:14,color:row.optedInCount<12?"#ff7474":"#ddd"}}>{row.optedInCount} testers</strong></div>)}</div>
          {fields.platform==="android"&&<div style={{fontSize:11,color:"#888",marginTop:8}}>Android thresholds: under 12 not running; 12 at risk; 13–14 low buffer; 15+ safe. Google Play approval is not guaranteed.</div>}
        </section>
        <section style={{padding:"12px 0",borderTop:"1px solid #222"}}><h3 style={{fontSize:14}}>Timeline and notes</h3>
          <form onSubmit={internalNote} style={{display:"grid",gap:7,marginBottom:12}}><label style={labelStyle}>Internal note<textarea style={inputStyle} maxLength="2000" value={note} onChange={e=>setNote(e.target.value)} required rows="2"/></label><button style={buttonStyle} disabled={busy}>Save internal note</button></form>
          <form onSubmit={clientUpdate} style={{display:"grid",gap:7,marginBottom:12}}><label style={labelStyle}>Post update to client<textarea style={inputStyle} maxLength="2000" value={update} onChange={e=>setUpdate(e.target.value)} required rows="2"/></label><label style={{display:"flex",gap:7,alignItems:"center",fontSize:11,color:"#aaa"}}><input type="checkbox" checked={notify} onChange={e=>setNotify(e.target.checked)}/>Also post to linked Discord ticket</label><button style={buttonStyle} disabled={busy}>Post client update</button></form>
          <div style={{display:"grid",gap:6}}>{data.events.map(item=><div key={item.id} style={{padding:8,borderRadius:6,background:item.visible_to_client?"#102016":"#111",fontSize:11}}><strong style={{color:item.visible_to_client?"#4ade80":"#ffb86b"}}>{item.visible_to_client?"CLIENT-VISIBLE":"INTERNAL"}</strong><span style={{color:"#777"}}> · {new Date(item.created_at).toLocaleString()}</span><div style={{marginTop:4}}>{item.summary}</div></div>)}</div>
        </section>
      </>}
    </div>
  </div>;
}

export default function Admin() {
  const [adminPw,          setAdminPw         ] = useState(getAdminKey());
  const [projects,         setProjects        ] = useState([]);
  const [loading,          setLoading         ] = useState(false);
  const [updating,         setUpdating        ] = useState(null);
  const [filter,           setFilter          ] = useState("all");
  const [showTestProjects, setShowTestProjects] = useState(false);
  const [schemaStatus, setSchemaStatus] = useState(null);
  const [unmatchedPayments, setUnmatchedPayments] = useState(null);
  const [expandedPayment,  setExpandedPayment ] = useState(null);
  const [expandedFeedback, setExpandedFeedback] = useState(null);
  const [testingProject, setTestingProject] = useState(null);
  const [onboardingProject, setOnboardingProject] = useState(null);
  const [activeTab,        setActiveTab       ] = useState("projects");
  const [search,           setSearch          ] = useState("");
  const [mobileMenu,       setMobileMenu      ] = useState(false);
  const [setterEnabled,    setSetterEnabled   ] = useState(true);
  const [setterConfigLoaded, setSetterConfigLoaded] = useState(false);
  const [newSetterApplications, setNewSetterApplications] = useState(0);

  useEffect(() => {
    let live = true;
    fetch(`${apiBase}/api/setters/config`).then(async (response) => {
      const data = await response.json().catch(() => ({}));
      if (live) {
        const isEnabled = response.ok && data.enabled === true;
        setSetterEnabled(isEnabled);
        setSetterConfigLoaded(true);
        if (!isEnabled) setActiveTab((current) => current === "setters" ? "projects" : current);
      }
    }).catch((error) => { console.error("[Admin] Setter config request failed:", error); if (live) setSetterConfigLoaded(true); });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    if (!adminPw || !setterEnabled || !setterConfigLoaded) return;
    let live = true;
    const loadSetterCount = () => fetch(`${apiBase}/api/setters/admin/applications`, { headers: { "x-admin-key": adminPw } })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (live && response.ok && data.ok) setNewSetterApplications((data.applications || []).filter((application) => application.status === "applied").length);
      })
      .catch((error) => console.error("[Admin] Setter application count request failed:", error));
    loadSetterCount();
    const interval = setInterval(loadSetterCount, 30000);
    return () => { live = false; clearInterval(interval); };
  }, [adminPw, setterEnabled, setterConfigLoaded]);

  async function loadProjects(pw) {
    setLoading(true);
    try {
      const res = await fetch(`${apiBase}/api/projects/all`, { headers: { "x-admin-key": pw } });
      const data = await res.json();
      if (data.ok) setProjects(data.projects);
    } catch (e) { console.error(e); }
    setLoading(false);
  }

  useEffect(() => { if (adminPw) loadProjects(adminPw); }, [adminPw]);
  useEffect(()=>{if(!adminPw)return;fetch(`${apiBase}/api/health/schema`,{headers:{"x-admin-key":adminPw}}).then(async r=>{const d=await r.json();if(!r.ok)throw new Error(`${r.status}: ${d.error||"Schema check failed"}`);setSchemaStatus(d);}).catch(e=>setSchemaStatus({error:e.message}));},[adminPw]);

  // Silent project refresh every 20s — no flicker
  useEffect(() => {
    if (!adminPw) return;
    const interval = setInterval(async () => {
      try {
        const res = await fetch(`${apiBase}/api/projects/all`, { headers: { "x-admin-key": adminPw } });
        const data = await res.json();
        if (data.ok) {
          setProjects(prev => {
            // Merge: update existing, add new
            const map = new Map(prev.map(p => [p.id, p]));
            data.projects.forEach(p => map.set(p.id, { ...map.get(p.id), ...p }));
            return data.projects.map(p => map.get(p.id));
          });
        }
      } catch { /* silent */ }
    }, 20000);
    return () => clearInterval(interval);
  }, [adminPw]);

  async function updateStatus(id, status) {
    if (!window.confirm(`Confirm changing this project status to ${status}?`)) return;
    setUpdating(id);
    try {
      const res = await fetch(`${apiBase}/api/projects/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-admin-key": adminPw },
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (data.ok) setProjects(prev => prev.map(p => p.id === id ? { ...p, status } : p));
    } catch (e) { console.error(e); }
    setUpdating(null);
  }

  async function confirmPayment(id) {
    const amount=window.prompt("Amount paid (USD):", String(projects.find(p=>p.id===id)?.payment?.amount||""));
    if(amount===null)return;
    const whopPaymentId=window.prompt("Whop payment ID (optional):", projects.find(p=>p.id===id)?.payment?.whop_payment_id||"") || "";
    const note=window.prompt("Internal note (optional):", "") || "";
    if(!window.confirm(`Mark payment as paid for $${amount} USD?`))return;
    setUpdating(id);
    try {
      const res=await fetch(`${apiBase}/api/projects/${id}/confirm-payment`,{method:"PATCH",headers:{"Content-Type":"application/json","x-admin-key":adminPw},body:JSON.stringify({amount:Number(amount),whop_payment_id:whopPaymentId||null,note})});
      const data=await res.json();
      if(!res.ok||!data.ok)throw new Error(`${res.status}: ${data.error||"Payment confirmation failed"}`);
      setProjects(prev=>prev.map(p=>p.id===id?{...p,...data.project,payment:{...data.project.payment,status:"paid"}}:p));setExpandedPayment(null);
    }catch(e){window.alert(e.message);}finally{setUpdating(null);}
  }

  async function rejectPayment(id) {
    if (!window.confirm("Confirm rejecting this project payment?")) return;
    setUpdating(id);
    try {
      const res = await fetch(`${apiBase}/api/projects/${id}/reject-payment`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-admin-key": adminPw },
      });
      const data = await res.json();
      if (data.ok) {
        setProjects(prev => prev.map(p =>
          p.id === id ? { ...p, payment: { ...p.payment, status: "rejected" } } : p
        ));
        setExpandedPayment(null);
      }
    } catch (e) { console.error(e); }
    setUpdating(null);
  }

  function handleLogout() { clearAdminKey(); setAdminPw(""); setProjects([]); }

  if (!adminPw) return <AdminLogin onLogin={pw => setAdminPw(pw)} />;

  const counts = {
    all:                    projects.filter(p => p.is_test !== true).length,
    active:                 projects.filter(p => p.is_test !== true && p.status === "active").length,
    "in-analysis":          projects.filter(p => p.is_test !== true && p.status === "in-analysis").length,
    "pending-delivery":     projects.filter(p => p.is_test !== true && p.status === "pending-delivery").length,
    completed:              projects.filter(p => p.is_test !== true && p.status === "completed").length,
    "pending-cancellation": projects.filter(p => p.is_test !== true && p.status === "pending-cancellation").length,
    cancelled:              projects.filter(p => p.is_test !== true && p.status === "cancelled").length,
    "pending-payments":     projects.filter(p => p.is_test !== true && p.payment?.status === "pending").length,
    paid:                   projects.filter(p => p.is_test !== true && p.payment?.status === "paid").length,
  };

  let filtered = projects.filter(p => showTestProjects || p.is_test !== true);
  if (filter === "pending-payments") filtered = projects.filter(p => (showTestProjects || p.is_test !== true) && p.payment?.status === "pending");
  else if (filter !== "all") filtered = projects.filter(p => p.status === filter);

  if (search.trim()) {
    const q = search.toLowerCase();
    filtered = filtered.filter(p =>
      p.id?.toLowerCase().includes(q) ||
      p.name?.toLowerCase().includes(q) ||
      p.email?.toLowerCase().includes(q) ||
      p.service?.toLowerCase().includes(q)
    );
  }

  const TABS = [
    { id: "projects", label: "Projects", count: counts.all },
    { id: "messages", label: "Messages", count: null },
    { id: "settings", label: "Settings", count: null },
    ...(setterConfigLoaded && setterEnabled ? [{ id: "setters", label: "Setters", count: newSetterApplications }] : []),
  ];

  return (
    <section className="ops-admin-root" style={{ minHeight: "100vh", background: "#050505" }}>
      <style>{`.ops-admin-root{padding-bottom:calc(var(--bottom-nav-h,64px) + var(--safe-bottom,0px) + 12px)}.ops-admin-header{min-width:0}.ops-admin-brand{margin-right:20px}.ops-admin-tabs{display:flex;flex:1;min-width:0;overflow-x:auto;scrollbar-width:thin;scrollbar-color:#38bdf855 transparent}.ops-admin-tabs::-webkit-scrollbar{height:3px}.ops-admin-tabs::-webkit-scrollbar-thumb{background:#38bdf855;border-radius:4px}.ops-admin-tab{white-space:nowrap}@media(max-width:480px){.ops-admin-header{padding:0 6px!important}.ops-admin-brand{margin-right:8px!important}.ops-admin-tabs{gap:0}.ops-admin-tab{padding:14px 9px!important;font-size:11px!important}.ops-admin-actions{gap:3px!important}.ops-admin-actions button{padding:5px 7px!important}.ops-admin-content{padding:12px 10px!important}}`}</style>

      {/* ── Top bar ── */}
      <div className="ops-admin-header" style={{
        position: "sticky", top: 0, zIndex: 100,
        background: "rgba(8,8,8,0.97)",
        backdropFilter: "blur(12px)",
        borderBottom: "1px solid #111",
        padding: "0 16px",
        display: "flex", alignItems: "center", gap: 0,
      }}>
        {/* Logo */}
        <div className="ops-admin-brand" style={{
          display: "flex", alignItems: "center", gap: 8,
          padding: "13px 0", marginRight: 20, flexShrink: 0,
        }}>
          <div style={{
            width: 26, height: 26,
            background: "linear-gradient(135deg,#38bdf8,#0ea5e9)",
            borderRadius: 6, display: "flex", alignItems: "center",
            justifyContent: "center", fontWeight: 900, fontSize: 12, color: "#000",
          }}>T</div>
          <span style={{ color: "#fff", fontWeight: 800, fontSize: 13 }}>T&R Labs</span>
          <span style={{
            fontSize: 9, color: "#38bdf8", border: "1px solid #38bdf833",
            background: "#38bdf811", borderRadius: 4, padding: "1px 5px",
            fontWeight: 700, letterSpacing: "0.06em",
          }}>OPS</span>
        </div>

        {/* Tab bar */}
        <div className="ops-admin-tabs">
          {TABS.map(tab => (
            <button className="ops-admin-tab" key={tab.id} onClick={() => setActiveTab(tab.id)} style={{
              padding: "14px 14px",
              background: "transparent", border: "none",
              borderBottom: activeTab === tab.id ? "2px solid #38bdf8" : "2px solid transparent",
              color: activeTab === tab.id ? "#fff" : "#444",
              fontWeight: 700, fontSize: 12, cursor: "pointer",
              transition: "all 0.12s",
              display: "flex", gap: 5, alignItems: "center", flexShrink: 0,
            }}>
              {tab.label}
              {tab.count !== null && (
                <span style={{
                  fontSize: 9, background: activeTab === tab.id ? "#38bdf822" : "#1a1a1a",
                  color: activeTab === tab.id ? "#38bdf8" : "#444",
                  borderRadius: 10, padding: "1px 6px", fontWeight: 700,
                }}>
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Right actions */}
        <div className="ops-admin-actions" style={{ display: "flex", gap: 6, alignItems: "center", flexShrink: 0 }}>
          {counts["pending-payments"] > 0 && (
            <div style={{
              fontSize: 10, color: "#38bdf8", background: "#38bdf811",
              border: "1px solid #38bdf833", borderRadius: 6,
              padding: "3px 8px", fontWeight: 700,
              display: "flex", alignItems: "center", gap: 4,
            }}>
              💰 <span style={{ display: "none" }}>{counts["pending-payments"]} pending</span>
              <span>{counts["pending-payments"]}</span>
            </div>
          )}
          <button onClick={() => loadProjects(adminPw)} style={{
            padding: "5px 10px", borderRadius: 6, border: "1px solid #1e1e1e",
            background: "transparent", color: "#555", fontSize: 11, cursor: "pointer",
          }}
            onMouseEnter={e => { e.currentTarget.style.color = "#fff"; }}
            onMouseLeave={e => { e.currentTarget.style.color = "#555"; }}
          >↻</button>
          <button onClick={handleLogout} style={{
            padding: "5px 10px", borderRadius: 6, border: "1px solid #ff444422",
            background: "transparent", color: "#ff6b6b", fontSize: 11, cursor: "pointer",
          }}>Out</button>
        </div>
      </div>

      <div className="ops-admin-content" style={{ padding: "16px", maxWidth: 1200, margin: "0 auto" }}>

        {/* ── PROJECTS TAB ── */}
        {activeTab === "projects" && (
          <>
            {/* Stats — horizontal scroll on mobile */}
            <div style={{
              display: "flex", gap: 8, marginBottom: 16,
              overflowX: "auto", paddingBottom: 4,
            }}>
              {[
                { label: "Total",    value: counts.all,               color: "#fff" },
                { label: "Active",   value: counts.active,            color: "#38bdf8" },
                { label: "Analysis", value: counts["in-analysis"],    color: "#38bdf8" },
                { label: "Delivery", value: counts["pending-delivery"],color: "#ffaa00" },
                { label: "Done",     value: counts.completed,         color: "#4ade80" },
                { label: "Pending$", value: counts["pending-payments"],color: "#38bdf8" },
                { label: "Paid",     value: counts.paid,              color: "#4ade80" },
                { label: "Cancel",   value: counts.cancelled,         color: "#6b7280" },
              ].map(s => (
                <div key={s.label} style={{
                  background: "#0d0d0d", border: "1px solid #161616",
                  borderRadius: 10, padding: "12px 14px", flexShrink: 0, minWidth: 70,
                }}>
                  <div style={{ fontSize: 20, fontWeight: 800, color: s.color, lineHeight: 1 }}>
                    {s.value}
                  </div>
                  <div style={{ fontSize: 10, color: "#3a3a3a", marginTop: 3, fontWeight: 600 }}>
                    {s.label}
                  </div>
                </div>
              ))}
            </div>

            {/* Search bar */}
            <div style={{ position: "relative", marginBottom: 12 }}>
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search by name, email, ID, service…"
                style={{
                  width: "100%", boxSizing: "border-box",
                  background: "#0d0d0d", border: "1px solid #1a1a1a",
                  borderRadius: 8, padding: "9px 14px 9px 36px",
                  color: "#fff", fontSize: 13, outline: "none",
                  transition: "border-color 0.15s",
                }}
                onFocus={e => e.currentTarget.style.borderColor = "#38bdf8"}
                onBlur={e => e.currentTarget.style.borderColor = "#1a1a1a"}
              />
              <span style={{
                position: "absolute", left: 12, top: "50%",
                transform: "translateY(-50%)", fontSize: 14, color: "#444",
              }}>🔍</span>
              {search && (
                <button onClick={() => setSearch("")} style={{
                  position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)",
                  background: "none", border: "none", color: "#555", cursor: "pointer", fontSize: 14,
                }}>✕</button>
              )}
            </div>

            <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,margin:"8px 0",fontSize:12,color:"#aaa"}}><span>Testing schema: {schemaStatus?.error ? schemaStatus.error : schemaStatus?.ok ? "OK" : "checking…"}</span><label style={{display:"flex",gap:6,alignItems:"center"}}><input type="checkbox" checked={showTestProjects} onChange={e=>setShowTestProjects(e.target.checked)}/>Show test projects</label></div>
            <button onClick={async()=>{if(unmatchedPayments){setUnmatchedPayments(null);return;}try{const r=await fetch(`${apiBase}/api/projects/unmatched-payments`,{headers:{"x-admin-key":adminPw}});const d=await r.json();if(!r.ok)throw new Error(`${r.status}: ${d.error}`);setUnmatchedPayments(d.payments||[]);}catch(e){window.alert(e.message);}}} style={{margin:"0 0 10px",padding:"7px 10px",borderRadius:7,border:"1px solid #fb718555",background:"#fb718511",color:"#fda4af",fontWeight:700,cursor:"pointer"}}>{unmatchedPayments===null?"Unmatched payments":"Hide unmatched payments"}</button>
            {unmatchedPayments!==null&&<section style={{padding:10,border:"1px solid #fb718533",borderRadius:9,marginBottom:12}}><strong>Unmatched Whop payments ({unmatchedPayments.length})</strong>{unmatchedPayments.map(item=><div key={item.payment_id} style={{padding:"8px 0",borderBottom:"1px solid #222",fontSize:12}}><span>{item.payment_id} · {item.received_at} · {item.payment?.total?.amount??item.payment?.total??item.payment?.amount??"amount unknown"} {item.payment?.currency||""}</span><button style={{marginLeft:8}} onClick={async()=>{const project_id=window.prompt("Project ID to attach this payment to:");if(!project_id)return;const r=await fetch(`${apiBase}/api/projects/unmatched-payments/${encodeURIComponent(item.payment_id)}/attach`,{method:"POST",headers:{"Content-Type":"application/json","x-admin-key":adminPw},body:JSON.stringify({project_id})});const d=await r.json();if(!r.ok)window.alert(`${r.status}: ${d.error}`);else setUnmatchedPayments(prev=>prev.filter(x=>x.payment_id!==item.payment_id));}}>Attach to project</button></div>)}</section>}
            {/* Filter pills — scroll on mobile */}
            <div style={{
              display: "flex", gap: 6, marginBottom: 16,
              overflowX: "auto", paddingBottom: 4,
            }}>
              {[
                { key: "all",                  label: `All (${counts.all})` },
                { key: "active",               label: `Active` },
                { key: "in-analysis",          label: `Analysis` },
                { key: "pending-delivery",     label: `Delivery` },
                { key: "completed",            label: `Done` },
                { key: "pending-cancellation", label: `Cancel` },
                { key: "cancelled",            label: `Cancelled` },
                { key: "pending-payments",     label: `💰 Payments` },
              ].map(f => (
                <button key={f.key} onClick={() => setFilter(f.key)} style={{
                  padding: "5px 12px", borderRadius: 20, fontSize: 11, fontWeight: 700,
                  border: `1px solid ${filter === f.key ? "#38bdf8" : "#1a1a1a"}`,
                  background: filter === f.key ? "#38bdf811" : "transparent",
                  color: filter === f.key ? "#38bdf8" : "#444",
                  cursor: "pointer", transition: "all 0.12s", flexShrink: 0,
                }}>
                  {f.label}
                </button>
              ))}
            </div>

            {/* Results count */}
            {search && (
              <div style={{ fontSize: 11, color: "#444", marginBottom: 10 }}>
                {filtered.length} result{filtered.length !== 1 ? "s" : ""} for "{search}"
              </div>
            )}

            {/* Project cards */}
            {loading ? (
              <div style={{ textAlign: "center", color: "#333", padding: 60, fontSize: 13 }}>
                Loading…
              </div>
            ) : filtered.length === 0 ? (
              <div style={{
                textAlign: "center", color: "#333", padding: 60,
                background: "#0d0d0d", border: "1px solid #161616", borderRadius: 12, fontSize: 13,
              }}>
                {search ? `No results for "${search}"` : "No projects here."}
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {filtered.map(p => (
                  <div key={p.id}>

                    {/* ── Project card ── */}
                    <div style={{
                      background: "#0d0d0d", border: "1px solid #161616",
                      borderRadius: 12, padding: "14px 16px",
                      transition: "border-color 0.15s",
                    }}
                    onMouseEnter={e => e.currentTarget.style.borderColor = "#222"}
                    onMouseLeave={e => e.currentTarget.style.borderColor = "#161616"}
                    >
                      {/* Top row */}
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 7, flexWrap: "wrap" }}>
                            <span style={{ fontSize: 11, fontWeight: 800, color: "#38bdf8", fontFamily: "monospace" }}>
                              {p.id}
                            </span>
                            <StatusBadge status={p.status || "active"} />
                            {p.is_test===true&&<span style={{padding:"2px 6px",borderRadius:4,background:"#f59e0b22",color:"#fbbf24",fontSize:10,fontWeight:800}}>TEST</span>}
                            {p.payment?.status && <PaymentBadge status={p.payment.status} />}
                            {p.feedback && (
                              <span style={{
                                fontSize: 10, fontWeight: 700, color: "#ffaa00",
                                border: "1px solid #ffaa0033", background: "#ffaa0011",
                                borderRadius: 4, padding: "2px 6px",
                              }}>
                                ⭐ {p.feedback.rating}/5
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: 14, fontWeight: 700, color: "#fff", marginBottom: 6 }}>
                            {p.service}
                          </div>
                          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", fontSize: 11, color: "#3a3a3a" }}>
                            <span>👤 {p.name}</span>
                            <span>✉ {p.email}</span>
                            <span>🕐 {timeAgo(p.submittedAt)}</span>
                            {p.price && p.price !== "—" && <span>💰 {p.price}</span>}
                          </div>
                          {p.mainIssue && (
                            <div style={{
                              marginTop: 8, fontSize: 11, color: "#444",
                              background: "#111", borderRadius: 6, padding: "6px 10px",
                              borderLeft: "2px solid #1e1e1e", lineHeight: 1.5,
                            }}>
                              {p.mainIssue.slice(0, 120)}{p.mainIssue.length > 120 ? "…" : ""}
                            </div>
                          )}
                        </div>

                        {/* Actions */}
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "flex-start", flexShrink: 0 }}>
                          <button onClick={() => setTestingProject(p)} style={{padding:"6px 10px",borderRadius:7,fontSize:11,fontWeight:700,border:"1px solid #a78bfa44",background:"#a78bfa11",color:"#c4b5fd",cursor:"pointer"}}>Testing details</button><button onClick={async()=>{const r=await fetch(`${apiBase}/api/projects/${encodeURIComponent(p.id)}/test-flag`,{method:"PATCH",headers:{"Content-Type":"application/json","x-admin-key":adminPw},body:JSON.stringify({is_test:p.is_test!==true})});const d=await r.json();if(!r.ok)window.alert(`${r.status}: ${d.error}`);else setProjects(prev=>prev.map(x=>x.id===p.id?d.project:x));}} style={{padding:"6px 10px",borderRadius:7,fontSize:11,fontWeight:700,border:"1px solid #f59e0b44",background:"#f59e0b11",color:"#fbbf24",cursor:"pointer"}}>{p.is_test?"Unmark test":"Mark as test project"}</button>{p.is_test===true&&<button onClick={async()=>{const confirmation=window.prompt(`Type ${p.id} to permanently delete this test project and its related records.`);if(confirmation!==p.id)return;const r=await fetch(`${apiBase}/api/projects/${encodeURIComponent(p.id)}/test-project`,{method:"DELETE",headers:{"Content-Type":"application/json","x-admin-key":adminPw},body:JSON.stringify({confirmation})});const d=await r.json();if(!r.ok)window.alert(`${r.status}: ${d.error}`);else setProjects(prev=>prev.filter(x=>x.id!==p.id));}} style={{padding:"6px 10px",borderRadius:7,fontSize:11,fontWeight:700,border:"1px solid #ef444444",background:"#ef444411",color:"#fca5a5",cursor:"pointer"}}>Delete test project</button>}
                          {(p.platform || /test|play|app/i.test(p.service || "")) && <button onClick={() => setOnboardingProject(p)} style={{padding:"6px 10px",borderRadius:7,fontSize:11,fontWeight:700,border:"1px solid #38bdf844",background:"#38bdf811",color:"#7dd3fc",cursor:"pointer"}}>Onboarding · Files</button>}
                          {(p.status === "active" || !p.status) && (
                            <button onClick={() => updateStatus(p.id, "in-analysis")} disabled={updating === p.id}
                              style={{
                                padding: "6px 11px", borderRadius: 7, fontSize: 11, fontWeight: 700,
                                border: "1px solid #38bdf833", background: "#38bdf80d",
                                color: "#38bdf8", cursor: "pointer", opacity: updating === p.id ? 0.5 : 1,
                              }}>
                              ▶ Analyse
                            </button>
                          )}
                          {p.status === "in-analysis" && (
                            <button onClick={() => updateStatus(p.id, "pending-delivery")} disabled={updating === p.id}
                              style={{
                                padding: "6px 11px", borderRadius: 7, fontSize: 11, fontWeight: 700,
                                border: "1px solid #ffaa0033", background: "#ffaa000d",
                                color: "#ffaa00", cursor: "pointer", opacity: updating === p.id ? 0.5 : 1,
                              }}>
                              📤 Deliver
                            </button>
                          )}
                          {p.status === "pending-delivery" && (
                            <span style={{ fontSize: 11, color: "#ffaa00", fontWeight: 700, padding: "6px 0" }}>
                              ⏳ Awaiting
                            </span>
                          )}
                          {p.status === "pending-cancellation" && (
                            <div style={{ display: "flex", gap: 5 }}>
                              <button onClick={() => updateStatus(p.id, "cancelled")} disabled={updating === p.id}
                                style={{
                                  padding: "5px 9px", borderRadius: 7, fontSize: 11, fontWeight: 700,
                                  border: "1px solid #ff666633", background: "#ff66660d",
                                  color: "#ff6666", cursor: "pointer",
                                }}>
                                ✓ Cancel
                              </button>
                              <button onClick={() => updateStatus(p.id, "in-analysis")} disabled={updating === p.id}
                                style={{
                                  padding: "5px 9px", borderRadius: 7, fontSize: 11, fontWeight: 700,
                                  border: "1px solid #4ade8033", background: "#4ade800d",
                                  color: "#4ade80", cursor: "pointer",
                                }}>
                                ✗ Deny
                              </button>
                            </div>
                          )}
                          {p.status === "completed" && (
                            <span style={{ fontSize: 11, color: "#4ade80", fontWeight: 700 }}>✓ Done</span>
                          )}
                          {p.status === "cancelled" && (
                            <span style={{ fontSize: 11, color: "#6b7280", fontWeight: 700 }}>✕ Cancelled</span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Payment pending */}
                    {p.payment?.status === "pending" && (
                      <div style={{
                        background: "#38bdf805", border: "1px solid #38bdf822",
                        borderRadius: 10, padding: "12px 16px", marginTop: 5,
                      }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                          <div>
                            <div style={{ fontSize: 11, fontWeight: 700, color: "#38bdf8", marginBottom: 4 }}>
                              💰 Payment Pending Verification
                            </div>
                            <div style={{ fontSize: 10, color: "#38bdf8aa", display: "flex", gap: 10, flexWrap: "wrap" }}>
                              <span>{p.payment.amount} {p.payment.currency}</span>
                              <span>{p.payment.method === "whop" ? "Whop" : p.payment.method}</span>
                              <span>{timeAgo(p.payment.requested_at)}</span>
                            </div>
                          </div>
                          <button onClick={() => setExpandedPayment(expandedPayment === p.id ? null : p.id)}
                            style={{
                              padding: "5px 10px", borderRadius: 6, fontSize: 11, fontWeight: 700,
                              border: "1px solid #38bdf833", background: "#38bdf811",
                              color: "#38bdf8", cursor: "pointer",
                            }}>
                            {expandedPayment === p.id ? "Hide" : "View"}
                          </button>
                        </div>
                        {expandedPayment === p.id && (
                          <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid #38bdf822" }}>
                            {p.payment.whop_payment_id && <div style={{ fontSize: 11, color: "#38bdf8", marginBottom: 8 }}>Whop payment ID: {p.payment.whop_payment_id}</div>}
                            {p.payment.history?.length > 0 && <div style={{ fontSize: 10, color: "#8899aa", marginBottom: 10 }}>Payment history: {p.payment.history.map((attempt, index) => `${index + 1}. ${attempt.method === "whop" ? "Whop" : attempt.method || "unknown"} — ${attempt.status || "—"}`).join(" · ")}</div>}
                            {p.payment.receiptImage && (
                              <div style={{ marginBottom: 12 }}>
                                <div style={{ fontSize: 10, color: "#38bdf8aa", fontWeight: 700, marginBottom: 6 }}>RECEIPT</div>
                                <img src={p.payment.receiptImage} alt="Receipt" style={{
                                  maxWidth: "100%", maxHeight: 260, borderRadius: 8,
                                  border: "1px solid #38bdf833",
                                }}/>
                              </div>
                            )}
                            <div style={{ display: "flex", gap: 8 }}>
                              <button onClick={() => confirmPayment(p.id)} disabled={updating === p.id}
                                style={{
                                  flex: 1, padding: "9px 0", borderRadius: 8, fontSize: 12, fontWeight: 700,
                                  border: "1px solid #4ade8033", background: "#4ade8011",
                                  color: "#4ade80", cursor: "pointer", opacity: updating === p.id ? 0.5 : 1,
                                }}>
                                {updating === p.id ? "…" : "✅ Confirm"}
                              </button>
                              <button onClick={() => rejectPayment(p.id)} disabled={updating === p.id}
                                style={{
                                  flex: 1, padding: "9px 0", borderRadius: 8, fontSize: 12, fontWeight: 700,
                                  border: "1px solid #ff444433", background: "#ff444408",
                                  color: "#ff6b6b", cursor: "pointer", opacity: updating === p.id ? 0.5 : 1,
                                }}>
                                ❌ Reject
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Paid */}
                    {p.payment?.status === "paid" && (
                      <div style={{
                        background: "#4ade8005", border: "1px solid #4ade8022",
                        borderRadius: 10, padding: "9px 16px", marginTop: 5,
                        display: "flex", alignItems: "center", gap: 8,
                      }}>
                        <span>✅</span>
                        <span style={{ fontSize: 11, fontWeight: 700, color: "#4ade80" }}>
                          {p.payment.method === "whop" ? "Whop Payment Confirmed" : "Payment Confirmed"}
                        </span>
                        <span style={{ fontSize: 10, color: "#4ade8055" }}>
                          {p.payment.method === "whop" ? (
                            <>
                              Paid: {p.payment.total ?? p.payment.amount} {p.payment.currency}
                              {p.payment.subtotal != null && <> · List price: {p.payment.subtotal} {p.payment.currency}</>}
                              {p.payment.promo_code && <> · Promo: {p.payment.promo_code}</>}
                              {` · Whop ID: ${p.payment.whop_payment_id || "—"}`}
                            </>
                          ) : (
                            `${p.payment.amount} ${p.payment.currency} · ${timeAgo(p.payment.confirmed_at || p.payment.requested_at)}`
                          )}
                        </span>
                        {p.payment.history?.length > 0 && (
                          <span style={{ fontSize: 10, color: "#666" }}>
                            · History: {p.payment.history.map((attempt, index) => `${index + 1}. ${attempt.method || "unknown"} (${attempt.status || "—"})`).join(" · ")}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Feedback */}
                    {p.feedback && (
                      <div style={{
                        background: "#ffaa0805", border: "1px solid #ffaa0822",
                        borderRadius: 10, padding: "12px 16px", marginTop: 5,
                      }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <div>
                            <span style={{ fontSize: 11, fontWeight: 700, color: "#ffaa00" }}>⭐ Feedback</span>
                            <span style={{ fontSize: 10, color: "#ffaa0077", marginLeft: 8 }}>
                              {p.feedback.rating}/5 · {timeAgo(p.feedback.submitted_at)}
                            </span>
                          </div>
                          <button onClick={() => setExpandedFeedback(expandedFeedback === p.id ? null : p.id)}
                            style={{
                              padding: "4px 10px", borderRadius: 6, fontSize: 11, fontWeight: 700,
                              border: "1px solid #ffaa0033", background: "#ffaa0011",
                              color: "#ffaa00", cursor: "pointer",
                            }}>
                            {expandedFeedback === p.id ? "Hide" : "Read"}
                          </button>
                        </div>
                        {expandedFeedback === p.id && p.feedback.comment && (
                          <div style={{
                            marginTop: 10, paddingTop: 10, borderTop: "1px solid #ffaa0822",
                            fontSize: 12, color: "#ffaa00cc", lineHeight: 1.6, fontStyle: "italic",
                          }}>
                            "{p.feedback.comment}"
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {/* ── MESSAGES TAB ── */}
        {activeTab === "messages" && (
          <MessagesPanel projects={projects} adminPw={adminPw} />
        )}

        {activeTab === "settings" && <ProjectOnboardingSettings adminPw={adminPw} />}

        {activeTab === "setters" && setterEnabled && (
          <Setters admin onApplicationCount={setNewSetterApplications} />
        )}
        {testingProject && <ProjectTestingDetail project={testingProject} adminPw={adminPw} onClose={() => setTestingProject(null)} />}
        {onboardingProject && <ProjectOnboardingAdmin project={onboardingProject} adminPw={adminPw} onClose={() => setOnboardingProject(null)} />}

      </div>
    </section>
  );
}
