import React, { useState, useEffect } from "react";
import { NavLink, Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { getSession, apiBase } from "../auth.js";
import InstallPrompt from "./InstallPrompt.jsx";
import ChatModal from "./ChatModal.jsx";
import ChristmasPromoBanner from "./ChristmasPromoBanner.jsx";
import ChristmasTheme, { ChristmasBrandMark } from "./ChristmasTheme.jsx";

const Icon = {
  home: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 11l9-8 9 8M5 10v10h14V10" />
    </svg>
  ),
  info: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8h.01M11 12h1v5h1" />
    </svg>
  ),
  grid: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <rect x="14" y="14" width="7" height="7" rx="1" />
    </svg>
  ),
  send: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z" />
    </svg>
  ),
  portal: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="7" r="3.5" />
      <path d="M 12 11 C 9.5 11 7 12.5 7 14.5 L 7 21 L 17 21 L 17 14.5 C 17 12.5 14.5 11 12 11" />
      <circle cx="19" cy="5" r="3" fill="currentColor" />
      <path d="M 17.5 5 L 18.5 6 L 20.5 4" stroke="white" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
};

const TABS = [
  { to: "/", label: "Home", icon: Icon.home, end: true },
  { to: "/about", label: "About", icon: Icon.info },
  { to: "/services", label: "Services", icon: Icon.grid },
  { to: "/portal", label: "Portal", icon: Icon.portal, primary: true },
];

const TABS_LOGGED_IN = [
  { to: "/", label: "Home", icon: Icon.home, end: true },
  { to: "/about", label: "About", icon: Icon.info },
  { to: "/services", label: "Services", icon: Icon.grid },
  { to: "/portal", label: "Portal", icon: Icon.portal, primary: true },
];

const PORTAL_TABS = [
  { to: "/portal", label: "Overview", icon: Icon.home, end: true },
  { to: "/portal?view=projects", label: "Projects", icon: Icon.grid },
  { to: "/portal?view=messages", label: "Messages", icon: Icon.send },
  { to: "/settings", label: "Settings", icon: Icon.portal },
];

const RESOURCE_LINKS = [
  { to: "/streak-checker", label: "Streak Checker" },
  { to: "/faq", label: "FAQ" },
  { to: "/blog", label: "Learn" },
  { to: "/contact", label: "Contact" },
];

function Brand() {
  return (
    <Link to="/" className="brand">
      <ChristmasBrandMark />
      <span className="brand-text">T&amp;R Labs</span>
    </Link>
  );
}

function accountLabel(session) {
  return String(session?.username || session?.name || "Account").trim() || "Account";
}

// Returns { unreadCount, firstUnreadProjectId, firstUnreadMessages }
async function fetchUnreadInfo() {
  const s = getSession();
  if (!s) return { unreadCount: 0, firstUnreadProjectId: null, firstUnreadMessages: [] };

  try {
    const res = await fetch(`${apiBase}/api/projects`, {
      headers: { Authorization: `Bearer ${s.token}` },
    });
    const data = await res.json();
    if (!data.ok || !data.projects?.length) {
      return { unreadCount: 0, firstUnreadProjectId: null, firstUnreadMessages: [] };
    }

    let totalUnread = 0;
    let firstUnreadProjectId = null;
    let firstUnreadMessages = [];

    for (const project of data.projects) {
      const msgRes = await fetch(`${apiBase}/api/projects/${project.id}/messages`, {
        headers: { Authorization: `Bearer ${s.token}` },
      });
      const msgData = await msgRes.json();
      if (msgData.ok) {
        const unread = msgData.messages.filter((m) => !m.read && m.sender === "admin");
        totalUnread += unread.length;

        // Track the first project that has unread messages
        if (unread.length > 0 && !firstUnreadProjectId) {
          firstUnreadProjectId = project.id;
          firstUnreadMessages  = msgData.messages;
        }
      }
    }

    return { unreadCount: totalUnread, firstUnreadProjectId, firstUnreadMessages };
  } catch (err) {
    console.error("[AppShell] fetchUnreadInfo error:", err);
    return { unreadCount: 0, firstUnreadProjectId: null, firstUnreadMessages: [] };
  }
}

