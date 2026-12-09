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
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AppShell>
      </AuthProvider>
    </ErrorBoundary>
  );
}
