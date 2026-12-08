import React from "react";
import { Link } from "react-router-dom";

const GOOGLE_REQUIREMENTS = "https://support.google.com/googleplay/android-developer/answer/14151465?hl=en";
const VIDEO_URL = "https://youtu.be/luJyBm835-w";

export default function Blog() {
  return (
    <section className="editorial-page page-pad-top">
      <div className="container">
        <header className="editorial-hero">
          <div className="section-tag">// T&amp;R Labs — Field Notes</div>
          <h1>Practical launch notes<br /><span>for teams getting ready to ship.</span></h1>
          <p>
            Clear guidance on Play testing, tester coordination, and release readiness—without confusing a testing threshold with a promise of approval.
          </p>
          <div className="editorial-actions">
            <Link className="btn btn-primary" to="/services">Compare testing packages</Link>
            <Link className="btn btn-ghost" to="/faq">Browse the FAQ</Link>
          </div>
        </header>

        <div className="resource-layout">
          <div className="resource-articles">
            <article className="resource-article" id="12-testers-14-days">
              <div className="resource-meta">PLAY CONSOLE · THE REQUIREMENT</div>
              <h2>What the 12 testers and 14 days actually mean</h2>
              <p>
                For personal Play Console accounts created after November 13, 2023, Google requires a closed test with at least 12 testers who have each been opted in continuously for at least 14 days before the developer can apply for production access. At application time, the qualifying 14-day periods must be true for at least 12 people.
              </p>
              <p>
                That is why a tester list alone is not enough. You need to know who opted in, whether they have remained opted in, and when 12 people have each completed the required period. Google may also request more testing if participation or engagement is not sufficient.
              </p>
              <a className="inline-source" href={GOOGLE_REQUIREMENTS} target="_blank" rel="noopener noreferrer">Check Google Play’s current requirements ↗</a>
            </article>

            <article className="resource-article" id="staggered-recruitment">
              <div className="resource-meta">COHORT PLANNING · TIMELINE</div>
              <h2>Why finding testers one at a time can stretch the schedule</h2>
              <p>
                Recruiting two people today, a few more tomorrow, and the rest later can feel like steady progress. It does build the group. But each new tester starts their own continuous opt-in period when they join, so the date when 12 people are all qualified can move later as the last participants come in.
              </p>
              <p>
                An early tester does not lose their elapsed days just because the group is still growing. The delay comes from waiting for enough people to have their own full 14-day period at the same time. Organizing a complete cohort promptly can make the start easier to track and reduce the amount of chasing and calendar math for the developer.
              </p>
              <p>
                T&amp;R Labs coordinates the tester group and follow-up as part of the selected package. Developers still need to provide a working test track and follow the current instructions in Play Console.
              </p>
            </article>

            <article className="resource-article" id="tester-dropouts">
              <div className="resource-meta">COHORT CARE · CONTINUITY</div>
              <h2>When a tester drops out, focus on the qualifying count</h2>
              <p>
                A dropout can put a test at risk, but it is not accurate to say that every dropout automatically erases the entire group’s progress. The useful question is whether at least 12 testers still meet Google’s continuous opt-in requirement when you are ready to apply.
              </p>
              <p>
                A replacement can help restore the group, but that person needs their own uninterrupted qualifying period. Prompt follow-up matters because a late replacement may push out the date when 12 people qualify together. That is one reason founders often prefer to have someone coordinate reminders, check participation, and help respond when a tester disappears.
              </p>
              <p>
                For Google Play testing engagements, T&amp;R Labs guarantees continued tester coordination and further testing cycles when needed until the app is published. Google independently decides production access, approval, and review timing; our guarantee is continued testing support, not control over Google's decision.
              </p>
              <a className="inline-source" href={GOOGLE_REQUIREMENTS} target="_blank" rel="noopener noreferrer">See Google’s testing and application guidance ↗</a>
            </article>
          </div>

          <aside className="resource-aside">
            <div className="video-card">
              <div className="resource-meta">EXTERNAL VIDEO · THIRD-PARTY WALKTHROUGH</div>
              <h2>Closed-testing setup walkthrough</h2>
              <div className="video-frame">
                <iframe
                  src="https://www.youtube-nocookie.com/embed/luJyBm835-w"
                  title="Third-party walkthrough for setting up Google Play closed testing"
                  loading="lazy"
                  referrerPolicy="strict-origin-when-cross-origin"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  allowFullScreen
                />
              </div>
              <p>
                This is the YouTube video supplied by T&amp;R Labs. It is an external AppTesterHub walkthrough, not a T&amp;R training video. Play Console screens and third-party workflows can change; verify current requirements and steps with Google before acting.
              </p>
              <a className="inline-source" href={VIDEO_URL} target="_blank" rel="noopener noreferrer">Open the video on YouTube ↗</a>
              <a className="inline-source" href={GOOGLE_REQUIREMENTS} target="_blank" rel="noopener noreferrer">Official Google Play Help ↗</a>
            </div>

            <div className="support-commitment">
              <div className="section-tag">// T&amp;R Support</div>
              <h2>Guidance through the publication process.</h2>
              <p>
                We help coordinate testers and testing-related next steps. Google remains the decision-maker for production access and app approval, so no testing provider can promise that outcome.
              </p>
              <Link to="/contact">Ask us a question →</Link>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}
