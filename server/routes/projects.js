import { Router } from "express";
import crypto from "crypto";
import {
  validateSession,
  getProjectsByEmail,
  createProject,
  genProjectId,
  getAllProjects,
  getProjectById,
  saveWhopCheckoutReference,
  updateProjectStatus,
  savePaymentRequest,
  confirmPayment,
  rejectPayment,
  saveFeedback,
  saveMessage,
  getMessages,
  markMessageRead,
  saveProjectDiscordTicket,
  saveAccountReferralCodeOnce,
  getDatabase,
  addProjectEvent,
  ensureProjectTestingSchema,
  getProjectTestingSchemaStatus,
  listUnmatchedWhopPayments,
  attachUnmatchedWhopPayment,
  deleteTestProject,
  recordWhopPayment,
  updateProjectTestingFields,
} from "../store.js";
import { canonicalFileMessage, isChatAttachmentAvailable, validateMessagePayload } from "../chat-message-validation.js";
import {
  createWhopClient,
  createWhopCheckoutConfigurationInput,
  findCompletedWhopPayment,
  getWhopPlanId,
  isWhopConfigured,
  getWhopEnvironment,
  advertisedPrice,
  WHOP_API_KEY,
} from "../whop.js";
import { createTicket, notifyTicket } from "../discordTicket.js";
import { verifyProjectWhopPayment, processWhopEvent } from "./whop.js";
import { NEW_PROJECT_SERVICES } from "../../src/services.js";
import { buildTicketServicePayload, isValidDiscordChannelId } from "../ticket-link.js";
import { normalizeReferralCode, redactReferralFields, resolveReferralCode } from "../referral.js";

const router = Router();

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "Tragency001$";

function safeWhopErrorMessage(error) {
  let message = typeof error?.message === "string" ? error.message : "Unknown error";
  for (const secret of [process.env.WHOP_API_KEY, process.env.WHOP_WEBHOOK_SECRET]) {
    if (secret) message = message.split(secret).join("[REDACTED]");
  }
  return message
    .replace(/(authorization\s*[:=]\s*bearer\s+)\S+/gi, "$1[REDACTED]")
    .replace(/\b(?:whop|whsec|sk_live|sk_test)_[A-Za-z0-9_-]+\b/gi, "[REDACTED]");
}

function whopCheckoutFailure(req, res, status, reasonCode, message, details = {}) {
  const projectId = req.params.id || "unknown";
  console.error("[projects/whop-checkout]", {
    reasonCode,
    projectId,
    ...details,
  });
  return res.status(status).json({ ok: false, code: reasonCode, error: message });
}

function getToken(req) {
  const auth = req.headers.authorization || "";
  return auth.startsWith("Bearer ") ? auth.slice(7) : null;
}

function getUser(req) {
  return validateSession(getToken(req));
}

function isAdmin(req) {
  return (req.headers["x-admin-key"] || "") === ADMIN_PASSWORD;
}

function unauthorized(res) {
  return res.status(401).json({ ok: false, error: "Unauthorized." });
}

router.use((req, res, next) => {
  const originalJson = res.json.bind(res);
  res.json = (body) => originalJson(isAdmin(req) ? body : redactReferralFields(body));
  next();
});

// ── GET /api/projects ─────────────────────────────────────────────────────────
router.get("/", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return unauthorized(res);

    const projects = await getProjectsByEmail(user.email);
    return res.json({ ok: true, projects });
  } catch (err) {
    console.error("[projects/get]", err);
    return res.status(500).json({ ok: false, error: "Failed to load projects." });
  }
});

