import { query, withTransaction } from "../db.js";
import { badRequest, forbidden, notFound, conflict } from "../utils/httpError.js";
import { withinServiceArea } from "./maps.service.js";
import { config } from "../config.js";

// The order state machine: which status can follow which.
export const TRANSITIONS = {
  PLACED: ["ACCEPTED", "CANCELLED"],
  ACCEPTED: ["PREPARING", "CANCELLED"],
  PREPARING: ["ASSIGNED", "CANCELLED"],
  ASSIGNED: ["PICKED_UP"],
  PICKED_UP: ["OUT_FOR_DELIVERY"],
  OUT_FOR_DELIVERY: ["DELIVERED"]
};
// Which role is allowed to move an order into each status.
export const ROLE_TARGETS = {
  PHARMACY: ["ACCEPTED", "PREPARING", "ASSIGNED", "CANCELLED"],
  DELIVERY: ["PICKED_UP", "OUT_FOR_DELIVERY", "DELIVERED"],
  ADMIN: ["ACCEPTED", "PREPARING", "ASSIGNED", "PICKED_UP", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"]
};

// Records one status change. Always called with the transaction's client,
// so the log and the change are saved together or not at all.
export function logStatus(client, { orderId, from = null, to, userId = null, note = null }) {
  return client.query(
    `INSERT INTO order_status_log(order_id,from_status,to_status,changed_by,note) VALUES($1,$2,$3,$4,$5)`,
    [orderId, from, to, userId, note]
  );
}

export function restoreStock(client, orderId) {
  return client.query(
    `UPDATE inventory i SET quantity = i.quantity + oi.quantity
     FROM order_items oi JOIN orders o ON o.order_id=oi.order_id
     WHERE oi.order_id=$1 AND i.pharmacy_id=o.pharmacy_id AND i.medicine_id=oi.medicine_id`,
    [orderId]
  );
}

export async function placeOrder(userId, { pharmacyId, address, prescriptionId, items, deliveryLat, deliveryLng, paymentMethod = "COD" }) {
  if (paymentMethod === "ONLINE" && !config.razorpay) throw badRequest("Online payment is not available. Choose pay on delivery.");
  const hasPin = deliveryLat !== undefined;
  if (hasPin && !withinServiceArea({ lat: deliveryLat, lng: deliveryLng })) {
    throw badRequest("That delivery point is outside the area we deliver to");
  }
  // Merge duplicate lines, and sort by id so concurrent orders lock rows in the same order (no deadlocks).
  const merged = new Map();
  for (const it of items) merged.set(it.medicineId, (merged.get(it.medicineId) || 0) + it.quantity);
  const lines = [...merged.entries()].sort((a, b) => a[0] - b[0]);
  if (lines.some(([, q]) => q > 20)) throw badRequest("You can order at most 20 of one item");

  return withTransaction(async client => {
    const ph = await client.query("SELECT is_open,is_active,delivery_fee FROM pharmacies WHERE pharmacy_id=$1", [pharmacyId]);
    const pharmacy = ph.rows[0];
    if (!pharmacy || !pharmacy.is_active) throw notFound("Pharmacy not found");
    if (!pharmacy.is_open) throw conflict("This pharmacy is currently closed");

    let subtotal = 0;
    let needsPrescription = false;
    const priced = [];
    for (const [medicineId, quantity] of lines) {
      // FOR UPDATE locks the stock row so two simultaneous orders can't oversell.
      const r = await client.query(
        `SELECT m.name,m.requires_prescription,i.quantity,COALESCE(i.price_override,m.price) AS price
         FROM medicines m JOIN inventory i ON i.medicine_id=m.medicine_id
         WHERE m.medicine_id=$1 AND i.pharmacy_id=$2 AND m.is_active
         FOR UPDATE OF i`,
        [medicineId, pharmacyId]
      );
      const row = r.rows[0];
      if (!row) throw conflict("An item in your cart is not sold by this pharmacy");
      if (row.quantity < quantity) throw conflict(`Only ${row.quantity} of ${row.name} left at this pharmacy`);
      if (row.requires_prescription) needsPrescription = true;
      subtotal += row.price * quantity;
      priced.push({ medicineId, quantity, price: row.price });
    }

    let usedPrescription = null;
    if (needsPrescription) {
      if (!prescriptionId) throw badRequest("Your cart has prescription medicines. Please select a verified prescription");
      const pr = await client.query(
        `SELECT prescription_id,verification_status,pharmacy_id,valid_until < NOW() AS expired
         FROM prescriptions WHERE prescription_id=$1 AND user_id=$2`,
        [prescriptionId, userId]
      );
      const rx = pr.rows[0];
      if (!rx) throw badRequest("Prescription not found");
      if (rx.verification_status !== "VERIFIED") throw badRequest("Your prescription has not been verified yet");
      if (rx.pharmacy_id !== pharmacyId) throw badRequest("This prescription was verified by a different pharmacy");
      if (rx.expired) throw badRequest("This prescription has expired. Please upload a new one");
      usedPrescription = rx.prescription_id;
    }

    // The server decides the price. Whatever the client showed was only a preview.
    subtotal = Math.round(subtotal * 100) / 100;
    const amount = subtotal + pharmacy.delivery_fee;
    const order = (await client.query(
      `INSERT INTO orders(user_id,pharmacy_id,status,subtotal,delivery_fee,amount,address,prescription_id,
                          delivery_lat,delivery_lng,payment_method,payment_status)
       VALUES($1,$2,'PLACED',$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [userId, pharmacyId, subtotal, pharmacy.delivery_fee, amount, address, usedPrescription,
        hasPin ? deliveryLat : null, hasPin ? deliveryLng : null,
        paymentMethod, paymentMethod === "ONLINE" ? "PENDING" : "NOT_REQUIRED"]
    )).rows[0];

    for (const l of priced) {
      await client.query(
        "INSERT INTO order_items(order_id,medicine_id,quantity,unit_price) VALUES($1,$2,$3,$4)",
        [order.order_id, l.medicineId, l.quantity, l.price]
      );
      await client.query(
        "UPDATE inventory SET quantity=quantity-$1 WHERE pharmacy_id=$2 AND medicine_id=$3",
        [l.quantity, pharmacyId, l.medicineId]
      );
    }
    await logStatus(client, { orderId: order.order_id, to: "PLACED", userId });
    return order;
  });
}

export async function listStudentOrders(userId) {
  const { rows } = await query(
    `SELECT o.order_id,o.status,o.subtotal,o.delivery_fee,o.amount,o.address,o.created_at,
            o.payment_method,o.payment_status,p.name AS pharmacy_name,
     COALESCE(json_agg(json_build_object(
       'medicine_id',m.medicine_id,'name',m.name,'quantity',oi.quantity,'unit_price',oi.unit_price
     )) FILTER (WHERE m.medicine_id IS NOT NULL),'[]') AS items
     FROM orders o
     JOIN pharmacies p ON p.pharmacy_id=o.pharmacy_id
     LEFT JOIN order_items oi ON oi.order_id=o.order_id
     LEFT JOIN medicines m ON m.medicine_id=oi.medicine_id
     WHERE o.user_id=$1
     GROUP BY o.order_id,p.name
     ORDER BY o.created_at DESC`,
    [userId]
  );
  return rows;
}

export async function getStudentOrder(userId, orderId) {
  const { rows } = await query(
    `SELECT o.*,p.name AS pharmacy_name,p.location AS pharmacy_location,
            p.latitude,p.longitude,d.name AS delivery_partner_name,d.phone AS delivery_partner_phone
     FROM orders o JOIN pharmacies p ON p.pharmacy_id=o.pharmacy_id
     LEFT JOIN users d ON d.user_id=o.delivery_partner_id
     WHERE o.order_id=$1 AND o.user_id=$2`,
    [orderId, userId]
  );
  if (!rows.length) throw notFound("Order not found");
  const order = rows[0];
  // The partner's position is shared only while they are actually bringing the order.
  if (!["PICKED_UP", "OUT_FOR_DELIVERY"].includes(order.status)) {
    order.partner_lat = order.partner_lng = order.partner_location_at = null;
  }

  const [items, history] = await Promise.all([
    query(
      `SELECT oi.*,m.name FROM order_items oi JOIN medicines m ON m.medicine_id=oi.medicine_id
       WHERE oi.order_id=$1 ORDER BY oi.order_item_id`,
      [orderId]
    ),
    query(
      `SELECT from_status,to_status,note,created_at FROM order_status_log
       WHERE order_id=$1 ORDER BY created_at,log_id`,
      [orderId]
    )
  ]);
  return { order, items: items.rows, history: history.rows };
}

// Students can cancel only before the pharmacy accepts.
export function cancelByStudent(userId, orderId) {
  return withTransaction(async client => {
    const r = await client.query("SELECT status FROM orders WHERE order_id=$1 AND user_id=$2 FOR UPDATE", [orderId, userId]);
    if (!r.rows.length) throw notFound("Order not found");
    if (r.rows[0].status !== "PLACED") throw conflict("This order can no longer be cancelled");
    const updated = await client.query(
      "UPDATE orders SET status='CANCELLED',updated_at=NOW() WHERE order_id=$1 RETURNING *",
      [orderId]
    );
    await restoreStock(client, orderId);
    await logStatus(client, { orderId, from: "PLACED", to: "CANCELLED", userId, note: "Cancelled by student" });
    return updated.rows[0];
  });
}

export function changeStatus(user, orderId, { status: target, note }) {
  if (!ROLE_TARGETS[user.role]?.includes(target)) throw forbidden("You cannot set this status");

  return withTransaction(async client => {
    const r = await client.query(
      "SELECT status,pharmacy_id,delivery_partner_id,payment_method,payment_status FROM orders WHERE order_id=$1 FOR UPDATE",
      [orderId]
    );
    const order = r.rows[0];
    if (!order) throw notFound("Order not found");

    if (user.role === "PHARMACY" && order.pharmacy_id !== user.pharmacy_id) {
      throw forbidden("This order belongs to another pharmacy");
    }
    // A delivery partner must claim an order first, and only they can move it after that.
    if (user.role === "DELIVERY" && order.delivery_partner_id !== user.id) {
      throw forbidden(order.delivery_partner_id
        ? "This order is assigned to another delivery partner"
        : "Accept this delivery before updating it");
    }
    if (!(TRANSITIONS[order.status] || []).includes(target)) {
      throw conflict(`Cannot move an order from ${order.status} to ${target}`);
    }
    // An online order is prepared only once the money has actually arrived.
    if (target === "ACCEPTED" && order.payment_method === "ONLINE" && order.payment_status !== "PAID") {
      throw conflict("Waiting for the student's online payment");
    }

    const updated = await client.query(
      "UPDATE orders SET status=$1,updated_at=NOW() WHERE order_id=$2 RETURNING *",
      [target, orderId]
    );
    if (target === "CANCELLED") await restoreStock(client, orderId);
    await logStatus(client, { orderId, from: order.status, to: target, userId: user.id, note: note || null });
    return { ...updated.rows[0], previous_status: order.status };
  });
}
