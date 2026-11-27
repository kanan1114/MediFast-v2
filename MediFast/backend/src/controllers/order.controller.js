import * as orders from "../services/order.service.js";
import * as delivery from "../services/delivery.service.js";
import * as payments from "../services/payment.service.js";
import * as events from "../services/events.service.js";
import { logger } from "../logger.js";

// Controllers fire events and call payment services only after the database transaction has committed.

export async function place(req, res) {
  const order = await orders.placeOrder(req.user.id, req.body);
  await events.orderPlaced(order.order_id);
  let payment = null;
  let paymentError = null;
  if (order.payment_method === "ONLINE") {
    // The order exists either way; if the gateway is down the student can retry from the order page.
    try { payment = await payments.startPayment(req.user, order.order_id); }
    catch (err) { paymentError = err.message; }
  }
  res.status(201).json({ success: true, order, payment, paymentError });
}

export async function listMine(req, res) {
  await expireQuietly();
  res.json({ success: true, orders: await orders.listStudentOrders(req.user.id) });
}

export async function getMine(req, res) {
  res.json({ success: true, ...(await orders.getStudentOrder(req.user.id, req.params.id)) });
}

// Refunds a paid order after it has been cancelled, and tells the student.
async function refundIfPaid(order) {
  if (order.payment_status !== "PAID") return order.payment_status;
  const result = await payments.refund(order.order_id);
  await events.refundProcessed(order.order_id, result);
  return result;
}

export async function cancel(req, res) {
  const order = await orders.cancelByStudent(req.user.id, req.params.id);
  await events.orderStatusChanged(order.order_id, { from: "PLACED", to: "CANCELLED", byRole: "STUDENT" });
  order.payment_status = await refundIfPaid(order);
  res.json({ success: true, order });
}

export async function changeStatus(req, res) {
  const { previous_status, ...order } = await orders.changeStatus(req.user, req.params.id, req.body);
  await events.orderStatusChanged(order.order_id, { from: previous_status, to: order.status, byRole: req.user.role });
  if (order.status === "CANCELLED") order.payment_status = await refundIfPaid(order);
  res.json({ success: true, order });
}

/* Payments */

export async function pay(req, res) {
  res.json({ success: true, payment: await payments.startPayment(req.user, req.params.id) });
}

export async function verifyPayment(req, res) {
  const result = await payments.verifyCheckout(req.user, req.params.id, req.body);
  if (result.order) await events.paymentReceived(result.order.order_id);
  res.json({ success: true, paid: true });
}

// Razorpay calls this directly. req.body is the raw request bytes (see app.js).
export async function razorpayWebhook(req, res) {
  const result = await payments.handleWebhook(req.body, req.headers["x-razorpay-signature"]);
  if (result.orderId) await events.paymentReceived(result.orderId);
  res.json({ success: true });
}

// Vercel Cron (or any scheduler) calls this with "Authorization: Bearer <CRON_SECRET>".
export async function expirePayments(req, res) {
  res.json({ success: true, cancelled: await payments.expireUnpaid() });
}

async function expireQuietly() {
  try { await payments.expireUnpaid(); } catch (err) { logger.warn({ err: err.message }, "Expiring unpaid orders failed"); }
}
export { expireQuietly };

/* Delivery */

export async function deliveryDashboard(req, res) {
  res.json({ success: true, ...(await delivery.dashboard(req.user)) });
}

export async function shareLocation(req, res) {
  res.json({ success: true, location: await delivery.updateLocation(req.user, req.params.id, req.body) });
}

export async function claim(req, res) {
  const order = await delivery.claim(req.user, req.params.id);
  await events.orderClaimed(order.order_id);
  res.json({ success: true, order });
}
