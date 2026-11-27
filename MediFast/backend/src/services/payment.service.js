// Online payments with Razorpay (https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/).
//
// Flow:
//   1. The student places an ONLINE order. We create a matching Razorpay order (amount in paise).
//   2. The browser opens Razorpay Checkout. On success it gets payment id + signature.
//   3. The browser sends those to us. We check the signature with our secret
//      (HMAC-SHA256 of "order_id|payment_id"). A browser can't fake a valid one.
//   4. As a backup, Razorpay also calls our webhook, signed with the webhook secret,
//      so a payment still counts if the student closes the tab mid-way.
// Cancelling a paid order refunds it. Unpaid orders expire and release their stock.
import crypto from "crypto";
import { config } from "../config.js";
import { query, withTransaction } from "../db.js";
import { logger } from "../logger.js";
import { badRequest, conflict, notFound, HttpError } from "../utils/httpError.js";
import { logStatus, restoreStock } from "./order.service.js";

export const isEnabled = () => Boolean(config.razorpay);

async function razorpay(method, path, body) {
  const { keyId, keySecret, apiUrl } = config.razorpay;
  const res = await fetch(`${apiUrl}${path}`, {
    method,
    headers: {
      Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}`,
      "Content-Type": "application/json"
    },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(10000)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error?.description || `Razorpay answered ${res.status}`);
  return data;
}

// Constant-time comparison, so the check doesn't leak how many characters matched.
function sameHex(a, b) {
  const x = Buffer.from(String(a), "utf8");
  const y = Buffer.from(String(b), "utf8");
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
const hmac = (secret, data) => crypto.createHmac("sha256", secret).update(data).digest("hex");

const toPaise = rupees => Math.round(Number(rupees) * 100);

// What the browser needs to open Razorpay Checkout for this order.
function checkoutParams(order, user) {
  return {
    keyId: config.razorpay.keyId,
    razorpayOrderId: order.razorpay_order_id,
    amount: toPaise(order.amount),
    currency: "INR",
    name: "MediFast",
    description: `Order #${order.order_id}`,
    prefill: { name: user.name, email: user.email, contact: user.phone || undefined }
  };
}

// Creates (or reuses) the Razorpay order for one of our orders and returns checkout params.
export async function startPayment(user, orderId) {
  if (!isEnabled()) throw badRequest("Online payment is not available");
  const { rows } = await query(
    `SELECT o.*,u.name,u.email,u.phone FROM orders o JOIN users u ON u.user_id=o.user_id
     WHERE o.order_id=$1 AND o.user_id=$2`,
    [orderId, user.id]
  );
  const order = rows[0];
  if (!order) throw notFound("Order not found");
  if (order.payment_method !== "ONLINE") throw badRequest("This order is cash on delivery");
  if (order.payment_status === "PAID") throw conflict("This order is already paid");
  if (order.status !== "PLACED") throw conflict("This order can no longer be paid");

  if (!order.razorpay_order_id) {
    let rp;
    try {
      rp = await razorpay("POST", "/v1/orders", {
        amount: toPaise(order.amount),
        currency: "INR",
        receipt: `medifast_${order.order_id}`,
        notes: { medifast_order_id: String(order.order_id) }
      });
    } catch (err) {
      logger.error({ err: err.message }, "Could not create Razorpay order");
      throw new HttpError(502, "The payment service didn't respond. Try again in a moment.");
    }
    await query("UPDATE orders SET razorpay_order_id=$1,payment_status='PENDING' WHERE order_id=$2", [rp.id, order.order_id]);
    order.razorpay_order_id = rp.id;
  }
  return checkoutParams(order, order);
}

// Marks an order paid exactly once. If it was cancelled in the meantime (for example it
// expired while the student's UPI app was slow), the money is refunded straight away.
async function markPaid(razorpayOrderId, paymentId) {
  const { rows } = await query(
    `UPDATE orders SET payment_status='PAID',razorpay_payment_id=$2,paid_at=NOW()
     WHERE razorpay_order_id=$1 AND payment_status IN ('PENDING','FAILED')
     RETURNING *`,
    [razorpayOrderId, paymentId]
  );
  const order = rows[0];
  if (order?.status === "CANCELLED") await refund(order.order_id);
  return order || null;
}

// Step 3: the browser reports a successful payment. Returns the updated order, or null if it was already paid.
export async function verifyCheckout(user, orderId, { razorpay_order_id, razorpay_payment_id, razorpay_signature }) {
  if (!isEnabled()) throw badRequest("Online payment is not available");
  const { rows } = await query(
    "SELECT razorpay_order_id,payment_status FROM orders WHERE order_id=$1 AND user_id=$2",
    [orderId, user.id]
  );
  if (!rows.length) throw notFound("Order not found");
  if (rows[0].razorpay_order_id !== razorpay_order_id) throw badRequest("This payment is for a different order");

  const expected = hmac(config.razorpay.keySecret, `${razorpay_order_id}|${razorpay_payment_id}`);
  if (!sameHex(expected, razorpay_signature)) throw badRequest("Payment could not be verified");

  if (rows[0].payment_status === "PAID") return { alreadyPaid: true };
  return { order: await markPaid(razorpay_order_id, razorpay_payment_id) };
}

// Step 4: Razorpay's server tells us about a payment. `rawBody` must be the exact bytes received.
export async function handleWebhook(rawBody, signature) {
  const secret = config.razorpay?.webhookSecret;
  if (!secret) throw new HttpError(404, "Webhook not configured");
  if (!signature || !sameHex(hmac(secret, rawBody), signature)) throw badRequest("Invalid webhook signature");

  const event = JSON.parse(rawBody.toString("utf8"));
  const payment = event.payload?.payment?.entity;
  if (!payment?.order_id) return { handled: false };

  if (event.event === "payment.captured" || event.event === "order.paid") {
    const order = await markPaid(payment.order_id, payment.id);
    return { handled: true, orderId: order?.order_id ?? null };
  }
  if (event.event === "payment.failed") {
    const { rows } = await query(
      "UPDATE orders SET payment_status='FAILED' WHERE razorpay_order_id=$1 AND payment_status='PENDING' RETURNING order_id",
      [payment.order_id]
    );
    return { handled: true, orderId: rows[0]?.order_id ?? null };
  }
  return { handled: false };
}

// Refunds a paid order in full. Never throws: a failed refund is recorded as REFUND_FAILED
// for an admin to follow up, rather than blocking the cancellation.
export async function refund(orderId) {
  const { rows } = await query(
    "SELECT razorpay_payment_id,amount,payment_status FROM orders WHERE order_id=$1",
    [orderId]
  );
  const order = rows[0];
  if (!order || order.payment_status !== "PAID" || !isEnabled()) return null;
  try {
    const r = await razorpay("POST", `/v1/payments/${order.razorpay_payment_id}/refund`, {
      amount: toPaise(order.amount),
      notes: { medifast_order_id: String(orderId) }
    });
    await query("UPDATE orders SET payment_status='REFUNDED',razorpay_refund_id=$1 WHERE order_id=$2", [r.id, orderId]);
    return "REFUNDED";
  } catch (err) {
    logger.error({ err: err.message, orderId }, "Refund failed");
    await query("UPDATE orders SET payment_status='REFUND_FAILED' WHERE order_id=$1", [orderId]);
    return "REFUND_FAILED";
  }
}

// Cancels online orders that were never paid, so their stock goes back on the shelf.
// Cheap thanks to a partial index; called by the cron job and before order lists load.
export async function expireUnpaid() {
  return withTransaction(async client => {
    const { rows } = await client.query(
      `SELECT order_id FROM orders
       WHERE payment_method='ONLINE' AND payment_status IN ('PENDING','FAILED') AND status='PLACED'
         AND created_at < NOW() - make_interval(mins => $1::int)
       FOR UPDATE SKIP LOCKED`,
      [config.paymentTimeoutMinutes]
    );
    for (const { order_id } of rows) {
      await client.query("UPDATE orders SET status='CANCELLED',updated_at=NOW() WHERE order_id=$1", [order_id]);
      await restoreStock(client, order_id);
      await logStatus(client, { orderId: order_id, from: "PLACED", to: "CANCELLED", note: "Not paid in time" });
    }
    return rows.map(r => r.order_id);
  });
}
