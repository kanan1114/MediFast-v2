import { query, withTransaction } from "../db.js";
import { badRequest, conflict, notFound } from "../utils/httpError.js";
import { hashPassword, PUBLIC_USER_FIELDS, revokeAllSessions } from "./auth.service.js";
import { PHARMACY_FIELDS } from "./pharmacy.service.js";

// Picks only the fields that were actually sent, so a PATCH changes just those.
function pick(fields, allowed) {
  const keys = allowed.filter(k => fields[k] !== undefined);
  if (!keys.length) throw badRequest("Nothing to update");
  return { keys, values: keys.map(k => fields[k]) };
}

// "a=$1,b=$2" for UPDATE statements. Column names come from our own allow-lists, never from the client.
const setClause = keys => keys.map((k, i) => `${k}=$${i + 1}`).join(",");
const placeholders = n => Array.from({ length: n }, (_, i) => `$${i + 1}`).join(",");

async function assertPharmacyExists(id) {
  if (id == null) return;
  const r = await query("SELECT 1 FROM pharmacies WHERE pharmacy_id=$1", [id]);
  if (!r.rows.length) throw badRequest("That pharmacy doesn't exist");
}

/* ---------- Dashboard ---------- */

export async function stats() {
  const [counts, byStatus, recent, daily, top] = await Promise.all([
    query(`SELECT
      (SELECT COUNT(*) FROM users)::int AS users,
      (SELECT COUNT(*) FROM pharmacies WHERE is_active)::int AS pharmacies,
      (SELECT COUNT(*) FROM medicines WHERE is_active)::int AS medicines,
      (SELECT COUNT(*) FROM orders)::int AS orders,
      (SELECT COUNT(*) FROM prescriptions WHERE verification_status='PENDING')::int AS "pendingPrescriptions",
      (SELECT COALESCE(SUM(amount),0) FROM orders WHERE status<>'CANCELLED')::float AS revenue,
      (SELECT ROUND(AVG(EXTRACT(EPOCH FROM (d.created_at - p.created_at)) / 60))::int
         FROM order_status_log d JOIN order_status_log p ON p.order_id=d.order_id AND p.to_status='PLACED'
         WHERE d.to_status='DELIVERED') AS "avgDeliveryMinutes"`),
    query("SELECT status,COUNT(*)::int AS count FROM orders GROUP BY status"),
    query(`SELECT o.order_id,o.status,o.amount,o.created_at,u.name AS customer_name,p.name AS pharmacy_name
           FROM orders o JOIN users u ON u.user_id=o.user_id JOIN pharmacies p ON p.pharmacy_id=o.pharmacy_id
           ORDER BY o.created_at DESC LIMIT 8`),
    // Orders and revenue for each of the last 7 days, including days with none.
    query(`SELECT to_char(d,'YYYY-MM-DD') AS day,
             COUNT(o.order_id)::int AS orders,
             COALESCE(SUM(o.amount) FILTER (WHERE o.status<>'CANCELLED'),0)::float AS revenue
           FROM generate_series(CURRENT_DATE - 6, CURRENT_DATE, interval '1 day') d
           LEFT JOIN orders o ON o.created_at::date = d::date
           GROUP BY d ORDER BY d`),
    query(`SELECT m.name,SUM(oi.quantity)::int AS quantity
           FROM order_items oi JOIN orders o ON o.order_id=oi.order_id JOIN medicines m ON m.medicine_id=oi.medicine_id
           WHERE o.status<>'CANCELLED' GROUP BY m.name ORDER BY quantity DESC LIMIT 5`)
  ]);
  return { ...counts.rows[0], byStatus: byStatus.rows, recentOrders: recent.rows, daily: daily.rows, topMedicines: top.rows };
}

/* ---------- Users ---------- */

const USER_COLS = PUBLIC_USER_FIELDS.split(",").map(c => "u." + c).join(",");

export async function listUsers({ role, search }) {
  const { rows } = await query(
    `SELECT ${USER_COLS},p.name AS pharmacy_name
     FROM users u LEFT JOIN pharmacies p ON p.pharmacy_id=u.pharmacy_id
     WHERE ($1::text IS NULL OR u.role=$1)
       AND ($2='' OR u.name ILIKE '%'||$2||'%' OR u.email ILIKE '%'||$2||'%')
     ORDER BY u.created_at DESC`,
    [role ?? null, search]
  );
  return rows;
}

export async function createUser(data) {
  await assertPharmacyExists(data.pharmacy_id);
  const exists = await query("SELECT 1 FROM users WHERE email=$1", [data.email]);
  if (exists.rows.length) throw conflict("Email already registered");
  const { rows } = await query(
    `INSERT INTO users(name,email,phone,password_hash,hostel,role,pharmacy_id)
     VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING ${PUBLIC_USER_FIELDS}`,
    [data.name, data.email, data.phone ?? null, await hashPassword(data.password), data.hostel ?? null,
      data.role, data.role === "PHARMACY" ? data.pharmacy_id : null]
  );
  return rows[0];
}