// ── GET /api/projects/:id — checkout-safe project status ---------------------
router.get("/:id", async (req, res, next) => {
  if (["all"].includes(req.params.id)) return next();
  try {
    const user = await getUser(req);
    const admin = isAdmin(req);
    if (!user && !admin) return unauthorized(res);
    let project = await getProjectById(req.params.id);
    if (!project) return res.status(404).json({ ok: false, error: "Project not found." });
    if (!admin && project.email?.toLowerCase() !== user.email.toLowerCase()) {
      return res.status(404).json({ ok: false, error: "Project not found." });
    }
    if (project.payment?.status !== "paid" && (project.payment?.whop_checkout_configuration_id || project.payment?.whop_checkout_session_id)) {
      const verification = await verifyProjectWhopPayment(project);
      if (verification?.project) project = verification.project;
    }
    return res.json({
      ok: true,
      project: {
        status: project.status,
        payment: project.payment ? {
          status: project.payment.status || null,
          method: project.payment.method || null,
          amount_paid: project.payment.amount_paid ?? null,
          list_price: project.payment.list_price ?? null,
          discount_amount: project.payment.discount_amount ?? null,
          promo_code: project.payment.promo_code ?? null,
          currency: project.payment.currency || "USD",
        } : null,
      },
      whopAvailable: project.status === "in-analysis" && project.payment?.status !== "paid" && isWhopConfigured(project.service),
      whopEnvironment: getWhopEnvironment(),
    });
  } catch (err) {
    console.error("[projects/get-by-id]", err);
    return res.status(500).json({ ok: false, error: "Failed to load project status." });
  }
});

// ── POST /api/projects/:id/whop-verify ----------------------------------------
// Whop can complete a 100% discounted checkout without delivering a webhook.
// Verify the stored checkout directly and feed a completed payment through the
// same idempotent recorder used by the webhook handler.
router.post("/:id/whop-verify", async (req, res) => {
  const projectId = req.params.id || "unknown";
  try {
    const user = await getUser(req);
    if (!user) return unauthorized(res);
    const project = await getProjectById(projectId);
    if (!project || project.email?.toLowerCase() !== user.email.toLowerCase()) {
      return res.status(404).json({ ok: false, error: "Project not found." });
    }
    if (project.payment?.status === "paid") return res.json({ ok: true, status: "paid", project });
    const planId = getWhopPlanId(project.service);
    if (!WHOP_API_KEY || !planId) {
      console.warn("[whop/verify] unavailable", { projectId, apiKeyConfigured: Boolean(WHOP_API_KEY), planConfigured: Boolean(planId) });
      return res.json({ ok: true, status: "pending", reason: "not_configured" });
    }
    const payment = await findCompletedWhopPayment({ project, planId });
    console.info("[whop/verify] result", {
      projectId, found: Boolean(payment), paymentId: payment?.id || null,
      checkoutConfigurationId: payment?.checkout_configuration_id || null,
      status: payment?.status || null, total: payment?.total?.amount ?? payment?.total ?? null,
      currency: payment?.currency || null, metadataProjectId: payment?.metadata?.project_id || null,
    });
    if (!payment || payment.status !== "paid") return res.json({ ok: true, status: "pending" });
    const result = await processWhopEvent({ id: `verify_${payment.id}`, api_version: "v1", type: "payment.succeeded", data: payment });
    const latest = await getProjectById(projectId);
    return res.json({ ok: true, status: latest?.payment?.status === "paid" ? "paid" : "pending", result: result.kind, project: latest });
  } catch (error) {
    console.error("[whop/verify] failed", { projectId, reason: safeWhopErrorMessage(error) });
    return res.json({ ok: true, status: "pending", reason: "verification_failed" });
  }
});

