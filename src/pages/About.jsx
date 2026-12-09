import React from "react";
import { ServiceCtas } from "../components/ServiceCtas.jsx";

const MissionIcons = {
  shield: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 2l8 4v6c0 5-3.5 9.5-8 10-4.5-.5-8-5-8-10V6l8-4z"/></svg>,
  target: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/></svg>,
  globe: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 010 18M12 3a14 14 0 000 18"/></svg>,
};

const PACKAGES = [
  {
    name: "Launch Validation Starter",
    price: "$49",
    summary: "A focused first pass of real-user participation and completion verification for an Android or iOS app.",
    items: [
      "12 real testers",
      "14-day testing participation",
      "Google Play closed-testing support and TestFlight participation support",
      "Participation verification and a basic completion report",
    ],
  },
  {
    name: "Launch Intelligence",
    price: "$99",
    summary: "The Starter foundation, with a larger testing group and structured feedback to help uncover issues and user friction.",
    items: [
      "Everything in Launch Validation Starter",
      "20 real testers, structured user feedback, and QA review",
      "Basic bug discovery report and UX friction analysis",
      "Launch recommendations and priority support",
    ],
  },
  {
    name: "Launch Assurance",
    price: "$179",
    summary: "A broader quality pass for teams that want deeper checks, follow-up validation, and a documented readiness view.",
    items: [
      "Everything in Launch Intelligence, with 30 real testers",
      "Advanced QA, regression, device compatibility, and user journey validation",
      "Detailed QA report, retesting after fixes, and release risk assessment",
      "Launch consultation call and final launch readiness report",
    ],
  },
  {
    name: "Custom QA Solutions",
    price: "Custom quote",
    summary: "A scoped engagement shaped around a product, technical risk, or ongoing quality-assurance need.",
    items: [
      "Dedicated QA engineers and automation testing",
      "Performance, security, and accessibility testing",
      "Continuous or enterprise QA programs",
      "MVP development and product rescue projects",
      "A fixed quote provided within 24 hours after the scope is reviewed",
    ],
  },
];

