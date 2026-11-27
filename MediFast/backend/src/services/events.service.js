// What happens after something changes: in-app notifications, live updates and emails.
//
// Services call these functions after their database transaction has committed.
// Live updates are sent first, so they still go out even if saving a notification fails.
// Notifications are saved before the response is sent (fast, and the client may
// read them straight away). Pusher events and emails are sent in the background
// with waitUntil, so a slow email provider never slows down the request, and
// nothing in here can make the original request fail.
import { waitUntil } from "@vercel/functions";
import { query } from "../db.js";
import { logger } from "../logger.js";
import * as notifications from "./notification.service.js";
import { publish, channels } from "./realtime.service.js";
import { sendEmail } from "./email.service.js";

function background(promise) {
  const safe = promise.catch(err => logger.warn({ err: err.message }, "Background task failed"));
  waitUntil(safe); // on Vercel, keeps the function alive until this finishes; elsewhere a no-op
  return safe;
}

async function safely(fn) {
  try { await fn(); } catch (err) { logger.error({ err }, "Event handling failed"); }
}

async function staffOf(pharmacyId) {
  const { rows } = await query(
    "SELECT user_id FROM users WHERE role='PHARMACY' AND pharmacy_id=$1 AND is_active",
    [pharmacyId]
  );
  return rows.map(r => r.user_id);
}

async function orderInfo(orderId) {
  const { rows } = await query(
    `SELECT o.order_id,o.user_id,o.pharmacy_id,o.status,o.delivery_partner_id,o.amount,
            u.email,u.name AS student_name,p.name AS pharmacy_name,d.name AS partner_name
     FROM orders o JOIN users u ON u.user_id=o.user_id JOIN pharmacies p ON p.pharmacy_id=o.pharmacy_id
     LEFT JOIN users d ON d.user_id=o.delivery_partner_id WHERE o.order_id=$1`,
    [orderId]
  );
  return rows[0];
}

// Saves notifications, then (in the background) pings each person's channel and sends emails.
async function notify(userIds, message, { emails = [] } = {}) {
  const created = await notifications.create(userIds, message);
  background(Promise.all([
    ...created.map(n => publish(channels.user(n.user_id), "notification", { id: n.notification_id, title: message.title })),
    ...emails.map(to => sendEmail({ to, ...message }))
  ]));
}

const STUDENT_MESSAGES = {
  ACCEPTED: o => ({ title: `Order #${o.order_id} accepted`, body: `${o.pharmacy_name} has your order and will start packing it.` }),
  ASSIGNED: o => ({ title: `Order #${o.order_id} is packed`, body: "It's waiting for a delivery partner." }),
  PICKED_UP: o => ({ title: `Order #${o.order_id} picked up`, body: `${o.partner_name || "Your delivery partner"} has collected it.` }),
  OUT_FOR_DELIVERY: o => ({ title: `Order #${o.order_id} is on the way`, body: `${o.partner_name || "Your delivery partner"} is heading to you.`, email: true }),
  DELIVERED: o => ({ title: `Order #${o.order_id} delivered`, body: "Get well soon!", email: true }),
  CANCELLED: o => ({ title: `Order #${o.order_id} was cancelled`, body: `${o.pharmacy_name} couldn't fulfil it. Any stock was released and any online payment refunded.`, email: true })
};

export function orderPlaced(orderId) {
  return safely(async () => {
    const o = await orderInfo(orderId);
    background(publish([channels.pharmacy(o.pharmacy_id), channels.order(o.order_id)], "order", { orderId: o.order_id, status: o.status }));
    await notify(await staffOf(o.pharmacy_id), { title: `New order #${o.order_id}`, body: `${o.student_name}, ₹${o.amount}`, link: "/pharmacy" });
  });
}

export function orderStatusChanged(orderId, { from, to, byRole }) {
  return safely(async () => {
    const o = await orderInfo(orderId);
    const live = [channels.order(o.order_id), channels.pharmacy(o.pharmacy_id), channels.user(o.user_id)];
    if (to === "ASSIGNED" || from === "ASSIGNED") live.push(channels.delivery());
    background(publish(live, "order", { orderId: o.order_id, status: to }));

    if (to === "CANCELLED" && byRole === "STUDENT") {
      await notify(await staffOf(o.pharmacy_id), { title: `Order #${o.order_id} cancelled by the student`, link: "/pharmacy" });
      return;
    }
    const make = STUDENT_MESSAGES[to];
    if (!make) return;
    const { email, ...msg } = make(o);
    await notify(o.user_id, { ...msg, link: `/orders/${o.order_id}` }, { emails: email ? [o.email] : [] });
  });
}

export function orderClaimed(orderId) {
  return safely(async () => {
    const o = await orderInfo(orderId);
    background(publish([channels.order(o.order_id), channels.delivery(), channels.pharmacy(o.pharmacy_id)], "order", { orderId: o.order_id, status: o.status }));
    await notify(o.user_id, { title: `${o.partner_name} will deliver order #${o.order_id}`, body: "They're on their way to the pharmacy.", link: `/orders/${o.order_id}` });
  });
}

export function prescriptionUploaded(rx) {
  return safely(async () => {
    background(publish(channels.pharmacy(rx.pharmacy_id), "prescription", { id: rx.prescription_id }));
    await notify(await staffOf(rx.pharmacy_id), { title: "New prescription to review", body: rx.original_name, link: "/pharmacy" });
  });
}

export function prescriptionReviewed(rx) {
  return safely(async () => {
    const { rows } = await query("SELECT email FROM users WHERE user_id=$1", [rx.user_id]);
    const message = rx.verification_status === "VERIFIED"
      ? { title: "Prescription verified", body: "You can now order prescription medicines from this pharmacy for the next 30 days." }
      : { title: "Prescription rejected", body: `Reason: ${rx.reject_reason}` };
    background(publish(channels.user(rx.user_id), "prescription", { id: rx.prescription_id, status: rx.verification_status }));
    await notify(rx.user_id, { ...message, link: "/prescription" }, { emails: [rows[0]?.email] });
  });
}

export function paymentReceived(orderId) {
  return safely(async () => {
    const o = await orderInfo(orderId);
    if (o.status === "CANCELLED") return; // refunded automatically, nothing to prepare
    background(publish([channels.order(o.order_id), channels.pharmacy(o.pharmacy_id)], "payment", { orderId: o.order_id, status: "PAID" }));
    await notify(await staffOf(o.pharmacy_id), { title: `Order #${o.order_id} paid online`, body: "You can accept it now.", link: "/pharmacy" });
    await notify(o.user_id, { title: `Payment received for order #${o.order_id}`, body: `₹${o.amount} paid. The pharmacy will accept it shortly.`, link: `/orders/${o.order_id}` });
  });
}

export function refundProcessed(orderId, result) {
  return safely(async () => {
    const o = await orderInfo(orderId);
    const message = result === "REFUNDED"
      ? { title: `Refund started for order #${o.order_id}`, body: `₹${o.amount} is on its way back to you. Banks usually take 5–7 working days.` }
      : { title: `Refund for order #${o.order_id} is delayed`, body: "We couldn't start the refund automatically. Our team will process it and keep you posted." };
    await notify(o.user_id, { ...message, link: `/orders/${o.order_id}` }, { emails: [o.email] });
  });
}