// ── POST /api/projects/:id/whop-checkout -------------------------------------
router.post("/:id/whop-checkout", async (req, res) => {
  const projectId = req.params.id || "unknown";
  console.info("[projects/whop-checkout] request_received", { projectId });
  try {
    const user = await getUser(req);
    if (!user) {
      return whopCheckoutFailure(req, res, 401, "WHOP_CHECKOUT_AUTH_REQUIRED", "Unauthorized.");
    }
    const project = await getProjectById(projectId);
    if (!project || project.email?.toLowerCase() !== user.email.toLowerCase()) {
      return whopCheckoutFailure(req, res, 404, "WHOP_CHECKOUT_PROJECT_NOT_FOUND", "Project not found.");
    }
    if (project.status !== "in-analysis") {
      return whopCheckoutFailure(req, res, 409, "WHOP_CHECKOUT_INVALID_PROJECT_STATUS", "Checkout is only available while the project is in analysis.", {
        projectStatus: project.status || "unknown",
      });
    }
    if (project.payment?.status === "paid") {
      return whopCheckoutFailure(req, res, 409, "WHOP_CHECKOUT_ALREADY_PAID", "This project is already paid.");
    }
    const planId = getWhopPlanId(project.service);
    if (!planId || !isWhopConfigured(project.service)) {
      return whopCheckoutFailure(req, res, 503, "WHOP_CHECKOUT_NOT_CONFIGURED", "Whop checkout is not configured for this service.", {
        service: project.service || "unknown",
        planConfigured: Boolean(planId),
        apiKeyConfigured: Boolean(process.env.WHOP_API_KEY),
        webhookSecretConfigured: Boolean(process.env.WHOP_WEBHOOK_SECRET),
      });
    }
    const frontendUrl = (process.env.FRONTEND_URL || "").trim().replace(/\/$/, "");
    const redirectUrl = frontendUrl
      ? `${frontendUrl}/checkout/${encodeURIComponent(project.id)}?whop=return&whop_return=1`
      : undefined;
    let checkout;
    try {
      checkout = await createWhopClient().checkoutConfigurations.create(
        createWhopCheckoutConfigurationInput({ planId, projectId: project.id, redirectUrl }),
        { idempotencyKey: `tr-whop-project-${project.id}` }
      );
    } catch (error) {
      return whopCheckoutFailure(req, res, 502, "WHOP_API_ERROR", "Unable to start Whop checkout.", {
        whopError: safeWhopErrorMessage(error),
        whopStatus: Number.isInteger(error?.statusCode) ? error.statusCode : undefined,
      });
    }
    if (!checkout?.id) {
      return whopCheckoutFailure(req, res, 502, "WHOP_API_INVALID_RESPONSE", "Unable to start Whop checkout.");
    }
    await saveWhopCheckoutReference(project.id, checkout.id, advertisedPrice(project));
    if (!checkout.purchase_url) {
      return whopCheckoutFailure(req, res, 502, "WHOP_API_MISSING_PURCHASE_URL", "Whop did not return a hosted checkout URL.");
    }
    return res.json({ ok: true, sessionId: checkout.id, purchaseUrl: checkout.purchase_url, environment: getWhopEnvironment() });
  } catch (err) {
    return whopCheckoutFailure(req, res, 502, "WHOP_CHECKOUT_INTERNAL_ERROR", "Unable to start Whop checkout.", {
      message: safeWhopErrorMessage(err),
    });
  }
});

// ── GET /api/projects/all — admin only ────────────────────────────────────────
router.get("/all", async (req, res) => {
  try {
    if (!isAdmin(req)) return unauthorized(res);

    const projects = await getAllProjects();
    return res.json({ ok: true, projects });
  } catch (err) {
    console.error("[projects/all]", err);
    return res.status(500).json({ ok: false, error: "Failed to load projects." });
  }
});

