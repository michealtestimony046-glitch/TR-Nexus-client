import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { createWhopWebhookHandler, processWhopEvent, verifyProjectWhopPayment } from "../routes/whop.js";

const PLAN = "plan_KMB5Sl5p2PDCA";
const SECRET = "whsec_test_only_secret";

function makeDeps() {
  const project = {
    id: "TR-TEST-123",
    service: "Launch Validation",
    price: "$49",
    status: "in-analysis",
    referral_code: "S004-JQ",
    payment: null,
  };
  const processedEvents = new Set();
  const processedPayments = new Set();
  const alerts = [];
  const operations = [];
  const unmatched = [];
  return {
    project,
    alerts,
    operations,
    unmatched,
    async saveUnmatchedWhopPayment(paymentId,eventId,payment){ unmatched.push({paymentId,eventId,payment}); },
    processedEvents,
    processedPayments,
    async claimWhopEvent(eventId, paymentId, type) {
      return !processedEvents.has(eventId) && !(type === "payment.succeeded" && paymentId && processedPayments.has(paymentId));
    },
    async completeWhopEvent(eventId, paymentId, type) {
      operations.push("event-completed");
      processedEvents.add(eventId);
      if (type === "payment.succeeded" && paymentId) processedPayments.add(paymentId);
    },
    async releaseWhopEvent() {},
    async getProjectById(id) { return id === project.id ? project : null; },
    getWhopPlanId(service) { return service === "Launch Validation" ? PLAN : ""; },
    async recordWhopPayment(id, payment) {
      if (id !== project.id) return { kind: "missing" };
      if (project.payment?.status === "paid") {
        return project.payment.whop_payment_id === payment.whop_payment_id
          ? { kind: "duplicate", project }
          : { kind: "already-paid", project };
      }
      const history = [...(project.payment?.history || []), ...(project.payment ? [project.payment] : [])];
      project.payment = { ...payment, status: "paid", method: "whop", history };
      operations.push("payment-recorded");
      return { kind: "updated", project };
    },
    async sendDiscordAlert(...args) { alerts.push(args); },
  };
}

function makeEvent(overrides = {}) {
  return {
    id: "evt_test_1",
    api_version: "v1",
    type: "payment.succeeded",
    data: {
      id: "pay_test_1",
      plan_id: PLAN,
      total: 49,
      usd_total: 49,
      subtotal: 49,
      currency: "usd",
      status: "paid",
      payment_method: "card",
      payment_method_type: "card",
      card_brand: "visa",
      card_last4: "4242",
      card_exp_month: 12,
      card_exp_year: 2030,
      promo_code: null,
      membership: { status: "completed" },
      paid_at: "2026-10-13T00:00:00.000Z",
      metadata: { project_id: "TR-TEST-123" },
      ...overrides,
    },
  };
}

function signedHeaders(rawBody, valid = true) {
  const id = "msg_test_1";
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHmac("sha256", Buffer.from(SECRET))
    .update(`${id}.${timestamp}.${rawBody}`)
    .digest("base64");
  return {
    "webhook-id": id,
    "webhook-timestamp": timestamp,
    "webhook-signature": valid ? `v1,${signature}` : "v1,invalid",
  };
}

function testVerifier(rawBody, headers) {
  const signature = createHmac("sha256", Buffer.from(SECRET))
    .update(`${headers["webhook-id"]}.${headers["webhook-timestamp"]}.${rawBody}`)
    .digest("base64");
  if (headers["webhook-signature"] !== `v1,${signature}`) throw new Error("Invalid test signature");
  return JSON.parse(rawBody);
}

