import { Router } from "express";
import {
  claimWhopEvent,
  completeWhopEvent,
  releaseWhopEvent,
  getProjectById,
  getProjectByWhopCheckoutId,
  getProjectsByEmail,
  recordWhopPayment,
} from "../store.js";
import { advertisedPrice, getWhopPlanId, moneyValue, verifyWhopWebhook, WHOP_COMPANY_ID } from "../whop.js";
import { notifyTicket } from "../discordTicket.js";

const router = Router();
const REFUND_OR_DISPUTE = /(refund|dispute|chargeback|resolution_center_case)/i;

function safeWebhookReason(error) {
  return (error?.message || String(error || "Unknown error"))
    .replace(/\b(?:whop|whsec|whsk|sk_live|sk_test)_[A-Za-z0-9_-]+\b/gi, "[REDACTED]")
    .replace(/\bBearer\s+[A-Za-z0-9._~+/-]+/gi, "Bearer [REDACTED]")
    .replace(/(WHOP_API_KEY|WHOP_WEBHOOK_SECRET)\s*[:=]\s*\S+/gi, "$1=[REDACTED]")
    .replace(/\s+/g, " ").slice(0, 500);
}

function promoCodeValue(value) {
  if (typeof value === "string") return value;
  if (value && typeof value === "object") return value.code || value.name || null;
  return null;
}

async function sendDiscordAlert(title, description, color = 0xffaa00) {
  const webhookUrl = process.env.VITE_DISCORD_WEBHOOK_URL || "";
  if (!webhookUrl) { console.warn("[whop/discord] VITE_DISCORD_WEBHOOK_URL is not configured"); return; }
  await fetch(webhookUrl, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "T/R Agency — Whop", embeds: [{ title, description: String(description).slice(0, 3900), color, timestamp: new Date().toISOString() }] }),
  }).then((response) => { if (!response.ok) console.error("[whop/discord] Discord returned", response.status); })
    .catch((error) => console.error("[whop/discord]", safeWebhookReason(error)));
}

function planIdFromPayment(payment) {
  const planId = payment?.plan_id || payment?.plan?.id || payment?.plan?.plan_id;
  return typeof planId === "string" ? planId : null;
}

function projectIdFromMetadata(payment) {
  const metadata = payment?.metadata || {};
  return [metadata.project_id, metadata.projectId, metadata.order_id].find((value) => typeof value === "string" && value.trim()) || "";
}

function checkoutIdFromPayment(payment) {
  return [payment?.checkout_configuration_id, payment?.checkout_session_id, payment?.checkout_id, payment?.checkout?.id, payment?.metadata?.checkout_configuration_id, payment?.metadata?.checkout_session_id]
    .find((value) => typeof value === "string" && value.trim()) || "";
}

function customerEmailFromPayment(payment) {
  return [payment?.customer_email, payment?.customer?.email, payment?.member?.email, payment?.user?.email, payment?.email]
    .find((value) => typeof value === "string" && value.includes("@")) || "";
}

function clientName(project) {
  if (project?.name) return project.name;
  const intake = Array.isArray(project?.messages) ? project.messages.find((message) => message?.type === "intake") : null;
  return intake?.data?.name || intake?.senderName || "—";
}

function paymentDetails(payment, eventId) {
  return `Event ID: ${eventId}\nPayment ID: ${payment?.id || "—"}\nCheckout/session ID: ${checkoutIdFromPayment(payment) || "—"}\nCustomer email: ${customerEmailFromPayment(payment) || "—"}\nPlan ID: ${planIdFromPayment(payment) || "—"}\nAmount: ${JSON.stringify(payment?.total ?? payment?.final_amount ?? payment?.amount ?? null)} ${payment?.currency || "—"}\nPromo code: ${promoCodeValue(payment?.promo_code) || "—"}\nRaw payment details: ${JSON.stringify(payment).slice(0, 2700)}`;
}

async function findFallbackProject(payment, planId, findProject, findCheckoutProject, findProjectsByEmail, planForService) {
  const checkoutId = checkoutIdFromPayment(payment);
  if (checkoutId) {
    const checkoutProject = await findCheckoutProject(checkoutId);
    if (checkoutProject) return { project: checkoutProject, matchedBy: "checkout/session ID" };
  }
  const email = customerEmailFromPayment(payment);
  if (!email || !planId) return { project: null, matchedBy: null };
  const cutoff = Date.now() - 2 * 60 * 60 * 1000;
  const candidates = (await findProjectsByEmail(email)).filter((candidate) => {
    const submittedAt = Date.parse(candidate?.submitted_at || candidate?.submittedAt || "");
    return Number.isFinite(submittedAt) && submittedAt >= cutoff && planForService(candidate.service) === planId;
  });
  if (candidates.length === 1) return { project: await findProject(candidates[0].id), matchedBy: "customer email + service within 2 hours" };
  return { project: null, matchedBy: null };
}