// ── POST /api/projects ────────────────────────────────────────────────────────
router.post("/", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return unauthorized(res);

    const {
      service,
      price,
      projectUrl,
      projectType,
      stage,
      mainIssue,
      referralSource,
      promoterCode,
      referralCode: submittedReferralCode,
      submittedAt,
      existingTicketChannelId,
    } = req.body || {};

    const normalizedService = String(service || "").trim();
    if (!NEW_PROJECT_SERVICES.includes(normalizedService)) {
      return res.status(400).json({
        ok: false,
        error: "That service is no longer available for new projects. Please choose a listed package or Custom & Enterprise.",
      });
    }

    const candidateReferralCode = normalizeReferralCode(submittedReferralCode);
    const accountReferralCode = normalizeReferralCode(user.referralCode);
    let referralCode = accountReferralCode;
    let keptExistingReferral = Boolean(accountReferralCode);
    if (!accountReferralCode && candidateReferralCode) {
      const savedAccountReferral = await saveAccountReferralCodeOnce(user.email, candidateReferralCode);
      referralCode = savedAccountReferral.referralCode || candidateReferralCode;
      keptExistingReferral = savedAccountReferral.keptExisting;
    }
    referralCode = resolveReferralCode(referralCode, candidateReferralCode);

    const id = genProjectId();

    // The current Neon projects table stores the core project record plus its
    // chat/messages JSON. Keep the intake data in the first record so no
    // request data is lost even though the old file-store columns no longer exist.
    const intake = {
      id: `intake-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`,
      type: "intake",
      sender: "system",
      senderName: user.name || "Client",
      timestamp: submittedAt || new Date().toISOString(),
      read: true,
      data: {
        name: user.name || "",
        email: user.email,
        service: normalizedService,
        price: price || "—",
        projectUrl: projectUrl || "",
        projectType: projectType || "",
        stage: stage || "",
        mainIssue: mainIssue || "",
        referralSource: referralSource || "",
        promoterCode: promoterCode || null,
      },
    };

    const created = await createProject({
      id,
      email: user.email,
      service: normalizedService,
      status: "active",
      submittedAt: submittedAt || new Date().toISOString(),
      messages: [intake],
      referralCode,
    });

    res.locals.projectReferralCode = referralCode;
    console.info("[ref]", {
      captured: candidateReferralCode ? "yes" : "no",
      kept_existing: keptExistingReferral ? "yes" : "no",
      saved_on_project: referralCode ? "yes" : "no",
    });

    const linkedChannelId = isValidDiscordChannelId(existingTicketChannelId) ? String(existingTicketChannelId) : null;
    if (linkedChannelId) {
      const linkedChannelUrl = `https://discord.com/channels/${process.env.DISCORD_GUILD_ID || ""}/${linkedChannelId}`;
      await saveProjectDiscordTicket(id, { ticketId: linkedChannelId, channelId: linkedChannelId, url: linkedChannelUrl });
    }
    console.info("[ticket/link]", { event: "project_saved", projectId: id, ticketParamCaptured: linkedChannelId ? "yes" : "no", savedOnProject: linkedChannelId ? "yes" : "no" });

    // Return the full intake payload to the frontend so it can immediately
    // render the initialized project even though the Neon table is normalized.
    const project = {
      ...created,
      id,
      email: user.email,
      name: user.name || "",
      service: normalizedService,
      price: price || "—",
      projectUrl: projectUrl || "",
      projectType: projectType || "",
      stage: stage || "",
      mainIssue: mainIssue || "",
      referralSource: referralSource || "",
      promoterCode: promoterCode || null,
      existingTicketChannelId: linkedChannelId,
      submittedAt: submittedAt || new Date().toISOString(),
      status: created?.status || "active",
    };

    return res.status(201).json({ ok: true, project });
  } catch (err) {
    console.error("[projects/post]", err);
    return res.status(500).json({ ok: false, error: "Failed to save project." });
  }
});

// ── POST /api/projects/:id/ticket ────────────────────────────────────────────
async function handleProjectTicket(req, res, { linkExistingTicketOnly = false } = {}) {
  try {
    const user = await getUser(req);
    if (!user) return unauthorized(res);
    const existing = await getProjectById(req.params.id);
    if (!existing || existing.email?.toLowerCase() !== user.email.toLowerCase()) return res.status(404).json({ ok: false, error: "Project not found." });
    const intake = Array.isArray(existing.messages) ? existing.messages.find((message) => message?.type === "intake") : null;
    const data = intake?.data || {};
    const payload = buildTicketServicePayload(existing, user, data, {
      postProjectSummary: linkExistingTicketOnly || req.body?.postProjectSummary === true,
      linkExistingTicketOnly,
    });
    if (linkExistingTicketOnly && !payload.existingTicketChannelId) {
      return res.status(409).json({ ok: false, status: "error", code: "EXISTING_TICKET_REQUIRED", error: "This link requires an existing Discord ticket.", reason: "existing_ticket_required" });
    }
    console.info("[ticket/link]", { event: "service_request", projectId: existing.id, ticketParamCaptured: payload.existingTicketChannelId ? "yes" : "no", savedOnProject: payload.existingTicketChannelId ? "yes" : "no", sentToTicketService: "yes" });
    const result = await createTicket(payload);
    console.info("[ticket/link]", { event: "service_result", projectId: existing.id, serviceResultStatus: result?.status || "error" });
    const ticketUrl = result?.url || (result?.channelId ? `https://discord.com/channels/${process.env.DISCORD_GUILD_ID || ""}/${result.channelId}` : existing.discord_ticket_url || null);
    if (result?.channelId) await saveProjectDiscordTicket(existing.id, { channelId: result.channelId, url: ticketUrl }).catch((error) => console.error("[projects/ticket] channel save failed:", error?.message || error));
    if (!result?.ok) {
      return res.status(502).json({
        ok: false,
        status: result?.status || "error",
        code: result?.code || "TICKET_CREATE_FAILED",
        error: result?.error || "Discord ticket creation failed.",
        reason: result?.reason || null,
      });
    }
    return res.json({ ...result, ...(ticketUrl ? { url: ticketUrl } : {}), ok: true, status: result.status || "error" });
  } catch (error) {
    console.error("[ticket/create] route_failed", { projectId: req.params.id, code: "TICKET_CREATE_INTERNAL_ERROR", error: error?.message || "unknown" });
    return res.status(502).json({ ok: false, status: "error", code: "TICKET_CREATE_INTERNAL_ERROR", error: "Discord ticket service is unavailable." });
  }
}

