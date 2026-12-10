import React from "react";
import { Link } from "react-router-dom";

const COMMUNITY_URL = import.meta.env.VITE_DISCORD_INVITE_URL || "https://discord.gg/G5cTHe87uQ";

export function ServiceCtas({ compact = false }) {
  return <div className={`service-ctas${compact ? " compact" : ""}`}>
    <Link className="btn btn-primary" to="/services">Choose a service</Link>
    <Link className="btn btn-ghost" to="/streak-checker">Check your streak (free)</Link>
    <a className="community-link" href={COMMUNITY_URL} target="_blank" rel="noopener noreferrer">Join our free community</a>
  </div>;
}

export function StreakCheckerPreview({ compact = false }) {
  return <section className={`streak-preview${compact ? " compact" : ""}`} aria-label="Streak Checker preview">
    <div className="streak-preview-card">
      <div className="streak-preview-ring" aria-label="Day 9 of 14"><span><strong>Day 9</strong><small>of 14</small></span></div>
      <div className="streak-preview-copy">
        <div className="streak-preview-top"><span className="streak-preview-risk">At risk</span><span className="section-tag">// Free tool</span></div>
        <h2>Check if your 14-day streak is safe</h2>
        <ul><li>Check your streak risk</li><li>Simulate tester dropouts</li><li>Keep a daily tester log in My Tests</li></ul>
        <Link className="btn btn-primary" to="/streak-checker">Open Streak Checker</Link>
      </div>
    </div>
  </section>;
}
