import React, { useEffect } from "react";
import { Routes, Route, Navigate, useLocation, useNavigate } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext.jsx";
import AppShell from "./components/AppShell.jsx";
import Home from "./pages/Home.jsx";
import About from "./pages/About.jsx";
import Services from "./pages/Services.jsx";
import Intake from "./pages/Intake.jsx";
import Auth from "./pages/Auth.jsx";
import AuthCallback from "./pages/AuthCallback.jsx";
import Portal from "./pages/Portal.jsx";
import Checkout from "./pages/Checkout.jsx";
import Admin from "./pages/Admin.jsx";
import Settings from "./pages/Settings.jsx";
import FAQ from "./pages/FAQ.jsx";
import Blog from "./pages/Blog.jsx";
import Contact from "./pages/Contact.jsx";
import StreakChecker from "./pages/StreakChecker.jsx";
import Setters from "./pages/Setters.jsx";
import { captureTicketLink } from "./ticket-link.js";
import { captureReferralLink } from "./referral.js";

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidCatch(error, info) {
    console.error("[AppErrorBoundary] route render failed", { reason: error?.message || "unknown", componentStack: info?.componentStack || "" });
  }
  render() {
    if (this.state.error) {
      return (
        <div style={{
          padding: 24, color: "#fff", background: "#200",
          fontFamily: "monospace", whiteSpace: "pre-wrap",
        }}>
          <h2 style={{ color: "#ff6b6b" }}>App crashed:</h2>
          <div>{this.state.error.message}</div>
          <div style={{ marginTop: 16, fontSize: 12, opacity: 0.7 }}>
            {this.state.error.stack}
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    const checker = location.pathname === "/streak-checker";
    const myTests = location.pathname === "/my-tests";
    const title = checker ? "Streak Checker | T&R Labs" : myTests ? "My Tests | T&R Labs" : "T&R Labs | Google Play Testing Support";
    const description = checker || myTests ? "Check whether your Google Play 14-day testing streak is safe, simulate tester dropouts, and keep a daily log in My Tests." : "T&R Labs supports Google Play closed-testing participation with real testers, daily streak monitoring and launch support.";
    const image = checker ? "https://portal.trlabs.tech/og-streak-checker.png" : "https://portal.trlabs.tech/og-image.png?v=2";
    const url = `https://portal.trlabs.tech${location.pathname}`;
    document.title = title;
    const alt = checker ? "Streak Checker by T&R Labs: check whether your Google Play 14-day streak is safe, simulate dropouts, and keep a daily log." : "T&R Labs: Google Play testing support with real testers and daily streak monitoring.";
    const values = {"og:title":title,"og:description":description,"og:type":"website","og:url":url,"og:image":image,"og:image:width":"1200","og:image:height":"630","og:image:type":"image/png","og:image:alt":alt,"twitter:card":"summary_large_image","twitter:title":title,"twitter:description":description,"twitter:image":image,"twitter:image:alt":alt};
    for (const [key, content] of Object.entries(values)) { const attr = key.startsWith("og:") ? "property" : "name"; let tag = document.querySelector(`meta[${attr}="${key}"]`); if (!tag) { tag = document.createElement("meta"); tag.setAttribute(attr,key); document.head.appendChild(tag); } tag.content = content; }
    if (new URLSearchParams(location.search).has("ticket") || location.pathname === "/services") {
      captureTicketLink(location.search);
    }
    const params = new URLSearchParams(location.search);
    const result = captureReferralLink(location.search);
    if (params.has("ref")) {
      console.info("[ref]", {
        captured: result.captured ? "yes" : "no",
        kept_existing: result.keptExisting ? "yes" : "no",
        saved_on_project: "no",
      });
      params.delete("ref");
      navigate({
        pathname: location.pathname,
        search: params.size ? `?${params}` : "",
        hash: location.hash,
      }, { replace: true });
    }
  }, [location.pathname, location.search, location.hash, navigate]);

  return (
    <ErrorBoundary>
      <AuthProvider>
        <AppShell>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/about" element={<About />} />
            <Route path="/services" element={<Services />} />
            <Route path="/faq" element={<FAQ />} />
            <Route path="/blog" element={<Blog />} />
            <Route path="/blog/:slug" element={<Blog />} />
            <Route path="/contact" element={<Contact />} />
            <Route path="/streak-checker" element={<StreakChecker />} />
            <Route path="/my-tests" element={<StreakChecker />} />
            <Route path="/intake" element={<Intake />} />
            <Route path="/portal" element={<Portal />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/checkout/:projectId" element={<Checkout />} />
            <Route path="/login" element={<Auth />} />
            <Route path="/auth/callback" element={<AuthCallback />} />
            <Route path="/admin" element={<Admin />} />
            <Route path="/setters" element={<Setters />} />
            <Route path="/admin/setters" element={<Setters admin />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AppShell>
      </AuthProvider>
    </ErrorBoundary>
  );
}