router.post("/:id/ticket", (req, res) => handleProjectTicket(req, res));
router.post("/:id/ticket/link", (req, res) => handleProjectTicket(req, res, { linkExistingTicketOnly: true }));

// ── PATCH /api/projects/:id/cancel ────────────────────────────────────────────
router.patch("/:id/cancel", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return unauthorized(res);

    const existing = await getProjectById(req.params.id);
    if (!existing || existing.email?.toLowerCase() !== user.email.toLowerCase()) {
      return res.status(404).json({ ok: false, error: "Project not found." });
    }

    const project = await updateProjectStatus(req.params.id, "pending-cancellation");
    if (!project) return res.status(404).json({ ok: false, error: "Project not found." });

    const webhookUrl = process.env.VITE_DISCORD_WEBHOOK_URL || "";
    if (webhookUrl) {
      await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: "T&R Labs — System",
          embeds: [{
            title: "⚠️ Project Cancellation Request",
            color: 0xffaa00,
            fields: [
              { name: "Project ID", value: project.id, inline: true },
              { name: "Client", value: user.name || "Client", inline: true },
              { name: "Email", value: user.email, inline: true },
              { name: "Service", value: project.service || "—", inline: false },
            ],
            footer: { text: "Admin approval needed" },
            timestamp: new Date().toISOString(),
          }],
        }),
      }).catch(() => {});
    }

    if (project.discord_ticket_channel_id) {
      notifyTicket({ channelId: project.discord_ticket_channel_id, type: "cancellation_request", details: { project_id: project.id, client: user.name || "Client", email: user.email, service: project.service || "—" } }).catch(() => {});
    }

    return res.json({ ok: true, project });
  } catch (err) {
    console.error("[projects/cancel]", err);
    return res.status(500).json({ ok: false, error: "Failed to cancel project." });
  }
});

// ── PATCH /api/projects/:id/accept-delivery ───────────────────────────────────
router.patch("/:id/accept-delivery", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return unauthorized(res);

    const existing = await getProjectById(req.params.id);
    if (!existing || existing.email?.toLowerCase() !== user.email.toLowerCase()) {
      return res.status(404).json({ ok: false, error: "Project not found." });
    }

    const project = await updateProjectStatus(req.params.id, "completed");
    if (!project) return res.status(404).json({ ok: false, error: "Project not found." });

    return res.json({ ok: true, project });
  } catch (err) {
    console.error("[projects/accept-delivery]", err);
    return res.status(500).json({ ok: false, error: "Failed to accept delivery." });
  }
});

