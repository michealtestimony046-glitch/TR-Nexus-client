import React from "react";
import { Link } from "react-router-dom";

const GOOGLE_REQUIREMENTS = "https://support.google.com/googleplay/android-developer/answer/14151465?hl=en";

const FAQS = [
  {
    question: "Who has to meet the 12-testers-for-14-days rule?",
    answer: (
      <>
        Google applies this closed-testing requirement to personal Play Console developer accounts created after November 13, 2023. Those accounts need a closed test with at least 12 testers opted in continuously for at least 14 days before applying for production access. Check Google's current guidance for your account and app.
      </>
    ),
  },
  {
    question: "What does “12 testers for 14 continuous days” mean in practice?",
    answer: (
      <>
        When you apply, at least 12 testers must each have remained opted in for the preceding 14 days. The qualifying periods therefore need to overlap at the time of application. Joining a test group is not the same as completing a full qualifying period. Google's <a href={GOOGLE_REQUIREMENTS} target="_blank" rel="noopener noreferrer">official testing requirements</a> are the source of truth.
      </>
    ),
  },
  {
    question: "If testers join on different days, does the whole 14-day clock restart?",
    answer: (
      <>
        Not automatically. Each tester's continuous opt-in period begins when that person opts in. A staggered start can push back the date when 12 people have each completed 14 continuous days, because later recruits need time to qualify too. Earlier testers do not lose their own elapsed time simply because someone else joins later.
      </>
    ),
  },
  {
    question: "What if a tester drops out or opts out?",
    answer: (
      <>
        Someone who opts out no longer has an unbroken opt-in period. If fewer than 12 testers meet the full continuous period when you apply, you may need to bring in a replacement and wait until that person's own qualifying period is complete. Google does not describe every dropout as resetting every tester's clock; the practical risk is losing enough qualifying participants to delay eligibility. We coordinate follow-up and replacement support to help keep the group on track.
      </>
    ),
  },
  {
    question: "Is being opted in enough, or does tester engagement matter?",
    answer: (
      <>
        Opt-in continuity is a stated minimum, but Google also says it may ask for additional testing when tester engagement is insufficient. Follow the instructions shown in Play Console, invite genuine use and feedback, and summarize the feedback honestly in your production-access application. No testing provider can promise how Google will assess a particular app.
      </>
    ),
  },
  {
    question: "Does finishing the 14 days guarantee production access or approval?",
    answer: (
      <>
        No. Meeting the minimum lets an eligible developer apply for production access; Google then reviews the application and the app. T&amp;R Labs can support tester coordination and help you work through testing-related next steps, but Google alone decides whether to grant production access and approve publication.
      </>
    ),
  },
  {
    question: "What does T&R Labs mean by support through publication?",
    answer: (
      <>
        For engagements that include Google Play closed testing, we guarantee continued tester coordination and additional testing cycles when needed until your app is published. Those additional Google Play cycles are included in the purchased service. This guarantees T&amp;R Labs's continued work, not Google's decision, production access, approval, or timeline. Google independently decides whether and when an app is published.
      </>
    ),
  },
  {
    question: "Can I ask a question before creating an account?",
    answer: (
      <>
        Yes. Use our <Link to="/contact">open contact page</Link> to email the team or reach the existing Discord community. A client account is still used for formal project intake and portal access.
      </>
    ),
  },
];

export default function FAQ() {
  return (
    <section className="editorial-page page-pad-top">
      <div className="container">
        <header className="editorial-hero">
          <div className="section-tag">// Play Testing — FAQ</div>
          <h1>Understand the 14-day window.<br /><span>Plan around the people, not guesswork.</span></h1>
          <p>
            The challenge is rarely just finding 12 names. It is getting a qualifying group opted in, keeping people informed, and knowing when enough testers have completed the full continuous period.
          </p>
          <div className="editorial-actions">
            <a className="btn btn-primary" href={GOOGLE_REQUIREMENTS} target="_blank" rel="noopener noreferrer">Read Google’s current requirements</a>
            <Link className="btn btn-ghost" to="/blog">Read the testing guides</Link>
          </div>
        </header>

        <div className="faq-grid" aria-label="Frequently asked questions">
          {FAQS.map((item, index) => (
            <details className="faq-item" key={item.question} open={index === 0}>
              <summary>{item.question}</summary>
              <div className="faq-answer">{item.answer}</div>
            </details>
          ))}
        </div>

        <aside className="policy-note">
          <strong>Keep the rule in context</strong>
          <p>
            Google’s 12-tester requirement applies to personal developer accounts created after November 13, 2023. Policy details can change, so use the official Play Console Help page—not a third-party service or tutorial—as the final reference.
          </p>
          <a href={GOOGLE_REQUIREMENTS} target="_blank" rel="noopener noreferrer">Official Google Play testing requirements ↗</a>
        </aside>
      </div>
    </section>
  );
}
