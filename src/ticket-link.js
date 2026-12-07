export const TICKET_LINK_STORAGE_KEY = "tr_ticket_link_v1";
export const TICKET_LINK_COOKIE_NAME = "tr_ticket_link_v1";
export const TICKET_LINK_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

export function isValidTicketChannelId(value) {
  return /^\d{17,20}$/.test(String(value || ""));
}

function parseRecord(raw, now) {
  try {
    const record = typeof raw === "string" ? JSON.parse(raw) : raw;
    const capturedAt = Number(record?.capturedAt);
    if (!isValidTicketChannelId(record?.id) || !Number.isFinite(capturedAt) || capturedAt > now || now - capturedAt > TICKET_LINK_MAX_AGE_MS) return null;
    return { id: String(record.id), capturedAt };
  } catch {
    return null;
  }
}

function readCookie(documentRef) {
  const entry = String(documentRef?.cookie || "").split(";").map((part) => part.trim()).find((part) => part.startsWith(`${TICKET_LINK_COOKIE_NAME}=`));
  if (!entry) return null;
  try { return decodeURIComponent(entry.slice(TICKET_LINK_COOKIE_NAME.length + 1)); } catch { return null; }
}

function writeCookie(documentRef, record, now) {
  if (!documentRef) return;
  const remainingSeconds = Math.max(0, Math.floor((record.capturedAt + TICKET_LINK_MAX_AGE_MS - now) / 1000));
  if (!remainingSeconds) return;
  const secure = globalThis.location?.protocol === "https:" ? "; Secure" : "";
  documentRef.cookie = `${TICKET_LINK_COOKIE_NAME}=${encodeURIComponent(JSON.stringify(record))}; Path=/; Max-Age=${remainingSeconds}; SameSite=Lax${secure}`;
}

function clearCookie(documentRef) {
  if (documentRef) documentRef.cookie = `${TICKET_LINK_COOKIE_NAME}=; Path=/; Max-Age=0; SameSite=Lax`;
}

export function captureTicketLink(search, options = {}) {
  const now = options.now ?? Date.now();
  const storage = options.storage ?? globalThis.localStorage;
  const documentRef = options.document ?? globalThis.document;
  const logger = options.logger ?? console;
  const params = new URLSearchParams(String(search || ""));
  const rawId = params.get("ticket");
  const record = isValidTicketChannelId(rawId) ? { id: rawId, capturedAt: now } : null;
  if (record) {
    try { storage?.setItem(TICKET_LINK_STORAGE_KEY, JSON.stringify(record)); } catch {}
    try { writeCookie(documentRef, record, now); } catch {}
  }
  logger.info?.("[ticket/link]", { event: "param_captured", ticketParamCaptured: record ? "yes" : "no" });
  return record;
}

export function getStoredTicketLink(options = {}) {
  const now = options.now ?? Date.now();
  const storage = options.storage ?? globalThis.localStorage;
  const documentRef = options.document ?? globalThis.document;
  let record = null;
  try { record = parseRecord(storage?.getItem(TICKET_LINK_STORAGE_KEY), now); } catch {}
  if (!record) record = parseRecord(readCookie(documentRef), now);
  if (record) {
    try { storage?.setItem(TICKET_LINK_STORAGE_KEY, JSON.stringify(record)); } catch {}
    try { writeCookie(documentRef, record, now); } catch {}
    return record;
  }
  try { storage?.removeItem(TICKET_LINK_STORAGE_KEY); } catch {}
  try { clearCookie(documentRef); } catch {}
  return null;
}

export function getTicketChannelId(search = "", options = {}) {
  const params = new URLSearchParams(String(search || ""));
  const fromQuery = params.get("ticket");
  if (isValidTicketChannelId(fromQuery)) return fromQuery;
  if (params.has("ticket")) return null;
  return getStoredTicketLink(options)?.id || null;
}

export function clearStoredTicketLink(options = {}) {
  const storage = options.storage ?? globalThis.localStorage;
  const documentRef = options.document ?? globalThis.document;
  try { storage?.removeItem(TICKET_LINK_STORAGE_KEY); } catch {}
  try { clearCookie(documentRef); } catch {}
}

export function buildServiceIntakePath(service, ticketChannelId) {
  const params = new URLSearchParams();
  if (service) params.set("service", service);
  if (isValidTicketChannelId(ticketChannelId)) params.set("ticket", ticketChannelId);
  return `/intake${params.size ? `?${params}` : ""}`;
}

export function buildLoginPath(nextPath) {
  const params = new URLSearchParams({ next: String(nextPath || "/portal") });
  return `/login?${params}`;
}

export function withTicketQuery(path, ticketChannelId) {
  const [pathname, query = ""] = String(path || "/portal").split("?", 2);
  const params = new URLSearchParams(query);
  if (isValidTicketChannelId(ticketChannelId)) params.set("ticket", ticketChannelId);
  return `${pathname}${params.size ? `?${params}` : ""}`;
}

export function withProjectTicket(payload, ticketChannelId) {
  return { ...payload, existingTicketChannelId: isValidTicketChannelId(ticketChannelId) ? ticketChannelId : null };
}