// ── POST /api/projects/:id/payment-request ────────────────────────────────────
router.post("/:id/payment-request", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return unauthorized(res);

    const existing = await getProjectById(req.params.id);
    if (!existing || existing.email?.toLowerCase() !== user.email.toLowerCase()) {
      return res.status(404).json({ ok: false, error: "Project not found." });
    }

    let { amount, currency, paymentMethod, receiptImage, timestamp } = req.body || {};

    if (!amount || !currency || !paymentMethod) {
      return res.json({ ok: false, error: "Missing payment details." });
    }
    if (existing.payment?.status === "paid") {
      return res.status(409).json({ ok: false, error: "This project is already paid." });
    }
    if (paymentMethod === "whop" || req.body?.method === "whop" || req.body?.status === "paid" || req.body?.payment?.status === "paid" || req.body?.payment?.method === "whop") {
      return res.status(400).json({ ok: false, error: "Whop payments must be completed through checkout." });
    }
    if (!["lead-bank", "gbp", "eur", "usdt", "usdc", "escrow"].includes(paymentMethod)) {
      return res.status(400).json({ ok: false, error: "Unsupported payment method." });
    }
    if (!receiptImage) {
      return res.json({ ok: false, error: "Receipt image is required." });
    }

    if (typeof receiptImage !== "string") {
      return res.json({ ok: false, error: "Invalid receipt image. Please re-upload." });
    }

    receiptImage = receiptImage.replace(/\s/g, "");
    if (!receiptImage.startsWith("data:")) {
      receiptImage = `data:image/jpeg;base64,${receiptImage}`;
    }
    if (!receiptImage.includes("base64,")) {
      return res.json({ ok: false, error: "Invalid receipt image format. Please try a different image." });
    }
    if (receiptImage.length > 8_000_000) {
      return res.json({ ok: false, error: "Receipt image is too large. Please use a smaller image." });
    }

    const payment = {
      amount: parseFloat(amount) || amount,
      currency,
      method: paymentMethod,
      network: paymentMethod === "usdt" ? "TRC20" : paymentMethod === "usdc" ? "Solana" : null,
      status: "pending",
      receiptImage,
      requested_at: timestamp || new Date().toISOString(),
    };

    const project = await savePaymentRequest(req.params.id, payment);
    if (!project) return res.status(404).json({ ok: false, error: "Project not found." });
    if (project.__payment_locked || project.payment?.status === "paid") {
      return res.status(409).json({ ok: false, error: "This project is already paid." });
    }

    return res.json({ ok: true, project });
  } catch (err) {
    console.error("[projects/payment-request]", err);
    return res.status(500).json({ ok: false, error: "Failed to save payment. Please try again." });
  }
});

// ── PATCH /api/projects/:id/confirm-payment — admin ──────────────────────────
router.patch("/:id/confirm-payment", async (req, res) => {
  try {
    if (!isAdmin(req)) return unauthorized(res);
    const { amount, whop_payment_id: whopPaymentId = null, note = "" } = req.body || {};
    if (!Number.isFinite(Number(amount)) || Number(amount) < 0 || String(note).length > 2000 || (whopPaymentId && String(whopPaymentId).length > 200)) return res.status(400).json({ok:false,error:"Provide a valid amount, optional Whop payment ID, and note up to 2,000 characters."});
    const before = await getProjectById(req.params.id);
    if (!before) return res.status(404).json({ ok: false, error: "Project not found." });
    if (before.payment?.status === "paid") return res.status(409).json({ok:false,error:"This project is already paid."});
    const project = await confirmPayment(req.params.id, { amount, whopPaymentId, note: String(note), actor: "admin" });
    if (!project) return res.status(404).json({ ok: false, error: "Project not found." });
    const at = new Date().toISOString();
    await addProjectEvent(project.id, {type:"payment_marked_paid", actor:"admin", summary:`Payment manually marked paid: ${Number(amount).toFixed(2)} ${project.payment?.currency || "USD"}${whopPaymentId ? ` · Whop ID ${whopPaymentId}` : ""}${note ? ` · ${String(note).trim()}` : ""}`, visibleToClient:false});
    if (project.is_test !== true && project.discord_ticket_channel_id) {
      const delivered = await notifyTicket({channelId:project.discord_ticket_channel_id,type:"payment_received",details:{project_id:project.id,client:project.name||"Client",service:project.service||"—",amount_paid:`$${Number(amount).toFixed(2)} USD`,payment_id:whopPaymentId||"admin-confirmed"}});
      if (!delivered.ok) console.error("[projects/confirm-payment] notification failed", { projectId: project.id, code: delivered.code, error: delivered.error });
    }
    return res.json({ ok: true, project: {...project, payment:{...project.payment, confirmed_at: project.payment?.confirmed_at || at}}, notification_status: project.discord_ticket_channel_id ? "sent_or_failed" : "no_linked_ticket" });
  } catch (err) {
    console.error("[projects/confirm-payment]", err);
    return res.status(500).json({ ok: false, error: "Failed to confirm payment." });
  }
});

