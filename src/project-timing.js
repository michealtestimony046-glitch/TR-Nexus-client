const STANDARD_TESTING_SERVICES = new Set([
  "Launch Validation Starter",
  "Launch Intelligence",
  "Launch Assurance",
]);

export function getProjectTiming(service) {
  if (STANDARD_TESTING_SERVICES.has(service)) {
    return { value: "14 days", label: "Testing Participation" };
  }

  if (service === "Custom QA Solutions") {
    return { value: "Scoped", label: "Delivery Schedule" };
  }

  return { value: "Confirm", label: "Project Schedule" };
}
