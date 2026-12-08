import React, { useState } from "react";
import { Link } from "react-router-dom";

const SUPPORT_EMAIL = "support@trlabs.tech";
const DISCORD_URL = "https://discord.gg/G5cTHe87uQ";

export default function Contact() {
  const [status, setStatus] = useState("");

  function handleSubmit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") || "").trim();
    const email = String(form.get("email") || "").trim();
    const topic = String(form.get("topic") || "General question").trim();
    const message = String(form.get("message") || "").trim();
    const subject = `[T&R Labs] ${topic}`;
    const body = `Name: ${name}\nReply to: ${email}\n\n${message}`;
    window.location.href = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    setStatus("Your email app should open with your message prepared. Review it and press Send there. If it does not open, email support@trlabs.tech directly.");
  }

  return (
    <section className="editorial-page page-pad-top">
      <div className="container">
        <header className="editorial-hero">
          <div className="section-tag">// Contact T&amp;R Labs</div>
          <h1>Talk to a real person<br /><span>before you start a project.</span></h1>
          <p>
            Questions about tester coordination, package scope, or launch readiness? You can contact us without creating an account. Formal project intake and client portal access remain available separately.
          </p>
        </header>

        <div className="contact-layout">
          <div className="contact-methods" aria-label="Contact options">
            <article className="contact-card">
              <span className="contact-kicker">DIRECT EMAIL</span>
              <h2>Email the support team</h2>
              <p>Use the form or write to us directly. The form opens your email app so you can review and send the message yourself.</p>
              <a className="contact-link" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
            </article>
            <article className="contact-card">
              <span className="contact-kicker">COMMUNITY</span>
              <h2>Join our Discord</h2>
              <p>Use the existing T&amp;R Labs Discord community for general questions and community discussion. Do not post private app credentials or sensitive project information in public channels.</p>
              <a className="contact-link" href={DISCORD_URL} target="_blank" rel="noopener noreferrer">Open the Discord community ↗</a>
            </article>
            <article className="contact-card contact-card-note">
              <span className="contact-kicker">PROJECTS</span>
              <h2>Ready to discuss a project?</h2>
              <p>Formal project submissions are handled through the existing client intake flow.</p>
              <Link className="contact-link" to="/intake">Go to project intake →</Link>
            </article>
          </div>

          <form className="contact-form" onSubmit={handleSubmit}>
            <div className="form-head">
              <div className="section-tag">// Open inquiry</div>
              <h2>Send a question</h2>
              <p id="contact-form-help">No account is required. Submitting opens your default email app; your message is not sent until you choose Send in that app.</p>
            </div>
            <div className="field">
              <label htmlFor="contact-name">Your name</label>
              <input id="contact-name" name="name" autoComplete="name" maxLength={100} required />
            </div>
            <div className="field">
              <label htmlFor="contact-email">Email address</label>
              <input id="contact-email" name="email" type="email" autoComplete="email" maxLength={254} required />
            </div>
            <div className="field">
              <label htmlFor="contact-topic">What can we help with?</label>
              <select id="contact-topic" name="topic" defaultValue="General question">
                <option>General question</option>
                <option>Google Play testing</option>
                <option>Package comparison</option>
                <option>Custom QA scope</option>
                <option>Existing project</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="contact-message">Message</label>
              <textarea id="contact-message" name="message" rows={6} maxLength={5000} required aria-describedby="contact-form-help" />
            </div>
            <button className="btn btn-primary contact-submit" type="submit">Continue in email app</button>
            <p className="contact-fallback">If your device does not open an email app, send your note to <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.</p>
            <p className="contact-status" role="status" aria-live="polite">{status}</p>
          </form>
        </div>
      </div>
    </section>
  );
}