// ── PATCH /api/projects/:id/reject-payment — admin ───────────────────────────
router.patch("/:id/reject-payment", async (req, res) => {
  try {
    if (!isAdmin(req)) return unauthorized(res);

    const project = await rejectPayment(req.params.id);
    if (!project) return res.status(404).json({ ok: false, error: "Project not found." });

    return res.json({ ok: true, project });
  } catch (err) {
    console.error("[projects/reject-payment]", err);
    return res.status(500).json({ ok: false, error: "Failed to reject payment." });
  }
});

// Admin unmatched Whop queue.
router.get("/unmatched-payments", async (req,res) => {
  if (!isAdmin(req)) return unauthorized(res);
  try { const payments=await listUnmatchedWhopPayments(); return res.json({ok:true,payments}); }
  catch(error) { return res.status(500).json({ok:false,error:error?.message||"Could not list unmatched payments."}); }
});
router.post("/unmatched-payments/:paymentId/attach", async (req,res) => {
  if (!isAdmin(req)) return unauthorized(res);
  try {
    const project=await getProjectById(req.body?.project_id);
    if (!project) return res.status(404).json({ok:false,error:"Project not found."});
    const payment=await attachUnmatchedWhopPayment(req.params.paymentId,project.id,"admin");
    if (!payment) return res.status(404).json({ok:false,error:"Unmatched payment not found or already attached."});
    const result=await processWhopEvent({id:`attach_${req.params.paymentId}`,api_version:"v1",type:"payment.succeeded",data:{...payment,metadata:{...(payment.metadata||{}),project_id:project.id}}});
    return res.json({ok:true,project_id:project.id,result:result.kind});
  } catch(error) { return res.status(500).json({ok:false,error:error?.message||"Could not attach payment."}); }
});
router.patch("/:id/test-flag", async (req,res) => {
  if (!isAdmin(req)) return unauthorized(res);
  const {is_test}=req.body||{}; if(typeof is_test!=="boolean")return res.status(400).json({ok:false,error:"is_test must be boolean."});
  try { const project=await updateProjectTestingFields(req.params.id,{is_test}); if(!project)return res.status(404).json({ok:false,error:"Project not found."}); await addProjectEvent(project.id,{type:"test_project_flag_changed",actor:"admin",summary:`Test project flag set to ${is_test}`,visibleToClient:false}); return res.json({ok:true,project}); }
  catch(error){return res.status(500).json({ok:false,error:error?.message||"Could not update test flag."});}
});
router.delete("/:id/test-project", async (req,res) => {
  if (!isAdmin(req)) return unauthorized(res);
  if (req.body?.confirmation !== req.params.id) return res.status(400).json({ok:false,error:"Type the exact project ID to confirm deletion."});
  try { const deleted=await deleteTestProject(req.params.id); if(!deleted)return res.status(404).json({ok:false,error:"Test project not found; only is_test projects can be deleted."}); return res.json({ok:true,deleted:deleted.id}); }
  catch(error){return res.status(500).json({ok:false,error:error?.message||"Could not delete test project."});}
});

// ── POST /api/projects/:id/feedback ──────────────────────────────────────────
router.post("/:id/feedback", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return unauthorized(res);

    const existing = await getProjectById(req.params.id);
    if (!existing || existing.email?.toLowerCase() !== user.email.toLowerCase()) {
      return res.status(404).json({ ok: false, error: "Project not found." });
    }

    const { rating, comment } = req.body || {};
    if (!rating || Number(rating) < 1 || Number(rating) > 5) {
      return res.json({ ok: false, error: "Rating must be between 1–5." });
    }

    const project = await saveFeedback(req.params.id, {
      rating: Number(rating),
      comment: comment || "",
      submitted_at: new Date().toISOString(),
    });
    if (!project) return res.status(404).json({ ok: false, error: "Project not found." });

    return res.json({ ok: true, project });
  } catch (err) {
    console.error("[projects/feedback]", err);
    return res.status(500).json({ ok: false, error: "Failed to save feedback." });
  }
});

