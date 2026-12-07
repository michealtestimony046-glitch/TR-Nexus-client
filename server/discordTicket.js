const baseUrl = () => (process.env.TICKET_SERVICE_URL || "").trim().replace(/\/$/, "");

async function call(path, body) {
  const base = baseUrl();
  const isCreate = path === "/api/ticket/create";
  const logPrefix = isCreate ? "[ticket/create]" : "[discord-ticket]";
  const projectId = body?.projectId || "unknown";
  if (!base) {
    if (isCreate) console.error("[ticket/create] missing_config", { name: "TICKET_SERVICE_URL", projectId });
    return { ok: false, status: "error", code: "TICKET_SERVICE_URL_MISSING", error: "TICKET_SERVICE_URL is not configured." };
  }
  if (!process.env.INTERNAL_API_SECRET) {
    if (isCreate) console.error("[ticket/create] missing_config", { name: "INTERNAL_API_SECRET", projectId });
    return { ok: false, status: "error", code: "INTERNAL_API_SECRET_MISSING", error: "INTERNAL_API_SECRET is not configured." };
  }
  if (isCreate) console.info("[ticket/create] request", { projectId, hasDiscordUserId: Boolean(body?.discordUserId) });
  try {
    const response = await fetch(`${base}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-internal-secret": process.env.INTERNAL_API_SECRET },
      body: JSON.stringify(body),
    });
    const data = await response.json().catch(() => ({}));
    if (isCreate) console.info("[ticket/create] response", { projectId, httpStatus: response.status, status: data.status || "error", error: data.error || null });
    if (!response.ok) {
      return {
        ok: false,
        status: data.status || "error",
        code: data.code || `TICKET_SERVICE_HTTP_${response.status}`,
        error: data.error || `Ticket service returned HTTP ${response.status}`,
        reason: data.reason || null,
      };
    }
    return { ok: true, ...data };
  } catch (error) {
    const message = error?.message || "Discord ticket request failed";
    console.error(`${logPrefix} request_failed`, { projectId, code: "TICKET_SERVICE_NETWORK_ERROR", error: message });
    return { ok: false, status: "error", code: "TICKET_SERVICE_NETWORK_ERROR", error: message };
  }
}

export function createTicket(body) { return call("/api/ticket/create", body); }
export function notifyTicket(body) { return call("/api/ticket/notify", body); }