export default function AppShell({ children }) {
  const location = useLocation();
  const navigate  = useNavigate();
  const { session, logout } = useAuth();
  const isPortal = location.pathname === "/portal";

  const [totalUnread,    setTotalUnread   ] = useState(0);
  const [showChatModal,  setShowChatModal ] = useState(false);
  const [chatMessages,   setChatMessages  ] = useState([]);
  const [chatProjectId,  setChatProjectId ] = useState(null);
  const [setterEnabled, setSetterEnabled] = useState(true);
  const [bottomNavCollapsed, setBottomNavCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    let live = true;
    fetch(`${apiBase}/api/setters/config`).then(async (response) => {
      const data = await response.json().catch(() => ({}));
      if (!live) return;
      setSetterEnabled(response.ok && data.enabled === true);
    }).catch((error) => {
      console.error("[AppShell] Setter config request failed:", error);
    });
    return () => { live = false; };
  }, []);

  // Scroll to top on route change
  React.useEffect(() => {
    window.scrollTo(0, 0);
    setBottomNavCollapsed(false);
    setMobileMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileMenuOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") setMobileMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileMenuOpen]);

  useEffect(() => {
    let previousY = window.scrollY;
    const onScroll = () => {
      const currentY = window.scrollY;
      if (!window.matchMedia("(max-width: 720px)").matches || isPortal) {
        setBottomNavCollapsed(false);
        previousY = currentY;
        return;
      }

      const delta = currentY - previousY;
      if (currentY <= 24) {
        setBottomNavCollapsed(false);
      } else if (Math.abs(delta) > 6) {
        setBottomNavCollapsed(true);
      }
      previousY = currentY;
    };
    const onResize = () => {
      if (!window.matchMedia("(max-width: 720px)").matches || isPortal) setBottomNavCollapsed(false);
      previousY = window.scrollY;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
    };
  }, [isPortal]);

  // Load unread count on mount / session change
  useEffect(() => {
    if (!session) { setTotalUnread(0); return; }
    fetchUnreadInfo().then(({ unreadCount }) => setTotalUnread(unreadCount));
  }, [session]);

  // Auto-refresh unread count every 8 seconds
  useEffect(() => {
    if (!session) return;
    const interval = setInterval(() => {
      fetchUnreadInfo().then(({ unreadCount }) => setTotalUnread(unreadCount));
    }, 8000);
    return () => clearInterval(interval);
  }, [session]);

  // ── Open chat: find the right project ─────────────────────────────────────
  async function handleChatOpen() {
    if (!session) return;

    const { unreadCount, firstUnreadProjectId, firstUnreadMessages } = await fetchUnreadInfo();

    if (firstUnreadProjectId) {
      // Open the project that has unread messages
      setChatProjectId(firstUnreadProjectId);
      setChatMessages(firstUnreadMessages);
      setTotalUnread(unreadCount);
      setShowChatModal(true);
    } else {
      // No unread messages — fetch first available project and open that
      try {
        const s = getSession();
        const res = await fetch(`${apiBase}/api/projects`, {
          headers: { Authorization: `Bearer ${s.token}` },
        });
        const data = await res.json();

        if (data.ok && data.projects?.length > 0) {
          const firstProject = data.projects[0];

          // Load messages for that project
          const msgRes = await fetch(`${apiBase}/api/projects/${firstProject.id}/messages`, {
            headers: { Authorization: `Bearer ${s.token}` },
          });
          const msgData = await msgRes.json();

          setChatProjectId(firstProject.id);
          setChatMessages(msgData.ok ? msgData.messages : []);
          setShowChatModal(true);
        } else {
          // User has no projects at all — send them to portal
          navigate("/portal");
        }
      } catch (err) {
        console.error("[AppShell] handleChatOpen error:", err);
        navigate("/portal");
      }
    }
  }

  const portalView = new URLSearchParams(location.search).get("view") || "overview";
  const isHome = location.pathname === "/";
  const bottomTabs = isPortal ? PORTAL_TABS : (session ? TABS_LOGGED_IN : TABS);
  const resourceLinks = setterEnabled ? [...RESOURCE_LINKS, { to: "/setters", label: "Setters" }] : RESOURCE_LINKS;
  const mobileLinks = [...TABS, ...resourceLinks];
  const closeMobileMenu = () => setMobileMenuOpen(false);
  const currentBottomPage = isPortal
    ? PORTAL_TABS.find((item) => (item.to.split("?view=")[1] || "overview") === portalView)
    : [...bottomTabs, ...resourceLinks].find((item) =>
      item.end ? location.pathname === item.to : location.pathname === item.to || location.pathname.startsWith(`${item.to}/`)
    );
  const currentBottomIcon = currentBottomPage?.icon || (
    location.pathname.startsWith("/services") || location.pathname === "/streak-checker" ? Icon.grid :
      location.pathname.startsWith("/portal") || location.pathname === "/setters" ? Icon.portal :
        location.pathname === "/contact" ? Icon.send : Icon.info
  );
  const currentBottomLabel = currentBottomPage?.label || "Current page";

  return (
    <div className={`shell${isHome ? " home-shell" : ""}${isPortal ? " portal-shell" : ""}`}>
      <ChristmasPromoBanner />
      <ChristmasTheme />
      {isPortal && (
        <aside className="portal-workspace-sidebar" aria-label="Client workspace">
          <Link to="/portal" className="portal-workspace-brand"><ChristmasBrandMark /><span><b>WORKSPACE</b><small>T&amp;R Labs</small></span></Link>
          <div className="portal-workspace-nav-label">Workspace</div>
          <nav className="portal-workspace-nav" aria-label="Workspace sections">
            <Link to="/portal" aria-current={!location.search || location.search === "?view=overview" ? "page" : undefined} className={!location.search || location.search === "?view=overview" ? "active" : ""}><span aria-hidden="true">⌂</span>Overview</Link>
            <Link to="/portal?view=projects" aria-current={location.search === "?view=projects" ? "page" : undefined} className={location.search === "?view=projects" ? "active" : ""}><span aria-hidden="true">▦</span>Projects</Link>
            <Link to="/portal?view=messages" aria-current={location.search === "?view=messages" ? "page" : undefined} className={location.search === "?view=messages" ? "active" : ""}><span aria-hidden="true">◌</span>Messages{totalUnread > 0 && <em>{totalUnread}</em>}</Link>
            <NavLink to="/settings"><span aria-hidden="true">⚙</span>Settings</NavLink>
          </nav>
          <div className="portal-workspace-profile">
            <span className="portal-avatar">{accountLabel(session).slice(0, 2).toUpperCase()}</span>
            <span><b>{accountLabel(session)}</b><small>{session?.email || "Client account"}</small></span>
            <button type="button" aria-label="Sign out" onClick={() => { logout(); navigate("/login"); }}>↗</button>
          </div>
        </aside>
      )}
      <nav className={`nav${mobileMenuOpen ? " mobile-nav-menu-open" : ""}`}>
          <div className="container nav-inner">
            <Brand />
            <div className="nav-links">
              {[...TABS.filter((t) => !t.primary), ...resourceLinks].map((t) => (
                <NavLink
                  key={t.to}
                  to={t.to}
                  end={t.end}
                  className={({ isActive }) => (isActive ? "active" : "")}
                >
                  {t.label}
                </NavLink>
              ))}
              {session ? (
                <div className="nav-user">
                  <NavLink to="/portal" className="nav-portal">
                    <svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <circle cx="12" cy="7" r="3.5" />
                      <path d="M 12 11 C 9.5 11 7 12.5 7 14.5 L 7 21 L 17 21 L 17 14.5 C 17 12.5 14.5 11 12 11" />
                      <circle cx="19" cy="5" r="3" fill="currentColor" />
                      <path d="M 17.5 5 L 18.5 6 L 20.5 4" stroke="white" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    Portal
                  </NavLink>
                  <span className="nav-user-name" title={accountLabel(session)}>{accountLabel(session)}</span>
                  <button className="nav-logout" onClick={logout}>Sign Out</button>
                </div>
              ) : (
                <NavLink to="/services" className="nav-cta">Choose a service</NavLink>
              )}
            </div>
            <div className="mobile-nav-actions">
              <NavLink to="/services" className="mobile-nav-service" onClick={closeMobileMenu}>Choose a service</NavLink>
              <button
                type="button"
                className="mobile-menu-toggle"
                aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
                aria-expanded={mobileMenuOpen}
                aria-controls="mobile-page-menu"
                onClick={() => setMobileMenuOpen((open) => !open)}
              >
                <span /><span /><span />
              </button>
            </div>
          </div>
          {mobileMenuOpen && (
            <div className="mobile-page-menu" id="mobile-page-menu" aria-label="All pages">
              {mobileLinks.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) => `mobile-page-link${isActive ? " active" : ""}`}
                  onClick={closeMobileMenu}
                >
                  {item.label}
                </NavLink>
              ))}
              {session && (
                <>
                  <span className="mobile-account-name">Signed in as {accountLabel(session)}</span>
                  <button type="button" className="mobile-page-link mobile-sign-out" onClick={() => { closeMobileMenu(); logout(); }}>
                    Sign out
                  </button>
                </>
              )}
            </div>
          )}
      </nav>

      {isPortal && <div className="portal-mobile-topbar"><Link to="/portal"><span className="portal-mobile-eyebrow">T&amp;R LABS / CLIENT PORTAL</span><strong>Workspace</strong></Link><span className="portal-avatar">{accountLabel(session).slice(0, 2).toUpperCase()}</span></div>}

      <main className="shell-main">{children}</main>

      {!isHome && !location.pathname.startsWith("/admin") && (
        <footer className="global-footer">
          <div className="container global-footer-inner">
            <span>Questions before you start? <a href="mailto:support@trlabs.tech">support@trlabs.tech</a></span>
            <nav aria-label="Resources and contact">
              <Link to="/streak-checker">Streak Checker</Link>
              <Link to="/faq">FAQ</Link>
              <Link to="/blog">Learn</Link>
              <Link to="/contact">Contact</Link>
            </nav>
          </div>
        </footer>
      )}

      <nav className={`bottom-nav${bottomNavCollapsed ? " bottom-nav-collapsed" : ""}`} aria-label="Primary">
        <button
          type="button"
          className="bottom-nav-current"
          aria-label={`Expand bottom navigation. Current page: ${currentBottomLabel}`}
          onClick={() => setBottomNavCollapsed(false)}
        >
          <span aria-hidden="true">{currentBottomIcon}</span>
        </button>
        {bottomTabs.map((t) => {
          const isPortalTab = isPortal && t.to.startsWith("/portal");
          const targetView = t.to.split("?view=")[1] || "overview";
          const isActive = isPortalTab && targetView === portalView;
          const content = <><span className="bn-ico" aria-hidden="true">{t.icon}</span><span className="bn-lbl">{t.label}</span></>;

          return isPortalTab ? (
            <Link key={t.to} to={t.to} aria-current={isActive ? "page" : undefined} className={`bn-tab${isActive ? " active" : ""}${t.primary ? " primary" : ""}`}>
              {content}
            </Link>
          ) : (
            <NavLink key={t.to} to={t.to} end={t.end} className={({ isActive: active }) => `bn-tab${active ? " active" : ""}${t.primary ? " primary" : ""}`}>
              {content}
            </NavLink>
          );
        })}
      </nav>

      {/* ── Chat bubble (glass) — hidden on /portal ── */}
      {session && !isPortal && (
        <button
          onClick={handleChatOpen}
          style={{
            position: "fixed", bottom: "calc(var(--bottom-nav-h) + var(--safe-bottom) + 20px)", right: 16,
            width: 48, height: 48, borderRadius: "50%",
            background: "rgba(6,12,26,0.55)",
            backdropFilter: "blur(24px)",
            WebkitBackdropFilter: "blur(24px)",
            border: "1px solid rgba(56,189,248,0.22)",
            color: "#38bdf8", cursor: "pointer",
            display: "flex", alignItems: "center", justifyContent: "center",
            boxShadow: "0 8px 32px rgba(0,0,0,0.4), inset 0 1px 0 rgba(255,255,255,0.06)",
            zIndex: 300,
            transition: "all 0.2s",
          }}
          title={
            totalUnread > 0
              ? `${totalUnread} unread message${totalUnread !== 1 ? "s" : ""}`
              : "Project Discussion"
          }
          onMouseEnter={(e) => {
            e.currentTarget.style.background = "rgba(56,189,248,0.12)";
            e.currentTarget.style.borderColor = "rgba(56,189,248,0.4)";
            e.currentTarget.style.transform = "scale(1.08)";
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = "rgba(6,12,26,0.55)";
            e.currentTarget.style.borderColor = "rgba(56,189,248,0.22)";
            e.currentTarget.style.transform = "scale(1)";
          }}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
          </svg>
          {totalUnread > 0 && (
            <span style={{
              position: "absolute", top: -5, right: -5,
              background: "#ff4444", color: "#fff",
              width: 18, height: 18, borderRadius: "50%",
              display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: 10, fontWeight: 700,
              border: "2px solid rgba(4,8,18,0.8)",
            }}>
              {totalUnread > 99 ? "99+" : totalUnread}
            </span>
          )}
        </button>
      )}

      {/* ── Chat Modal — opens on the correct project ── */}
      {showChatModal && session && chatProjectId && (
        <ChatModal
          projectId={chatProjectId}
          messages={chatMessages}
          setMessages={setChatMessages}
          onClose={() => {
            setShowChatModal(false);
            // Refresh unread count after closing
            fetchUnreadInfo().then(({ unreadCount }) => setTotalUnread(unreadCount));
          }}
        />
      )}

      <InstallPrompt />
    </div>
  );
}
