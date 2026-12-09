import React, { useState, useEffect } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { SERVICES } from "../services.js";
import { buildServiceIntakePath, getTicketChannelId } from "../ticket-link.js";
import ChristmasPackageTag from "../components/ChristmasPackageTag.jsx";
import { ServiceCtas, StreakCheckerPreview } from "../components/ServiceCtas.jsx";

function ServiceDrawer({ service, onClose, onProceed }) {
  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = ""; };
  }, []);

  useEffect(() => {
    function onKey(e) { if (e.key === "Escape") onClose(); }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="drawer-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="drawer-panel">
        <div className="drawer-header">
          <div>
            <span className="drawer-badge">{service.badge}</span>
            <h3 className="drawer-title">{service.name}</h3>
            <p className="drawer-hook">{service.hook}</p>
          </div>
          <button className="drawer-close" onClick={onClose} aria-label="Close">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="drawer-body">
          {service.sections.map((sec, i) => (
            <div className="drawer-section" key={i}>
              {sec.heading && <h4 className="drawer-section-title">{sec.heading}</h4>}
              {sec.body && <p className="drawer-section-body">{sec.body}</p>}
              {sec.bullets && (
                <ul className="drawer-bullets">
                  {sec.bullets.map((b, j) => (
                    <li key={j}>{b}</li>
                  ))}
                </ul>
              )}
              {sec.footer && <p className="drawer-section-footer">{sec.footer}</p>}
            </div>
          ))}
        </div>

        <div className="drawer-footer">
          <div className="drawer-price-row">
            <span className="drawer-price-label">Starting from</span>
            <span className={`drawer-price-value${service.elite ? " elite" : ""}`}>{service.price}</span>
          </div>
          <button className="btn btn-primary drawer-proceed" onClick={onProceed}>
            Proceed
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="M5 12h14M13 5l7 7-7 7" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}

const STANDARD_PACKAGES = SERVICES.find((category) => category.id === "CAT.01").items;
const COMPARISON_ROWS = [
  { feature: "Tester group", values: ["12 real testers", "20 real testers", "30 real testers"] },
  { feature: "Participation window", values: ["14 days", "14 days", "14 days"] },
  { feature: "Platform support", values: ["Android or iOS; Google Play closed testing and TestFlight support", "Includes Starter support", "Includes Intelligence support"] },
  { feature: "Google Play support if more testing is needed", values: ["Continues through publication", "Continues through publication", "Continues through publication"] },
  { feature: "Participation verification", values: ["Included", "Included", "Included"] },
  { feature: "Feedback and QA", values: ["—", "Structured feedback, QA review, basic bug discovery", "Advanced QA and regression testing"] },
  { feature: "UX and compatibility", values: ["—", "UX friction analysis", "Device compatibility and user journey validation"] },
  { feature: "Reports", values: ["Basic completion report", "Bug discovery report and launch recommendations", "Detailed QA, release risk, and final readiness reports"] },
  { feature: "QA retesting of fixes", values: ["—", "—", "Included"] },
  { feature: "Priority support", values: ["—", "Included", "Included"] },
  { feature: "Launch consultation call", values: ["—", "—", "Included"] },
];

function PackageComparison({ onChoose }) {
  const customPackage = SERVICES.flatMap((category) => category.items).find((service) => service.id === "custom-qa");

  return (
    <section className="package-comparison" aria-labelledby="package-comparison-title">
      <div className="comparison-heading">
        <div className="section-tag">// Choose your testing depth</div>
        <h2 id="package-comparison-title">One clear ladder. The right depth for your launch.</h2>
        <p>Compare the fixed-price packages side by side. The listed prices and package scope match the service cards above.</p>
      </div>
      <div className="comparison-scroll" tabIndex={0} role="region" aria-label="Scrollable package comparison table">
        <table className="comparison-table">
          <caption>Comparison of T&amp;R Labs fixed-price launch testing packages</caption>
          <thead>
            <tr>
              <th scope="col" className="comparison-feature-heading">Included</th>
              {STANDARD_PACKAGES.map((service, index) => (
                <th scope="col" className={index === 2 ? "comparison-premium" : ""} key={service.id}>
                  <span className={`comparison-badge${service.id === "qa-insights" ? " recommended-badge" : ""}`}>{service.badge}</span>
                  <strong>{service.name}</strong>
                  <span className="comparison-price">{service.price}</span>
                  <span className="comparison-price-note">listed package price</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {COMPARISON_ROWS.map((row) => (
              <tr key={row.feature}>
                <th scope="row">{row.feature}</th>
                {row.values.map((value, index) => (
                  <td className={index === 2 ? "comparison-premium" : ""} key={`${row.feature}-${index}`}>{value}</td>
                ))}
              </tr>
            ))}
            <tr className="comparison-action-row">
              <th scope="row">Next step</th>
              {STANDARD_PACKAGES.map((service, index) => (
                <td className={index === 2 ? "comparison-premium" : ""} key={service.id}>
                  <button type="button" className="comparison-choose" onClick={() => onChoose(service.id)}>
                    Choose {service.id === "qa-insights" ? "Intelligence" : service.badge}
                  </button>
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <div className="custom-package-callout">
        <div>
          <span className="comparison-badge">Custom scope</span>
          <h3>{customPackage.name}</h3>
          <p>{customPackage.hook} A fixed quote is provided within 24 hours after scope review; that is a quote turnaround, not a delivery deadline.</p>
        </div>
        <button type="button" className="comparison-choose custom-choose" onClick={() => onChoose(customPackage.id)}>Discuss a custom scope</button>
      </div>
    </section>
  );
}

export default function Services() {
  const navigate = useNavigate();
  const location = useLocation();
  const [active, setActive] = useState(null);

  const activeService = SERVICES.flatMap((c) => c.items).find((s) => s.id === active) || null;

  function handleProceed() {
    if (activeService) {
      const ticketChannelId = getTicketChannelId(location.search);
      navigate(buildServiceIntakePath(activeService.name, ticketChannelId));
    }
  }

  return (
    <section className="services page-pad-top">
      <div className="container">
        <div className="section-head">
          <div className="section-tag">// 03 — Catalog</div>
          <h2>Service Catalog</h2>
          <p>
            Modular technical operations — select a service to initialize the
            workflow. Every submission routes directly to our Discord Command
            Center.
          </p>
        </div>

        {SERVICES.map((cat) => (
          <div className="svc-cat" key={cat.id}>
            <div className="svc-cat-head">
              <h3>{cat.title}</h3>
              <span className="id">{cat.id}</span>
            </div>
            {cat.id === "CAT.01" && (
              <p className="svc-cat-note">12 testers = Google's minimum. 15 to 20 gives you a safety buffer</p>
            )}
            <div className="svc-grid">
              {cat.items.map((s) => (
                <div className={`svc${s.elite ? " elite" : ""}`} key={s.id}>
                  <div className="svc-top">
                    <h4>{s.name}</h4>
                    {s.badge && <span className={`badge${s.id === "qa-insights" ? " recommended-badge" : ""}`}>{s.badge}</span>}
                  </div>
                  <p className="desc">{s.hook}</p>
                  <div className="price-row">
                    <span className="price">{s.price}</span>
                  </div>
                  <ChristmasPackageTag />
                  <button
                    className="svc-cta"
                    onClick={() => setActive(s.id)}
                  >
                    <span>Initialize</span>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <path d="M5 12h14M13 5l7 7-7 7" />
                    </svg>
                  </button>
                </div>
              ))}
            </div>
          </div>
        ))}
        <StreakCheckerPreview compact />
        <ServiceCtas compact />
        <PackageComparison onChoose={setActive} />
        <p className="comparison-disclaimer">
          For Google Play engagements, testing support continues through publication, including further test cycles if needed. Each 14-day period is a participation window, not a promise of Google's decision or timeline. Google independently decides production access and app approval. <Link to="/faq">Read the FAQ</Link> or <Link to="/contact">contact us before starting</Link>.
        </p>
        <p className="streak-checker-link-wrap">
          <a className="streak-checker-link" href="/streak-checker">Check your testing streak</a>
        </p>
      </div>

      {activeService && (
        <ServiceDrawer
          service={activeService}
          onClose={() => setActive(null)}
          onProceed={handleProceed}
        />
      )}
    </section>
  );
}
