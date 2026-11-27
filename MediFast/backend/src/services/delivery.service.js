import { query, withTransaction } from "../db.js";
import { notFound, conflict } from "../utils/httpError.js";
import { logStatus } from "./order.service.js";
import { publish, channels } from "./realtime.service.js";

const ORDER_COLS = `o.*,p.name AS pharmacy_name,p.location AS pharmacy_location,
  p.latitude AS pharmacy_lat,p.longitude AS pharmacy_lng,
  u.name AS customer_name,u.hostel,u.phone AS customer_phone,d.name AS delivery_partner_name`;
const ORDER_JOINS = `FROM orders o
  JOIN pharmacies p ON p.pharmacy_id=o.pharmacy_id
  JOIN users u ON u.user_id=o.user_id
  LEFT JOIN users d ON d.user_id=o.delivery_partner_id`;

// Three lists for the delivery dashboard:
//   mine      - orders this partner accepted and hasn't delivered yet (admins: every active delivery)
//   available - ready for pickup and not taken by anyone
//   upcoming  - still being prepared, so partners can plan ahead
export async function dashboard(user) {
  const isAdmin = user.role === "ADMIN";
  const [mine, available, upcoming] = await Promise.all([
    query(
      `SELECT ${ORDER_COLS} ${ORDER_JOINS}
       WHERE o.status IN ('ASSIGNED','PICKED_UP','OUT_FOR_DELIVERY')
         AND o.delivery_partner_id IS NOT NULL
         AND ($1::boolean OR o.delivery_partner_id=$2)
       ORDER BY o.updated_at ASC`,
      [isAdmin, user.id]
    ),
    query(`SELECT ${ORDER_COLS} ${ORDER_JOINS} WHERE o.status='ASSIGNED' AND o.delivery_partner_id IS NULL ORDER BY o.updated_at ASC`),
    query(`SELECT ${ORDER_COLS} ${ORDER_JOINS} WHERE o.status IN ('ACCEPTED','PREPARING') ORDER BY o.created_at ASC LIMIT 20`)
  ]);
  return { mine: mine.rows, available: available.rows, upcoming: upcoming.rows };
}

// The WHERE clause makes claiming atomic: if two partners accept at the same
// moment, only one UPDATE matches a row and the other gets a 409.
export function claim(user, orderId) {
  return withTransaction(async client => {
    const updated = await client.query(
      `UPDATE orders SET delivery_partner_id=$1,updated_at=NOW()
       WHERE order_id=$2 AND status='ASSIGNED' AND delivery_partner_id IS NULL
       RETURNING *`,
      [user.id, orderId]
    );
    if (!updated.rows.length) {
      const r = await client.query("SELECT delivery_partner_id FROM orders WHERE order_id=$1", [orderId]);
      if (!r.rows.length) throw notFound("Order not found");
      if (r.rows[0].delivery_partner_id) throw conflict("Another delivery partner already took this order");
      throw conflict("This order is not ready for pickup yet");
    }
    await logStatus(client, {
      orderId, from: "ASSIGNED", to: "ASSIGNED", userId: user.id,
      note: `Delivery partner ${user.name} accepted the delivery`
    });
    return updated.rows[0];
  });
}

// The assigned partner's phone reports where it is. Saved on the order and pushed
// live to whoever follows the order (the student, the pharmacy).
export async function updateLocation(user, orderId, { lat, lng }) {
  const { rows } = await query(
    `UPDATE orders SET partner_lat=$1,partner_lng=$2,partner_location_at=NOW()
     WHERE order_id=$3 AND delivery_partner_id=$4 AND status IN ('ASSIGNED','PICKED_UP','OUT_FOR_DELIVERY')
     RETURNING order_id,status,partner_location_at`,
    [lat, lng, orderId, user.id]
  );
  if (!rows.length) {
    const r = await query("SELECT delivery_partner_id FROM orders WHERE order_id=$1", [orderId]);
    if (!r.rows.length) throw notFound("Order not found");
    throw conflict("You can share your location only for an active delivery you accepted");
  }
  const at = rows[0].partner_location_at;
  await publish(channels.order(orderId), "location", { orderId: Number(orderId), lat, lng, at });
  return { lat, lng, at };
}
