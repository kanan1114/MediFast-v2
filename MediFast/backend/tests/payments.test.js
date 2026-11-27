import crypto from "crypto";
import { describe, it, expect, beforeEach } from "vitest";
import { api, app, resetDb, loginAll, bearer, placeOrder, setStatus, stockOf, resetFake, fakeCalls, pool } from "./helpers.js";
import request from "supertest";

let t;
beforeEach(async () => {
  await resetDb();
  await resetFake();
  t = await loginAll();
});

const sign = (secret, data) => crypto.createHmac("sha256", secret).update(data).digest("hex");
const onlineOrder = () => placeOrder(t.student, { pharmacyId: 1, items: [{ medicineId: 1, quantity: 2 }], paymentMethod: "ONLINE" });
const verify = (token, id, body) => api().post(`/api/orders/${id}/payment/verify`).set(bearer(token)).send(body);
// What Razorpay Checkout would hand the browser after a real payment.
const checkoutResult = (rzpOrderId, paymentId = "pay_TEST123") => ({
  razorpay_order_id: rzpOrderId, razorpay_payment_id: paymentId,
  razorpay_signature: sign("fake_key_secret", `${rzpOrderId}|${paymentId}`)
});
const webhook = (payload, secret = "fake_webhook_secret") => {
  const raw = JSON.stringify(payload);
  return request(app).post("/api/payments/razorpay/webhook")
    .set("Content-Type", "application/json").set("X-Razorpay-Signature", sign(secret, raw)).send(raw);
};

describe("placing an online order", () => {
  it("creates a Razorpay order for the exact amount in paise", async () => {
    const res = await onlineOrder();
    expect(res.status).toBe(201);
    expect(res.body.order).toMatchObject({ payment_method: "ONLINE", payment_status: "PENDING", amount: 74 });
    expect(res.body.payment).toMatchObject({ keyId: "rzp_test_fake", amount: 7400, currency: "INR", name: "MediFast" });
    expect(res.body.payment.razorpayOrderId).toMatch(/^order_FAKE/);

    const [call] = await fakeCalls(c => c.path === "/v1/orders");
    expect(call.body).toMatchObject({ amount: 7400, currency: "INR", receipt: `medifast_${res.body.order.order_id}` });
    expect(call.auth).toBe(`Basic ${Buffer.from("rzp_test_fake:fake_key_secret").toString("base64")}`);
  });

  it("keeps cash on delivery as the default", async () => {
    const res = await placeOrder(t.student, { pharmacyId: 1, items: [{ medicineId: 1, quantity: 1 }] });
    expect(res.body.order).toMatchObject({ payment_method: "COD", payment_status: "NOT_REQUIRED" });
    expect(res.body.payment).toBeNull();
  });

  it("advertises Razorpay with the public key only", async () => {
    const res = await api().get("/api/config");
    expect(res.body.payments).toEqual({ provider: "razorpay", keyId: "rzp_test_fake" });
    expect(JSON.stringify(res.body)).not.toContain("fake_key_secret");
  });
});

describe("confirming a payment", () => {
  it("accepts a correctly signed payment and lets the pharmacy accept the order", async () => {
    const { order, payment } = (await onlineOrder()).body;
    expect((await setStatus(t.pharmacy, order.order_id, "ACCEPTED")).status).toBe(409); // not paid yet

    const res = await verify(t.student, order.order_id, checkoutResult(payment.razorpayOrderId));
    expect(res.status).toBe(200);
    const { rows } = await pool.query("SELECT payment_status,razorpay_payment_id,paid_at FROM orders WHERE order_id=$1", [order.order_id]);
    expect(rows[0]).toMatchObject({ payment_status: "PAID", razorpay_payment_id: "pay_TEST123" });
    expect(rows[0].paid_at).toBeTruthy();
    expect((await setStatus(t.pharmacy, order.order_id, "ACCEPTED")).status).toBe(200);

    const titles = (await api().get("/api/notifications").set(bearer(t.pharmacy))).body.notifications.map(n => n.title);
    expect(titles).toContain(`Order #${order.order_id} paid online`);
  });

  it("rejects a forged signature", async () => {
    const { order, payment } = (await onlineOrder()).body;
    const forged = { ...checkoutResult(payment.razorpayOrderId), razorpay_signature: sign("guessed_secret", "x") };
    const res = await verify(t.student, order.order_id, forged);
    expect(res.status).toBe(400);
    expect((await pool.query("SELECT payment_status FROM orders WHERE order_id=$1", [order.order_id])).rows[0].payment_status).toBe("PENDING");
  });

  it("rejects a valid payment for a different order", async () => {
    const a = (await onlineOrder()).body;
    const b = (await onlineOrder()).body;
    const res = await verify(t.student, b.order.order_id, checkoutResult(a.payment.razorpayOrderId));
    expect(res.status).toBe(400);
  });

  it("is idempotent and private to the order's owner", async () => {
    const { order, payment } = (await onlineOrder()).body;
    const proof = checkoutResult(payment.razorpayOrderId);
    expect((await verify(t.student, order.order_id, proof)).status).toBe(200);
    expect((await verify(t.student, order.order_id, proof)).status).toBe(200);
    const other = await api().post("/api/auth/register").send({ name: "Other", email: "o@x.com", password: "longpassword" });
    expect((await verify(other.body.token, order.order_id, proof)).status).toBe(404);
  });

  it("can restart payment for an unpaid order, reusing the same Razorpay order", async () => {
    const { order, payment } = (await onlineOrder()).body;
    const again = await api().post(`/api/orders/${order.order_id}/pay`).set(bearer(t.student));
    expect(again.body.payment.razorpayOrderId).toBe(payment.razorpayOrderId);
    expect(await fakeCalls(c => c.path === "/v1/orders", { min: 2, timeout: 300 })).toHaveLength(1);
  });
});

