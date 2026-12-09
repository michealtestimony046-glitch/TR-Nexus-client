export const SERVICES = [
  {
    id: "CAT.01",
    title: "Testing Packages",
    items: [
      {
        id: "launch-validation",
        name: "Launch Validation Starter",
        hook: "Validate your app with real users before release.",
        price: "$49",
        badge: "Starter",
        sections: [
          {
            heading: "What's included",
            bullets: [
              "12 Real Testers",
              "Android or iOS Testing",
              "14-Day Testing Participation",
              "Google Play Closed Testing Support",
              "TestFlight Participation Support",
              "Participation Verification",
              "Basic Completion Report",
            ],
          },
          {
            heading: "Best For",
            bullets: [
              "Indie Developers",
              "Early MVP Validation",
              "Google Play Requirements",
            ],
          },
        ],
      },
      {
        id: "qa-insights",
        name: "Launch Intelligence",
        hook: "Discover bugs, usability issues, and user friction before launch.",
        price: "$99",
        badge: "Recommended: safety buffer",
        sections: [
          {
            heading: "What's included",
            bullets: [
              "Everything in Launch Validation Starter",
              "20 Real Testers",
              "Structured User Feedback",
              "QA Review",
              "Basic Bug Discovery Report",
              "UX Friction Analysis",
              "Launch Recommendations",
              "Priority Support",
            ],
          },
          {
            heading: "Best For",
            bullets: [
              "MVP Validation",
              "Startup Founders",
              "User Feedback Collection",
            ],
          },
        ],
      },
      {
        id: "launch-assurance",
        name: "Launch Assurance",
        hook: "Complete launch-readiness testing and quality assurance.",
        price: "$179",
        badge: "Complete",
        elite: true,
        sections: [
          {
            heading: "What's included",
            bullets: [
              "Everything in Launch Intelligence",
              "30 Real Testers",
              "Advanced QA Testing",
              "Regression Testing",
              "Device Compatibility Testing",
              "Detailed QA Report",
              "Retesting After Fixes",
              "User Journey Validation",
              "Release Risk Assessment",
              "Launch Consultation Call",
              "Final Launch Readiness Report",
            ],
          },
          {
            heading: "Best For",
            bullets: [
              "Public App Launches",
              "Revenue-Producing Apps",
              "Teams Requiring Maximum Confidence",
            ],
          },
        ],
      },
    ],
  },
  {
    id: "CAT.02",
    title: "Custom & Enterprise",
    items: [
      {
        id: "custom-qa",
        name: "Custom QA Solutions",
        hook: "Need a tailored engagement? We build it around your product.",
        price: "Custom Quote",
        badge: "Enterprise",
        elite: true,
        sections: [
          {
            heading: "Available services",
            bullets: [
              "Dedicated QA Engineers",
              "Automation Testing",
              "Performance Testing",
              "Security Testing",
              "Accessibility Testing",
              "Continuous QA Support",
              "Enterprise QA Programs",
              "MVP Development",
              "Product Rescue Projects",
            ],
          },
          {
            heading: "How it works",
            body: "Tell us about your product and goals. We scope a custom engagement and deliver a fixed quote within 24 hours.",
          },
        ],
      },
    ],
  },
  {
    id: "CAT.03",
    title: "Optional Add-Ons",
    items: [
      {
        id: "streak-rescue",
        name: "Streak Rescue",
        hook: "Already mid-test and a tester dropped? Add replacement testers fast so your 14-day streak keeps running.",
        price: "$25",
        badge: "Add-on",
        sections: [
          {
            heading: "Best For",
            bullets: ["Active testing projects that need replacement testers"],
          },
        ],
      },
    ],
  },
];

// Existing records are never rewritten, but only these labels may be used for
// new project creation.
export const NEW_PROJECT_SERVICES = [
  "Launch Validation Starter",
  "Launch Intelligence",
  "Launch Assurance",
  "Custom QA Solutions",
  "Streak Rescue",
];
