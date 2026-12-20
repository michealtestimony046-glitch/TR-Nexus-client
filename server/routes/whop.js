import { Router } from "express";
import {
  claimWhopEvent,
  completeWhopEvent,
  releaseWhopEvent,
  getProjectById,
  getProjectByWhopCheckoutId,
  getProjectsByEmail,
  recordWhopPayment,
  saveUnmatchedWhopPayment,
} from "../store.js";
import { advertisedPrice, createWhopClient, getWhopPlanId, moneyValue, verifyWhopWebhook, WHOP_COMPANY_ID } from "../whop.js";
import { notifyTicket } from "../discordTicket.js";
import { normalizeReferralCode } from "../referral.js";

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
    body: JSON.stringify({ username: "T&R Labs — Whop", embeds: [{ title, description: String(description).slice(0, 3900), color, timestamp: new Date().toISOString() }] }),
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
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  const candidates = (await findProjectsByEmail(email)).filter((candidate) => {
    const submittedAt = Date.parse(candidate?.submitted_at || candidate?.submittedAt || "");
    return Number.isFinite(submittedAt) && submittedAt >= cutoff && planForService(candidate.service) === planId;
  });
  if (candidates.length === 1) return { project: await findProject(candidates[0].id), matchedBy: "customer email + service within 24 hours" };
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
      await (deps.saveUnmatchedWhopPayment || saveUnmatchedWhopPayment)(paymentId, eventId, payment);
      await alert("Needs manual review", `Whop payment ${paymentId} could not be matched and is queued in Admin → Unmatched payments. Event ID: ${eventId}`, 0xff4444);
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
    const statedListPrice = Number(payment.list_price);
    const listPrice = Number.isFinite(statedListPrice) && statedListPrice >= 0 ? statedListPrice : advertisedPrice(project);
    const paidAmount = money.amount == null ? null : Number(money.amount);
    const validAmount = Number.isFinite(paidAmount) && paidAmount >= 0 && listPrice !== null && money.currency === "USD";
    if (!validAmount) {
      await alert("Needs manual review", `Whop payment matched to project ${project.id}, but the amount needs review.\nList price: ${listPrice == null ? "—" : `$${listPrice} USD`}\nPaid amount: ${money.amount ?? "unknown"} ${money.currency || "unknown"}\n${paymentDetails(payment, eventId)}`, 0xff4444);
      await complete(eventId, paymentId, event.type);
      return { kind: "manual-review-amount" };
    }

    const promoCode = promoCodeValue(payment.promo_code ?? payment.promo_code_id);
    const referralCode = normalizeReferralCode(project.referral_code) || "none";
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

    await alert("✅ Whop payment confirmed", `Project ID: ${project.id}\nClient: ${clientName(project)}\nService: ${project.service || "—"}\nReferral: ${referralCode}\nList price: $${listPrice.toFixed(2)} USD\nAmount paid: $${paidAmount.toFixed(2)} USD\nDiscount: $${Math.max(0, listPrice - paidAmount).toFixed(2)} USD\nPromo code: ${promoCode || "none"}\nPayment ID: ${paymentId}\nMatched by: ${matchedBy || "—"}`, 0x4ade80);
    if (saved.project?.discord_ticket_channel_id) {
      notifyTicket({ channelId: saved.project.discord_ticket_channel_id, type: "payment_received", details: { project_id: project.id, client: clientName(project), service: project.service || "—", list_price: `$${listPrice.toFixed(2)} USD`, amount_paid: `$${paidAmount.toFixed(2)} USD`, promo_code: promoCode || "none", payment_id: paymentId } }).catch(() => {});
    }
    await complete(eventId, paymentId, event.type);
    return saved;
  } catch (error) { await release(eventId).catch(() => {}); throw error; }
}

function checkoutRef(payment = {}) {
  return payment.whop_checkout_configuration_id || payment.whop_checkout_session_id || "";
}

function pageData(page) {
  return Array.isArray(page?.data) ? page.data : Array.isArray(page) ? page : [];
}

function safeVerifyLog(projectId, checkoutId, values = {}) {
  console.info("[whop/verify]", { projectId, checkoutId, ...values });
}