export default function About() {
  return (
    <>
      <section className="about page-pad-top">
        <div className="about-watermark" aria-hidden="true" />
        <div className="container about-grid">
          <div className="about-body">
            <div className="section-tag">// 01 — About T&amp;R Labs</div>
            <h2 style={{ fontSize: "clamp(30px,4vw,44px)", margin: "0 0 24px", letterSpacing: "-0.02em", lineHeight: 1.1 }}>
              Launch your app<br />with confidence.
            </h2>
            <p>
              <strong>T&amp;R Labs</strong> helps app teams prepare for release through real-user
              testing, quality-assurance reviews, platform testing participation support, and
              tailored QA work. The goal is practical: give founders and product teams clearer
              evidence about how an app behaves before they rely on it with a wider audience.
            </p>
            <p>
              Our standard launch packages bring together real testers, structured participation,
              and a report suited to the package selected. As the package level increases, the
              catalog adds more testers and broader review—from feedback and UX friction analysis
              to regression checks, retesting, and a final launch-readiness report.
            </p>
            <p>
              T&amp;R Labs supports <strong>Google Play closed-testing participation</strong> and
              <strong> Apple TestFlight participation</strong>. We can help coordinate the testing
              work and document participation, but Google and Apple control their own review and
              approval decisions. Testing support is not a promise of approval, rankings, downloads,
              revenue, or a release without bugs.
            </p>
            <ServiceCtas />
          </div>
          <div className="about-stats">
            <div className="stat-card"><div className="num">12–30</div><div className="lbl">Real testers across the standard launch packages</div></div>
            <div className="stat-card"><div className="num">14 days</div><div className="lbl">Testing participation window in the standard package ladder</div></div>
            <div className="stat-card"><div className="num">4</div><div className="lbl">Cataloged package options, including custom QA</div></div>
          </div>
        </div>
      </section>

      <section className="mission">
        <div className="container">
          <div className="section-head">
            <div className="section-tag">// 02 — How We Work</div>
            <h2>Clear scope. Useful evidence. Honest expectations.</h2>
            <p>
              We describe what each package includes and keep participation periods separate from
              end-to-end delivery dates. The work and reporting depend on the service selected and
              the information available for the project.
            </p>
          </div>
          <div className="mission-grid">
            <div className="mission-card">
              <div className="ico">{MissionIcons.shield}</div>
              <h3>Test with real people</h3>
              <p>Standard packages provide real testers and participation verification. Higher tiers add structured feedback, additional QA review, regression testing, or device-compatibility checks.</p>
            </div>
            <div className="mission-card">
              <div className="ico">{MissionIcons.target}</div>
              <h3>Report what the package covers</h3>
              <p>Outputs range from a basic completion report to detailed findings, recommendations, retesting after fixes, and a final readiness report in Launch Assurance.</p>
            </div>
            <div className="mission-card">
              <div className="ico">{MissionIcons.globe}</div>
              <h3>Support platform participation</h3>
              <p>We support Google Play closed-testing and TestFlight participation. Platform eligibility, review, and approval remain with Google and Apple respectively.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="about-longform">
        <div className="container">
          <div className="about-longform-intro">
            <div className="section-tag">// 03 — Services</div>
            <h2>Choose the depth of review your release needs</h2>
            <p>
              The service catalog has three fixed-price testing packages and one custom option.
              Each tier builds on the previous one; details below reflect the current catalog.
              The service card and intake selection determine the agreed scope.
            </p>
          </div>
          <div className="about-service-grid">
            {PACKAGES.map((pkg) => (
              <article className="about-service-card" key={pkg.name}>
                <div className="about-service-top">
                  <h3>{pkg.name}</h3>
                  <span>{pkg.price}</span>
                </div>
                <p>{pkg.summary}</p>
                <ul className="about-bullets">
                  {pkg.items.map((item) => <li key={item}>{item}</li>)}
                </ul>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="about-timing">
        <div className="container about-timing-grid">
          <div>
            <div className="section-tag">// 04 — Timing & Delivery</div>
            <h2>What the 14 days mean—and what they do not</h2>
          </div>
          <div className="about-timing-copy">
            <p>
              <strong>14 days is the tester participation period specified for Launch Validation
              Starter.</strong> Launch Intelligence and Launch Assurance include the Starter package,
              so that participation period applies to those standard tiers as well. It describes how
              long testing participation runs; it is not a promise that intake, setup, testing,
              analysis, reporting, revisions, or every other project task will all be completed
              within 14 calendar days.
            </p>
            <p>
              The current catalog does not publish one total delivery deadline for the three standard
              packages. Nor does it support a general 3–7-day delivery estimate. Project timing can
              depend on the selected scope, access to the app and testing tracks, client responses,
              findings, and any requested follow-up. The team should confirm a project-specific
              delivery expectation for the engagement rather than infer it from the participation
              window.
            </p>
            <p>
              For Custom QA Solutions, the catalog specifies that a fixed quote is provided within
              24 hours after the scope is reviewed. That is a quote turnaround—not a project
              completion or delivery guarantee. The delivery schedule for custom work is agreed
              after its scope is defined.
            </p>
            <p>
              Once a project is initialized, use the client portal and project discussion for
              project-specific updates. If the portal does not show an agreed delivery date, ask the
              team to confirm it directly rather than relying on a generic estimate.
            </p>
          </div>
        </div>
      </section>

      <section className="about-process">
        <div className="container">
          <div className="section-head">
            <div className="section-tag">// 05 — Engagement Flow</div>
            <h2>From intake to actionable next steps</h2>
          </div>
          <div className="about-process-grid">
            <article><span>01</span><h3>Choose and submit</h3><p>Select a catalog service and share your app, platform, release context, and the work you need. Intake creates the project record and gives the team the information needed to review the request.</p></article>
            <article><span>02</span><h3>Coordinate the work</h3><p>The team follows the selected package or agrees a custom scope. For Google Play closed testing, that can include organizing the specified tester participation and verifying participation as described in the package.</p></article>
            <article><span>03</span><h3>Review the output</h3><p>Use the portal and project discussion to follow updates and review the report or other deliverables included in the agreed service. Apply findings with your own development team; retesting is included in Launch Assurance as listed.</p></article>
          </div>
        </div>
      </section>

      <section className="about-contact">
        <div className="container">
          <div className="section-tag">// Questions</div>
          <h2>Need help choosing a service or clarifying timing?</h2>
          <p>Contact the team at <a href="mailto:support@trlabs.tech">support@trlabs.tech</a> or use the client portal for a project-specific update.</p>
        </div>
      </section>
    </>
  );
}