function responseStub() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test("normal card payment records paid total and subtotal and marks project paid", async () => {
  const deps = makeDeps();
  const rawBody = JSON.stringify(makeEvent());
  const handler = createWhopWebhookHandler({
    verifyWebhook: testVerifier,
    processEvent: (event) => processWhopEvent(event, deps),
    secretConfigured: true,
  });
  const res = responseStub();
  await handler({ body: Buffer.from(rawBody), headers: signedHeaders(rawBody) }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(deps.project.payment.status, "paid");
  assert.equal(deps.project.payment.method, "whop");
  assert.equal(deps.project.payment.whop_payment_id, "pay_test_1");
  assert.equal(deps.project.payment.amount, 49);
  assert.equal(deps.project.payment.list_price, 49);
  assert.equal(deps.project.payment.amount_paid, 49);
  assert.equal(deps.project.payment.discount_amount, 0);
  assert.equal(deps.project.payment.total, 49);
  assert.equal(deps.project.payment.usd_total, 49);
  assert.equal(deps.project.payment.subtotal, 49);
  assert.equal(deps.project.payment.currency, "USD");
  const paymentAlert = deps.alerts.find(([title]) => title.includes("payment confirmed"));
  assert.match(paymentAlert[1], /Referral: S004-JQ/);
  assert.equal(deps.project.payment.payment_method, "card");
  assert.equal(deps.project.payment.card_brand, "visa");
  assert.equal(deps.project.payment.promo_code, null);
  assert.equal(deps.project.payment.membership_status, "completed");
  assert.equal(deps.project.status, "in-analysis");
});

test("Streak Rescue plan payment is matched to its project and records the $25 list price", async () => {
  const deps = makeDeps();
  deps.project.service = "Streak Rescue";
  deps.getWhopPlanId = (service) => service === "Streak Rescue" ? "plan_aSoC6ekRGbD7s" : "";
  const event = makeEvent({
    id: "pay_streak_rescue",
    plan_id: "plan_aSoC6ekRGbD7s",
    total: 25,
    usd_total: 25,
    subtotal: 25,
    currency: "usd",
  });

  const result = await processWhopEvent(event, deps);

  assert.equal(result.kind, "updated");
  assert.equal(deps.project.payment.status, "paid");
  assert.equal(deps.project.payment.whop_payment_id, "pay_streak_rescue");
  assert.equal(deps.project.payment.list_price, 25);
  assert.equal(deps.project.payment.amount_paid, 25);
});

test("free 100% promo order with null card fields preserves zero paid total and list-price subtotal", async () => {
  const deps = makeDeps();
  const freeOrder = makeEvent({
    id: "pay_test_free_1",
    total: 0,
    usd_total: 0,
    subtotal: 49,
    currency: "usd",
    status: "paid",
    payment_method: null,
    payment_method_type: null,
    card_brand: null,
    card_last4: null,
    card_exp_month: null,
    card_exp_year: null,
    promo_code: "trlaunchtest100",
    membership: { status: "completed" },
  });

  const result = await processWhopEvent(freeOrder, deps);

  assert.equal(result.kind, "updated");
  assert.equal(deps.project.payment.status, "paid");
  assert.equal(deps.project.payment.whop_payment_id, "pay_test_free_1");
  assert.equal(deps.project.payment.amount, 0);
  assert.equal(deps.project.payment.total, 0);
  assert.equal(deps.project.payment.usd_total, 0);
  assert.equal(deps.project.payment.subtotal, 49);
  assert.equal(deps.project.payment.currency, "USD");
  assert.equal(deps.project.payment.promo_code, "trlaunchtest100");
  assert.equal(deps.project.payment.payment_method, null);
  assert.equal(deps.project.payment.payment_method_type, null);
  assert.equal(deps.project.payment.card_brand, null);
  assert.equal(deps.project.payment.card_last4, null);
  assert.equal(deps.project.payment.card_exp_month, null);
  assert.equal(deps.project.payment.card_exp_year, null);
  assert.equal(deps.project.payment.membership_status, "completed");
  assert.equal(deps.project.status, "in-analysis");
  assert.equal(deps.project.payment.list_price, 49);
  assert.equal(deps.project.payment.amount_paid, 0);
  assert.equal(deps.project.payment.discount_amount, 49);
  assert.equal(deps.alerts.some(([title]) => title.includes("amount differs")), false);
  assert.equal(Object.hasOwn(freeOrder.data, "customer_email"), false);
  assert.equal(Object.hasOwn(deps.project, "email"), false);
});

test("discounted payment below list price is marked paid and records discount metadata", async () => {
  const deps = makeDeps();
  const discounted = makeEvent({
    total: 29,
    usd_total: 29,
    subtotal: 49,
    promo_code: "LAUNCH20",
  });

  const result = await processWhopEvent(discounted, deps);

  assert.equal(result.kind, "updated");
  assert.equal(deps.project.payment.status, "paid");
  assert.equal(deps.project.payment.list_price, 49);
  assert.equal(deps.project.payment.amount_paid, 29);
  assert.equal(deps.project.payment.discount_amount, 20);
  assert.equal(deps.project.payment.promo_code, "LAUNCH20");
  assert.ok(deps.alerts.some(([title, description]) => title.includes("payment confirmed") && description.includes("Amount paid: $29.00 USD")));
});

test("Whop API verification marks an exact zero-dollar payment paid and records discount and promo code", async () => {
  const deps = makeDeps();
  deps.project.payment = {
    whop_checkout_configuration_id: "ch_test_free",
    whop_checkout_session_id: "ch_test_free",
    checkout_created_at: "2026-10-13T00:00:00.000Z",
    list_price: 49,
    status: "pending",
  };
  const verified = await verifyProjectWhopPayment(deps.project, {
    getWhopPlanId: () => PLAN,
    getProjectById: deps.getProjectById,
    processWhopEvent: (event) => processWhopEvent(event, deps),
    createWhopClient: () => ({
      checkoutConfigurations: { retrieve: async ({ id }) => ({ id, account_id: "biz_test", plan: { id: PLAN }, metadata: { project_id: deps.project.id }, created_at: "2026-10-13T00:00:00.000Z" }) },
      payments: { list: async () => ({ data: [{ id: "pay_free_test", plan_id: PLAN, checkout_configuration_id: "ch_test_free", status: "paid", total: { amount: 0, currency: "usd" }, subtotal: { amount: 49, currency: "usd" }, currency: "usd", promo_code_id: "promo_free", paid_at: "2026-10-13T00:05:00.000Z", metadata: { project_id: deps.project.id } }] }) },
      memberships: { list: async () => ({ data: [] }) },
      promoCodes: { retrieve: async ({ id }) => ({ id, code: "FREE100" }) },
    }),
  });

  assert.equal(verified.verified, true);
  assert.equal(deps.project.payment.status, "paid");
  assert.equal(deps.project.payment.whop_payment_id, "pay_free_test");
  assert.equal(deps.project.payment.amount_paid, 0);
  assert.equal(deps.project.payment.list_price, 49);
  assert.equal(deps.project.payment.discount_amount, 49);
  assert.equal(deps.project.payment.promo_code, "FREE100");
  assert.equal(deps.alerts.filter(([title]) => title.includes("payment confirmed")).length, 1);
});

test("Whop API verification accepts a completed free membership when no payment or webhook exists", async () => {
  const deps = makeDeps();
  deps.project.payment = { whop_checkout_configuration_id: "ch_membership_free", list_price: 49, status: "pending" };
  const verified = await verifyProjectWhopPayment(deps.project, {
    getWhopPlanId: () => PLAN,
    getProjectById: deps.getProjectById,
    processWhopEvent: (event) => processWhopEvent(event, deps),
    createWhopClient: () => ({
      checkoutConfigurations: { retrieve: async ({ id }) => ({ id, plan: { id: PLAN }, metadata: { project_id: deps.project.id }, created_at: "2026-10-13T00:00:00.000Z" }) },
      payments: { list: async () => ({ data: [] }) },
      memberships: { list: async () => ({ data: [{ id: "mem_free_test", plan_id: PLAN, checkout_configuration_id: "ch_membership_free", status: "completed", promo_code_id: "promo_free", created_at: "2026-10-13T00:05:00.000Z" }] }) },
      promoCodes: { retrieve: async ({ id }) => ({ id, code: "FREE100" }) },
    }),
  });

  assert.equal(verified.verified, true);
  assert.equal(deps.project.payment.status, "paid");
  assert.equal(deps.project.payment.whop_payment_id, "free_ch_membership_free");
  assert.equal(deps.project.payment.amount_paid, 0);
  assert.equal(deps.project.payment.discount_amount, 49);
  assert.equal(deps.project.payment.promo_code, "FREE100");
});

test("Whop API verification leaves an incomplete checkout pending", async () => {
  const deps = makeDeps();
  deps.project.payment = { whop_checkout_configuration_id: "ch_still_pending", list_price: 49, status: "pending" };
  const verified = await verifyProjectWhopPayment(deps.project, {
    getWhopPlanId: () => PLAN,
    getProjectById: deps.getProjectById,
    processWhopEvent: (event) => processWhopEvent(event, deps),
    createWhopClient: () => ({
      checkoutConfigurations: { retrieve: async ({ id }) => ({ id, plan: { id: PLAN }, metadata: { project_id: deps.project.id } }) },
      payments: { list: async () => ({ data: [{ id: "pay_pending_test", plan_id: PLAN, checkout_configuration_id: "ch_still_pending", status: "open" }] }) },
      memberships: { list: async () => ({ data: [] }) },
    }),
  });

  assert.equal(verified.verified, false);
  assert.equal(deps.project.payment.status, "pending");
  assert.equal(deps.alerts.length, 0);
});

test("bad signature is rejected without changing payment", async () => {
  const deps = makeDeps();
  const rawBody = JSON.stringify(makeEvent());
  const handler = createWhopWebhookHandler({
    verifyWebhook: testVerifier,
    processEvent: (event) => processWhopEvent(event, deps),
    secretConfigured: true,
  });
  const res = responseStub();
  await handler({ body: Buffer.from(rawBody), headers: signedHeaders(rawBody, false) }, res);
  assert.equal(res.statusCode, 401);
  assert.equal(deps.project.payment, null);
});

test("duplicate delivery and a second event ID for the same payment do not write or alert twice", async () => {
  const deps = makeDeps();
  assert.equal((await processWhopEvent(makeEvent(), deps)).kind, "updated");
  assert.equal((await processWhopEvent(makeEvent(), deps)).kind, "duplicate");
  assert.equal((await processWhopEvent({ ...makeEvent(), id: "evt_test_2" }, deps)).kind, "duplicate");
  assert.equal(deps.alerts.filter(([title]) => title.includes("payment confirmed")).length, 1);
  assert.deepEqual(deps.operations, ["payment-recorded", "event-completed"]);
});

test("failed payment recording saves no event/payment ID and replay can retry successfully", async () => {
  const deps = makeDeps();
  const recordPayment = deps.recordWhopPayment;
  let failOnce = true;
  deps.recordWhopPayment = async (...args) => {
    if (failOnce) {
      failOnce = false;
      throw new Error("NeonDbError: could not determine data type of parameter $3 (code 42P18)");
    }
    return recordPayment(...args);
  };

  await assert.rejects(processWhopEvent(makeEvent(), deps), /42P18/);
  assert.equal(deps.project.payment, null);
  assert.equal(deps.processedEvents.size, 0);
  assert.equal(deps.processedPayments.size, 0);
  assert.deepEqual(deps.operations, []);

  const replay = await processWhopEvent(makeEvent(), deps);
  assert.equal(replay.kind, "updated");
  assert.equal(deps.project.payment.status, "paid");
  assert.equal(deps.processedEvents.has("evt_test_1"), true);
  assert.equal(deps.processedPayments.has("pay_test_1"), true);
  assert.deepEqual(deps.operations, ["payment-recorded", "event-completed"]);
});

test("unexpected webhook error logs safe reason/project and alerts Whop webhook failed while returning 500", async () => {
  const logs = [];
  const alerts = [];
  const rawBody = JSON.stringify(makeEvent());
  const handler = createWhopWebhookHandler({
    verifyWebhook: testVerifier,
    processEvent: async () => { throw new Error("NeonDbError code 42P18 WHOP_API_KEY=whop_TEST_SECRET"); },
    secretConfigured: true,
    failureAlert: async (...args) => alerts.push(args),
    logger: { error(...args) { logs.push(args); } },
  });
  const res = responseStub();
  await handler({ body: Buffer.from(rawBody), headers: signedHeaders(rawBody) }, res);

  assert.equal(res.statusCode, 500);
  assert.equal(logs[0][1].projectId, "TR-TEST-123");
  assert.equal(logs[0][1].paymentId, "pay_test_1");
  assert.match(logs[0][1].reason, /42P18/);
  assert.doesNotMatch(JSON.stringify(logs), /TEST_SECRET/);
  assert.equal(alerts[0][0], "Whop webhook failed");
  assert.match(alerts[0][1], /Payment ID: pay_test_1/);
  assert.match(alerts[0][1], /Project ID: TR-TEST-123/);
  assert.doesNotMatch(alerts[0][1], /TEST_SECRET/);
});

test("wrong plan is sent to manual review and marked processed idempotently", async () => {
  const deps = makeDeps();
  const result = await processWhopEvent(makeEvent({ plan_id: "plan_wrong" }), deps);
  assert.equal(result.kind, "manual-review-plan");
  assert.equal(deps.project.payment, null);
  assert.ok(deps.alerts.some(([title]) => title.includes("Needs manual review")));
  assert.equal(deps.processedEvents.size, 1);
});

test("missing metadata falls back and unmatched payment is sent to manual review", async () => {
  const deps = makeDeps();
  const result = await processWhopEvent(makeEvent({ metadata: {} }), deps);
  assert.equal(result.kind, "manual-review-unmatched");
  assert.equal(deps.project.payment, null);
  assert.ok(deps.alerts.some(([title]) => title.includes("Needs manual review")));
  assert.equal(deps.unmatched.length, 1);
  assert.equal(deps.unmatched[0].paymentId, "pay_test_1");
  assert.equal(deps.processedEvents.size, 1);
});