// ── CHAT SYSTEM ───────────────────────────────────────────────────────────────
router.post("/:id/messages", async (req, res) => {
  try {
    const token = getToken(req);
    const user = await validateSession(token);
    const admin = isAdmin(req);

    if (!user && !admin) return unauthorized(res);

    const existing = await getProjectById(req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: "Project not found." });
    if (!admin && existing.email?.toLowerCase() !== user.email.toLowerCase()) {
      return unauthorized(res);
    }

    const { type, content, senderName, sender } = req.body || {};
    const validation = validateMessagePayload(type, content);
    if (!validation.ok) return res.status(400).json({ ok: false, error: validation.error });
    let safeContent = content;
    if (type === "file") {
      const rows = await getDatabase() `SELECT id, project_id, filename, mime, size, visible_to_client FROM project_files WHERE id=${Number(validation.fileId)} AND project_id=${req.params.id} AND visible_to_client=true LIMIT 1`;
      const file = rows[0];
      if (!isChatAttachmentAvailable(file, req.params.id)) return res.status(404).json({ ok: false, error: "Attachment not found." });
      safeContent = canonicalFileMessage(file);
    }

    const message = {
      id: `msg-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`,
      sender: admin ? "admin" : "client",
      senderName: admin ? "T&R Labs Team" : (senderName || user.name || "Client"),
      type,
      content: safeContent,
      timestamp: new Date().toISOString(),
      read: false,
    };

    const project = await saveMessage(req.params.id, message);
    if (!project) return res.status(404).json({ ok: false, error: "Project not found." });

    return res.json({ ok: true, message, project });
  } catch (err) {
    console.error("[projects/messages/post]", err);
    return res.status(500).json({ ok: false, error: "Failed to send message." });
  }
});

router.get("/:id/messages", async (req, res) => {
  try {
    const user = await validateSession(getToken(req));
    const admin = isAdmin(req);

    if (!user && !admin) return unauthorized(res);

    const existing = await getProjectById(req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: "Project not found." });
    if (!admin && existing.email?.toLowerCase() !== user.email.toLowerCase()) {
      return unauthorized(res);
    }

    const messages = await getMessages(req.params.id);
    return res.json({ ok: true, messages });
  } catch (err) {
    console.error("[projects/messages/get]", err);
    return res.status(500).json({ ok: false, error: "Failed to load messages." });
  }
});

router.patch("/:id/messages/:msgId/read", async (req, res) => {
  try {
    const user = await validateSession(getToken(req));
    const admin = isAdmin(req);

    if (!user && !admin) return unauthorized(res);

    const existing = await getProjectById(req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: "Project not found." });
    if (!admin && existing.email?.toLowerCase() !== user.email.toLowerCase()) {
      return unauthorized(res);
    }

    const project = await markMessageRead(req.params.id, req.params.msgId);
    if (!project) return res.status(404).json({ ok: false, error: "Not found." });

    return res.json({ ok: true, project });
  } catch (err) {
    console.error("[projects/messages/read]", err);
    return res.status(500).json({ ok: false, error: "Failed to mark as read." });
  }
});

// ── PATCH /api/projects/:id — admin status update (MUST be last) ──────────────
router.patch("/:id", async (req, res) => {
  try {
    if (!isAdmin(req)) return unauthorized(res);

    const { status } = req.body || {};
    const valid = [
      "active",
      "in-analysis",
      "pending-delivery",
      "completed",
      "pending-cancellation",
      "cancelled",
    ];
    if (!valid.includes(status)) return res.json({ ok: false, error: "Invalid status." });

    const project = await updateProjectStatus(req.params.id, status);
    if (!project) return res.status(404).json({ ok: false, error: "Project not found." });

    return res.json({ ok: true, project });
  } catch (err) {
    console.error("[projects/patch]", err);
    return res.status(500).json({ ok: false, error: "Failed to update project." });
  }
});

export default router;