describe("webhook", () => {
  const captured = rzpOrderId => ({ event: "payment.captured", payload: { payment: { entity: { id: "pay_HOOK1", order_id: rzpOrderId } } } });

  it("marks the order paid when Razorpay reports a captured payment", async () => {
    const { order, payment } = (await onlineOrder()).body;
    const res = await webhook(captured(payment.razorpayOrderId));
    expect(res.status).toBe(200);
    const { rows } = await pool.query("SELECT payment_status,razorpay_payment_id FROM orders WHERE order_id=$1", [order.order_id]);
    expect(rows[0]).toEqual({ payment_status: "PAID", razorpay_payment_id: "pay_HOOK1" });
  });

  it("ignores calls without a valid signature", async () => {
    const { order, payment } = (await onlineOrder()).body;
    expect((await webhook(captured(payment.razorpayOrderId), "wrong_secret")).status).toBe(400);
    expect((await pool.query("SELECT payment_status FROM orders WHERE order_id=$1", [order.order_id])).rows[0].payment_status).toBe("PENDING");
  });

  it("records a failed payment", async () => {
    const { order, payment } = (await onlineOrder()).body;
    await webhook({ event: "payment.failed", payload: { payment: { entity: { id: "pay_X", order_id: payment.razorpayOrderId } } } });
    expect((await pool.query("SELECT payment_status FROM orders WHERE order_id=$1", [order.order_id])).rows[0].payment_status).toBe("FAILED");
  });
});

describe("refunds and expiry", () => {
  async function paidOrder(paymentId) {
    const { order, payment } = (await onlineOrder()).body;
    await verify(t.student, order.order_id, checkoutResult(payment.razorpayOrderId, paymentId));
    return order.order_id;
  }

  it("refunds in full when the student cancels a paid order", async () => {
    const id = await paidOrder();
    const res = await api().post(`/api/orders/${id}/cancel`).set(bearer(t.student));
    expect(res.body.order.payment_status).toBe("REFUNDED");
    const [call] = await fakeCalls(c => c.path === "/v1/payments/pay_TEST123/refund");
    expect(call.body.amount).toBe(7400);
    const titles = (await api().get("/api/notifications").set(bearer(t.student))).body.notifications.map(n => n.title);
    expect(titles).toContain(`Refund started for order #${id}`);
  });

  it("refunds when the pharmacy rejects a paid order", async () => {
    const id = await paidOrder();
    const res = await setStatus(t.pharmacy, id, "CANCELLED");
    expect(res.body.order.payment_status).toBe("REFUNDED");
  });

  it("records a refund that Razorpay refused, without blocking the cancellation", async () => {
    const id = await paidOrder("pay_FAIL1");
    const res = await setStatus(t.pharmacy, id, "CANCELLED");
    expect(res.status).toBe(200);
    expect(res.body.order).toMatchObject({ status: "CANCELLED", payment_status: "REFUND_FAILED" });
  });

  it("cancels unpaid orders after 30 minutes and returns their stock", async () => {
    const before = await stockOf(1, 1);
    const { order } = (await onlineOrder()).body;
    expect(await stockOf(1, 1)).toBe(before - 2);
    await pool.query("UPDATE orders SET created_at=NOW()-interval '31 minutes' WHERE order_id=$1", [order.order_id]);

    expect((await api().get("/api/cron/expire-payments")).status).toBe(401);
    expect((await api().get("/api/cron/expire-payments").set("Authorization", "Bearer wrong")).status).toBe(401);
    const res = await api().get("/api/cron/expire-payments").set("Authorization", "Bearer cron_test_secret");
    expect(res.body.cancelled).toEqual([order.order_id]);
    expect(await stockOf(1, 1)).toBe(before);
    const o = await api().get(`/api/orders/${order.order_id}`).set(bearer(t.student));
    expect(o.body.order.status).toBe("CANCELLED");
    expect(o.body.history.at(-1).note).toBe("Not paid in time");
  });

  it("refunds a payment that arrives after the order expired", async () => {
    const { order, payment } = (await onlineOrder()).body;
    await pool.query("UPDATE orders SET created_at=NOW()-interval '31 minutes' WHERE order_id=$1", [order.order_id]);
    await api().get("/api/cron/expire-payments").set("Authorization", "Bearer cron_test_secret");
    // The student's slow UPI app finally reports success.
    await webhook({ event: "payment.captured", payload: { payment: { entity: { id: "pay_LATE", order_id: payment.razorpayOrderId } } } });
    const { rows } = await pool.query("SELECT status,payment_status FROM orders WHERE order_id=$1", [order.order_id]);
    expect(rows[0]).toEqual({ status: "CANCELLED", payment_status: "REFUNDED" });
  });

  it("leaves cash-on-delivery orders alone", async () => {
    const { order } = (await placeOrder(t.student, { pharmacyId: 1, items: [{ medicineId: 1, quantity: 1 }] })).body;
    await pool.query("UPDATE orders SET created_at=NOW()-interval '2 hours' WHERE order_id=$1", [order.order_id]);
    const res = await api().get("/api/cron/expire-payments").set("Authorization", "Bearer cron_test_secret");
    expect(res.body.cancelled).toEqual([]);
  });
});