export async function verifyProjectWhopPayment(project, deps = {}) {
  const checkoutId = checkoutRef(project?.payment);
  if (!project || project.payment?.status === "paid" || !checkoutId) return { ok: true, verified: false, project };

  const findPlan = deps.getWhopPlanId || getWhopPlanId;
  const findProject = deps.getProjectById || getProjectById;
  const makeClient = deps.createWhopClient || createWhopClient;
  const processEvent = deps.processWhopEvent || processWhopEvent;
  const expectedPlan = findPlan(project.service);
  if (!expectedPlan) {
    safeVerifyLog(project.id, checkoutId, { result: "skipped", reason: "plan_not_configured" });
    return { ok: false, verified: false, project };
  }

  try {
    const client = makeClient();
    const configuration = await client.checkoutConfigurations.retrieve({ id: checkoutId });
    const configurationPlan = configuration?.plan?.id || null;
    const metadataProjectId = configuration?.metadata?.project_id || configuration?.metadata?.projectId || null;
    if (configuration?.id !== checkoutId || (configurationPlan && configurationPlan !== expectedPlan) || (metadataProjectId && metadataProjectId !== project.id) || (WHOP_COMPANY_ID && configuration?.account_id && configuration.account_id !== WHOP_COMPANY_ID)) {
      safeVerifyLog(project.id, checkoutId, { result: "rejected", configurationId: configuration?.id || null, planId: configurationPlan, metadataProjectId, accountId: configuration?.account_id || null });
      return { ok: false, verified: false, project };
    }

    const createdAt = project.payment?.checkout_created_at || configuration.created_at;
    const createdAfter = Number.isFinite(Date.parse(createdAt))
      ? new Date(Date.parse(createdAt) - 60_000).toISOString()
      : undefined;
    let payments = [];
    try {
      const page = await client.payments.list({ plan_id: expectedPlan, ...(createdAfter ? { created_after: createdAfter } : {}), first: 100 });
      payments = pageData(page);
    } catch (error) {
      safeVerifyLog(project.id, checkoutId, { result: "payment_lookup_failed", reason: safeWebhookReason(error) });
    }
    let payment = payments.find((candidate) => candidate?.checkout_configuration_id === checkoutId) || null;
    let memberships = [];
    try {
      const page = await client.memberships.list({ plan_id: expectedPlan, ...(createdAfter ? { created_after: createdAfter } : {}), first: 100 });
      memberships = pageData(page);
    } catch (error) {
      safeVerifyLog(project.id, checkoutId, { result: "membership_lookup_failed", reason: safeWebhookReason(error) });
    }
    const membership = memberships.find((candidate) => candidate?.checkout_configuration_id === checkoutId) || null;
    const completedFreeOrder = !payment && membership?.status === "completed" && membership?.plan_id === expectedPlan;
    if (!payment || payment.status !== "paid") {
      if (!completedFreeOrder) {
        safeVerifyLog(project.id, checkoutId, {
          result: "pending",
          configurationId: configuration?.id || null,
          configurationPlan,
          paymentId: payment?.id || null,
          paymentStatus: payment?.status || null,
          membershipId: membership?.id || null,
          membershipStatus: membership?.status || null,
        });
        return { ok: true, verified: false, project };
      }
    }

    const promoId = payment?.promo_code_id || membership?.promo_code_id || null;
    let promoCode = null;
    if (promoId) {
      try {
        const promo = await client.promoCodes.retrieve({ id: promoId });
        promoCode = promo?.code || null;
      } catch (error) {
        safeVerifyLog(project.id, checkoutId, { result: "promo_lookup_failed", promoCodeId: promoId, reason: safeWebhookReason(error) });
      }
    }
    const listPrice = advertisedPrice(project) ?? Number(configuration?.plan?.initial_price);
    const safeListPrice = Number.isFinite(listPrice) && listPrice >= 0 ? listPrice : null;
    const paymentId = payment?.id || `free_${checkoutId}`;
    const total = completedFreeOrder ? { amount: 0, currency: "USD" } : payment.total;
    const subtotal = completedFreeOrder
      ? { amount: safeListPrice, currency: "USD" }
      : payment.subtotal;
    const normalizedPayment = {
      ...(payment || {}),
      id: paymentId,
      plan_id: payment?.plan_id || expectedPlan,
      checkout_configuration_id: checkoutId,
      account_id: payment?.account_id || configuration?.account_id || null,
      status: "paid",
      total: total ?? (completedFreeOrder ? { amount: 0, currency: "USD" } : null),
      subtotal: subtotal ?? (completedFreeOrder ? { amount: safeListPrice, currency: "USD" } : null),
      currency: payment?.currency || "USD",
      promo_code: promoCode ? { code: promoCode } : payment?.promo_code || null,
      membership: membership ? { status: membership.status } : payment?.membership || null,
      membership_status: membership?.status || payment?.membership_status || null,
      payment_method_type: payment?.payment_method_type || payment?.payment_instrument?.payment_method_type || null,
      card_brand: payment?.card_brand || payment?.payment_instrument?.card?.brand || null,
      card_last4: payment?.card_last4 || payment?.payment_instrument?.card?.last4 || null,
      card_exp_month: payment?.card_exp_month || payment?.payment_instrument?.card?.exp_month || null,
      card_exp_year: payment?.card_exp_year || payment?.payment_instrument?.card?.exp_year || null,
      paid_at: payment?.paid_at || membership?.updated_at || membership?.created_at || configuration.updated_at,
      list_price: safeListPrice,
      metadata: { ...(configuration?.metadata || {}), ...(payment?.metadata || {}), project_id: project.id },
    };
    safeVerifyLog(project.id, checkoutId, {
      result: "complete",
      configurationId: configuration?.id || null,
      planId: normalizedPayment.plan_id,
      paymentId,
      paymentStatus: "paid",
      amount: moneyValue(normalizedPayment.total, normalizedPayment.currency).amount,
      currency: moneyValue(normalizedPayment.total, normalizedPayment.currency).currency,
      membershipId: membership?.id || null,
      membershipStatus: membership?.status || null,
      promoCodeId: promoId,
      promoCodeFound: Boolean(promoCode),
      isFreeOrder: completedFreeOrder,
    });

    const saved = await processEvent({
      id: `verify_${checkoutId}_${paymentId}`,
      api_version: "v1",
      type: "payment.succeeded",
      timestamp: normalizedPayment.paid_at,
      data: normalizedPayment,
    });
    const refreshed = saved?.project || await findProject(project.id) || project;
    return { ok: true, verified: refreshed.payment?.status === "paid", project: refreshed, result: saved?.kind || null };
  } catch (error) {
    safeVerifyLog(project.id, checkoutId, { result: "verification_failed", reason: safeWebhookReason(error) });
    return { ok: false, verified: false, project };
  }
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