export async function processWhopEvent(event, deps = {}) {
  const claim = deps.claimWhopEvent || claimWhopEvent;
  const complete = deps.completeWhopEvent || completeWhopEvent;
  const release = deps.releaseWhopEvent || releaseWhopEvent;
  const findProject = deps.getProjectById || getProjectById;
  const findCheckoutProject = deps.getProjectByWhopCheckoutId || getProjectByWhopCheckoutId;
  const findProjectsByEmail = deps.getProjectsByEmail || getProjectsByEmail;
  const savePayment = deps.recordWhopPayment || recordWhopPayment;
  const planForService = deps.getWhopPlanId || getWhopPlanId;
  const alert = deps.sendDiscordAlert || sendDiscordAlert;

  if (event?.api_version && event.api_version !== "v1") {
    if (event?.id) await alert("Whop webhook API version mismatch", `Event: ${event.type || "unknown"}; API version: ${event.api_version || "missing"}`);
    return { kind: "ignored-version" };
  }
  const eventId = typeof event?.id === "string" ? event.id : null;
  if (!eventId) { await alert("Whop webhook missing event ID", "A signature-verified webhook had no event ID and was not processed.", 0xff4444); return { kind: "ignored-missing-event-id" }; }
  const payment = event?.data && typeof event.data === "object" ? event.data : {};
  const paymentId = typeof payment.id === "string" ? payment.id : null;
  if (!await claim(eventId, paymentId, event.type)) return { kind: "duplicate" };

  try {
    if (REFUND_OR_DISPUTE.test(event.type || "")) {
      await alert("⚠️ Whop refund or dispute event", `Event: ${event.type}\nEvent ID: ${eventId}\nPayment ID: ${paymentId || "—"}. No automatic payment or project status change was made.`);
      await complete(eventId, paymentId, event.type || "unknown");
      return { kind: "ignored-risk-event" };
    }
    if (event.type !== "payment.succeeded") { await complete(eventId, paymentId, event.type || "unknown"); return { kind: "ignored" }; }
    if (!paymentId) { await alert("⚠️ Whop payment missing payment ID", paymentDetails(payment, eventId), 0xff4444); await complete(eventId, null, event.type); return { kind: "rejected-payment-id" }; }
    if (WHOP_COMPANY_ID && (payment.company_id || payment.account_id) && (payment.company_id || payment.account_id) !== WHOP_COMPANY_ID) {
      await alert("⚠️ Whop payment company mismatch", paymentDetails(payment, eventId), 0xff4444); await complete(eventId, paymentId, event.type); return { kind: "rejected-company" };
    }

    const planId = planIdFromPayment(payment);
    const metadataProjectId = projectIdFromMetadata(payment);
    let project = metadataProjectId ? await findProject(metadataProjectId) : null;
    let matchedBy = metadataProjectId ? "project ID metadata" : null;
    if (!project) {
      const fallback = await findFallbackProject(payment, planId, findProject, findCheckoutProject, findProjectsByEmail, planForService);
      project = fallback.project; matchedBy = fallback.matchedBy;
    }
    if (!project) {
      await alert("Needs manual review", `Whop payment could not be matched to a project.\n${paymentDetails(payment, eventId)}`, 0xff4444);
      await complete(eventId, paymentId, event.type);
      return { kind: "manual-review-unmatched" };
    }

    const expectedPlan = planForService(project.service);
    if (!expectedPlan || (planId && planId !== expectedPlan)) {
      await alert("Needs manual review", `Whop payment matched to ${project.id}, but the plan did not match.\nProject service: ${project.service || "—"}\nExpected plan: ${expectedPlan || "—"}\nReceived plan: ${planId || "—"}\n${paymentDetails(payment, eventId)}`, 0xff4444);
      await complete(eventId, paymentId, event.type);
      return { kind: "manual-review-plan" };
    }
    if (project.payment?.status === "paid") { await complete(eventId, paymentId, event.type); return { kind: "duplicate", project }; }

    const money = moneyValue(payment.total ?? payment.final_amount ?? payment.amount, payment.currency);
    const subtotal = moneyValue(payment.subtotal, payment.currency);
    const listPrice = advertisedPrice(project);
    const paidAmount = money.amount == null ? null : Number(money.amount);
    const validAmount = Number.isFinite(paidAmount) && paidAmount >= 0 && listPrice !== null && paidAmount <= listPrice && money.currency === "USD";
    if (!validAmount) {
      await alert("Needs manual review", `Whop payment matched to project ${project.id}, but the amount needs review.\nList price: ${listPrice == null ? "—" : `$${listPrice} USD`}\nPaid amount: ${money.amount ?? "unknown"} ${money.currency || "unknown"}\n${paymentDetails(payment, eventId)}`, 0xff4444);
      await complete(eventId, paymentId, event.type);
      return { kind: "manual-review-amount" };
    }

    const promoCode = promoCodeValue(payment.promo_code);
    const paidAt = payment.paid_at || payment.created_at || event.timestamp || event.created_at || new Date().toISOString();
    const paymentToSave = {
      amount: paidAmount, total: paidAmount, amount_paid: paidAmount, list_price: listPrice,
      discount_amount: Math.max(0, listPrice - paidAmount),
      usd_total: payment.usd_total == null ? paidAmount : moneyValue(payment.usd_total, "USD").amount,
      subtotal: subtotal.amount, currency: money.currency, method: "whop", status: "paid",
      payment_method: payment.payment_method ?? null, payment_method_type: payment.payment_method_type ?? null,
      card_brand: payment.card_brand ?? null, card_last4: payment.card_last4 ?? null,
      card_exp_month: payment.card_exp_month ?? null, card_exp_year: payment.card_exp_year ?? null,
      membership_status: payment.membership?.status ?? null, promo_code: promoCode,
      whop_payment_id: paymentId, whop_event_id: eventId,
      whop_checkout_configuration_id: checkoutIdFromPayment(payment) || project.payment?.whop_checkout_configuration_id || null,
      confirmed_at: paidAt, paid_at: paidAt, requested_at: paidAt,
    };
    const saved = await savePayment(project.id, paymentToSave, eventId);
    if (saved.kind === "duplicate") { await complete(eventId, paymentId, event.type); return saved; }
    if (saved.kind === "already-paid") return saved;
    if (saved.kind !== "updated") throw new Error(`Payment record returned ${saved?.kind || "no result"}.`);

    await alert("✅ Whop payment confirmed", `Project ID: ${project.id}\nClient: ${clientName(project)}\nService: ${project.service || "—"}\nList price: $${listPrice.toFixed(2)} USD\nAmount paid: $${paidAmount.toFixed(2)} USD\nDiscount: $${Math.max(0, listPrice - paidAmount).toFixed(2)} USD\nPromo code: ${promoCode || "none"}\nPayment ID: ${paymentId}\nMatched by: ${matchedBy || "—"}`, 0x4ade80);
    if (saved.project?.discord_ticket_channel_id) {
      notifyTicket({ channelId: saved.project.discord_ticket_channel_id, type: "payment_received", details: { project_id: project.id, client: clientName(project), service: project.service || "—", list_price: `$${listPrice.toFixed(2)} USD`, amount_paid: `$${paidAmount.toFixed(2)} USD`, promo_code: promoCode || "none", payment_id: paymentId } }).catch(() => {});
    }
    await complete(eventId, paymentId, event.type);
    return saved;
  } catch (error) { await release(eventId).catch(() => {}); throw error; }
}

