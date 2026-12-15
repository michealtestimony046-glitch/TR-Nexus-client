import React from "react";
import { Link } from "react-router-dom";

const MILESTONES = [
  { label: "Request received", detail: "Your project has been added to the workspace.", state: "complete" },
  { label: "Testing & analysis", detail: "The team is reviewing your launch needs.", state: "active" },
  { label: "Report & next steps", detail: "Your findings will appear here when ready.", state: "upcoming" },
];

export default function DashboardPreview({ destination = "/login", children }) {
  return (
    <div className={`dashboard-preview-shell${children ? " has-device-preview" : ""}`}>
      <div className="dashboard-preview" role="group" aria-label="Illustrative preview of the T and R Labs client portal">
        <aside className="dashboard-preview-sidebar" aria-hidden="true">
          <div className="preview-sidebar-label">WORKSPACE</div>
          <div className="preview-nav-item is-active">
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/></svg>
            Overview
          </div>
          <div className="preview-nav-item">
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M7 3h7l5 5v13H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/><path d="M14 3v6h5M9 14h6M9 17h4"/></svg>
            Projects
          </div>
          <div className="preview-nav-item">
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M21 11.5a8.5 8.5 0 0 1-12.5 7.5L3 21l1.7-5.1A8.5 8.5 0 1 1 21 11.5Z"/><path d="M8 12h.01M12 12h.01M16 12h.01"/></svg>
            Messages
          </div>
          <div className="preview-sidebar-spacer" />
          <div className="preview-user">
            <span className="preview-user-avatar" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="8" r="3.5"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/></svg>
            </span>
            <span><strong>Client workspace</strong><small>Private &amp; secure</small></span>
          </div>
        </aside>

        <div className="dashboard-preview-main">
          <div className="preview-topbar">
            <div className="preview-breadcrumb">T&amp;R LABS <span>/</span> CLIENT PORTAL</div>
            <span className="preview-online"><i /> Workspace ready</span>
          </div>

          <div className="preview-content">
            <div className="preview-overline">A CLEAR VIEW OF WHAT'S NEXT</div>
            <h2>Your launch, in progress.</h2>
            <p className="preview-intro">One secure place to follow updates, review deliverables, and talk with your team.</p>

            <div className="preview-project-layout">
              <article className="preview-project-card">
              <div className="preview-project-heading">
                <div>
                  <span className="preview-project-label">EXAMPLE PROJECT</span>
                  <h3>App launch support</h3>
                  <p>Testing coordination · QA review</p>
                </div>
                <span className="preview-project-status"><i /> IN PROGRESS</span>
              </div>

              <div className="preview-progress-heading"><span>Project journey</span><span>Live updates</span></div>
              <div className="preview-progress-track"><span /></div>

              <div className="preview-milestones">
                {MILESTONES.map((milestone) => (
                  <div className={`preview-milestone ${milestone.state}`} key={milestone.label}>
                    <span className="preview-milestone-mark" aria-hidden="true">
                      {milestone.state === "complete" ? "✓" : milestone.state === "active" ? "•" : ""}
                    </span>
                    <div><strong>{milestone.label}</strong><small>{milestone.detail}</small></div>
                  </div>
                ))}
              </div>
              </article>
              {children && <div className="dashboard-phone-slot" aria-hidden="true">{children}</div>}
            </div>

            <div className="preview-footer-row">
              <span className="preview-secure-note"><span aria-hidden="true">✦</span> Built around your project</span>
              <Link className="preview-open-link" to={destination}>Explore the portal <span aria-hidden="true">↗</span></Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
