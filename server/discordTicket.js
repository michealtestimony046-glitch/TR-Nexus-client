const baseUrl = () => (process.env.TICKET_SERVICE_URL || "").trim().replace(/\/$/, "");

async function call(path, body) {
  const base = baseUrl();
  if (!base || !process.env.INTERNAL_API_SECRET) return { ok: false, skipped: true };
  try {
    const response = await fetch(`${base}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-internal-secret": process.env.INTERNAL_API_SECRET },
      body: JSON.stringify(body),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `Ticket service returned ${response.status}`);
    return { ok: true, ...data };
  } catch (error) {
    console.error(`[discord-ticket] ${path} failed:`, error?.message || error);
    return { ok: false, error: error?.message || "Discord ticket request failed" };
  }
}

export function createTicket(body) { return call("/api/ticket/create", body); }
export function notifyTicket(body) { return call("/api/ticket/notify", body); }