export function createWhopWebhookHandler({ verifyWebhook = verifyWhopWebhook, processEvent = processWhopEvent, secretConfigured = Boolean(process.env.WHOP_WEBHOOK_SECRET), failureAlert = sendDiscordAlert, logger = console } = {}) {
  return async (req, res) => {
    if (!secretConfigured) return res.status(503).json({ ok: false, error: "Whop webhook secret is not configured." });
    const rawBody = Buffer.isBuffer(req.body) ? req.body.toString("utf8") : "";
    if (!rawBody) return res.status(400).json({ ok: false, error: "Missing raw webhook body." });
    let event;
    try { event = await verifyWebhook(rawBody, req.headers); }
    catch (error) { console.warn("[whop/webhook] Invalid signature:", error.message); return res.status(401).json({ ok: false, error: "Invalid webhook signature." }); }
    try { const result = await processEvent(event); return res.status(200).json({ ok: true, result: result.kind }); }
    catch (error) {
      const metadata = event?.data?.metadata || {};
      const projectId = metadata.project_id || metadata.projectId || metadata.order_id || "unknown";
      const paymentId = typeof event?.data?.id === "string" ? event.data.id : "unknown";
      const reason = safeWebhookReason(error);
      logger.error("[whop/webhook] Processing failed", { projectId, paymentId, reason });
      try { await failureAlert("Whop webhook failed", `Project ID: ${projectId}\nPayment ID: ${paymentId}\nReason: ${reason}`, 0xff4444); }
      catch (alertError) { logger.error("[whop/webhook] Failure alert could not be sent", { projectId, paymentId, reason: safeWebhookReason(alertError) }); }
      return res.status(500).json({ ok: false, error: "Webhook processing failed." });
    }
  };
}

router.post("/whop", createWhopWebhookHandler());
export default router;