export async function updateUser(admin, userId, data) {
  // Guard rails so an admin can't lock themselves out.
  if (userId === admin.id && (data.is_active === false || (data.role && data.role !== "ADMIN"))) {
    throw badRequest("You can't deactivate your own account or remove your own admin role");
  }
  const current = await query("SELECT role,pharmacy_id FROM users WHERE user_id=$1", [userId]);
  if (!current.rows.length) throw notFound("User not found");

  const role = data.role ?? current.rows[0].role;
  const pharmacyId = data.pharmacy_id !== undefined ? data.pharmacy_id : current.rows[0].pharmacy_id;
  if (role === "PHARMACY" && !pharmacyId) throw badRequest("Pharmacy staff must be linked to a pharmacy");
  await assertPharmacyExists(pharmacyId);

  // Only pharmacy staff keep a pharmacy link.
  const fields = { ...data, pharmacy_id: role === "PHARMACY" ? pharmacyId : null };
  const { keys, values } = pick(fields, ["name", "phone", "role", "pharmacy_id", "is_active"]);
  const { rows } = await query(
    `UPDATE users SET ${setClause(keys)} WHERE user_id=$${keys.length + 1} RETURNING ${PUBLIC_USER_FIELDS}`,
    [...values, userId]
  );
  // A deactivated user is signed out everywhere, not just refused on their next request.
  if (data.is_active === false) await revokeAllSessions(userId, "deactivated");
  return rows[0];
}

/* ---------- Pharmacies ---------- */

export async function listAllPharmacies() {
  const cols = PHARMACY_FIELDS.split(",").map(c => "p." + c).join(",");
  const { rows } = await query(
    `SELECT ${cols},
       (SELECT COUNT(*) FROM users u WHERE u.pharmacy_id=p.pharmacy_id)::int AS staff_count,
       (SELECT COUNT(*) FROM orders o WHERE o.pharmacy_id=p.pharmacy_id)::int AS order_count
     FROM pharmacies p ORDER BY p.name`
  );
  return rows;
}

const PHARMACY_EDITABLE = ["name", "location", "latitude", "longitude", "eta_min", "eta_max", "delivery_fee", "is_open", "is_active"];

export function createPharmacy(data) {
  const { keys, values } = pick(data, PHARMACY_EDITABLE);
  return withTransaction(async client => {
    const { rows } = await client.query(
      `INSERT INTO pharmacies(${keys.join(",")}) VALUES(${placeholders(keys.length)}) RETURNING ${PHARMACY_FIELDS}`,
      values
    );
    // A stock row (quantity 0) for every medicine, so the new pharmacy's staff can stock up.
    await client.query(
      "INSERT INTO inventory(pharmacy_id,medicine_id,quantity) SELECT $1,medicine_id,0 FROM medicines",
      [rows[0].pharmacy_id]
    );
    return rows[0];
  });
}

export async function updatePharmacy(id, data) {
  const current = await query("SELECT eta_min,eta_max FROM pharmacies WHERE pharmacy_id=$1", [id]);
  if (!current.rows.length) throw notFound("Pharmacy not found");
  if ((data.eta_min ?? current.rows[0].eta_min) > (data.eta_max ?? current.rows[0].eta_max)) {
    throw badRequest("Minimum ETA can't be more than maximum ETA");
  }
  const { keys, values } = pick(data, PHARMACY_EDITABLE);
  const { rows } = await query(
    `UPDATE pharmacies SET ${setClause(keys)} WHERE pharmacy_id=$${keys.length + 1} RETURNING ${PHARMACY_FIELDS}`,
    [...values, id]
  );
  return rows[0];
}

/* ---------- Medicines ---------- */

export async function listAllMedicines() {
  const { rows } = await query(
    `SELECT m.*,c.name AS category_name,COALESCE(SUM(i.quantity),0)::int AS total_stock
     FROM medicines m LEFT JOIN categories c ON c.category_id=m.category_id
     LEFT JOIN inventory i ON i.medicine_id=m.medicine_id
     GROUP BY m.medicine_id,c.name ORDER BY m.name`
  );
  return rows;
}

const MEDICINE_EDITABLE = ["name", "price", "category_id", "description", "requires_prescription", "is_active"];

async function assertCategoryExists(id) {
  if (id === undefined) return;
  const r = await query("SELECT 1 FROM categories WHERE category_id=$1", [id]);
  if (!r.rows.length) throw badRequest("That category doesn't exist");
}

export async function createMedicine(data) {
  await assertCategoryExists(data.category_id);
  const { keys, values } = pick(data, MEDICINE_EDITABLE);
  return withTransaction(async client => {
    const { rows } = await client.query(
      `INSERT INTO medicines(${keys.join(",")}) VALUES(${placeholders(keys.length)}) RETURNING *`,
      values
    );
    // Every pharmacy gets a stock row (quantity 0) for the new medicine.
    await client.query(
      "INSERT INTO inventory(pharmacy_id,medicine_id,quantity) SELECT pharmacy_id,$1,0 FROM pharmacies",
      [rows[0].medicine_id]
    );
    return rows[0];
  });
}

export async function updateMedicine(id, data) {
  await assertCategoryExists(data.category_id);
  const { keys, values } = pick(data, MEDICINE_EDITABLE);
  const { rows } = await query(
    `UPDATE medicines SET ${setClause(keys)} WHERE medicine_id=$${keys.length + 1} RETURNING *`,
    [...values, id]
  );
  if (!rows.length) throw notFound("Medicine not found");
  return rows[0];
}
