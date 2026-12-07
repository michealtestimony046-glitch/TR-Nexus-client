export function safeInternalReturnPath(value, baseUrl) {
  const candidate = String(value || "/portal");
  if (!candidate.startsWith("/") || candidate.startsWith("//")) return "/portal";
  try {
    const base = new URL(baseUrl);
    const target = new URL(candidate, base);
    if (target.origin !== base.origin) return "/portal";
    target.searchParams.delete("ref");
    return `${target.pathname}${target.search}${target.hash}`;
  } catch {
    return "/portal";
  }
}
