import { query } from "../db.js";
import { notFound, badRequest } from "../utils/httpError.js";

export const PHARMACY_FIELDS = "pharmacy_id,name,location,latitude,longitude,eta_min,eta_max,delivery_fee,is_open,is_active";

// Pharmacy staff always act on their own pharmacy; admins say which one with ?pharmacyId=.
export function resolvePharmacyId(user, requestedId) {
  const id = user.role === "PHARMACY" ? user.pharmacy_id : requestedId;
  if (!id) throw badRequest(user.role === "PHARMACY" ? "No pharmacy is linked to this account" : "Choose a pharmacy");
  return id;
}

export async function listPharmacies() {
  const { rows } = await query(`SELECT ${PHARMACY_FIELDS} FROM pharmacies WHERE is_active ORDER BY eta_min`);
  return rows;
}

export async function getPharmacy(id) {
  const { rows } = await query(`SELECT ${PHARMACY_FIELDS} FROM pharmacies WHERE pharmacy_id=$1`, [id]);
  if (!rows.length) throw notFound("Pharmacy not found");
  return rows[0];
}

export async function listPharmacyOrders(pharmacyId) {
  const { rows } = await query(
    `SELECT o.*, u.name AS customer_name, u.hostel, pr.verification_status AS prescription_status,
            p.name AS pharmacy_name, d.name AS delivery_partner_name,
            COALESCE(json_agg(json_build_object(
              'medicine_id',m.medicine_id,'name',m.name,'quantity',oi.quantity
            )) FILTER (WHERE m.medicine_id IS NOT NULL),'[]') AS items
     FROM orders o
     JOIN users u ON u.user_id=o.user_id
     JOIN pharmacies p ON p.pharmacy_id=o.pharmacy_id
     LEFT JOIN prescriptions pr ON pr.prescription_id=o.prescription_id
     LEFT JOIN users d ON d.user_id=o.delivery_partner_id
     LEFT JOIN order_items oi ON oi.order_id=o.order_id
     LEFT JOIN medicines m ON m.medicine_id=oi.medicine_id
     WHERE o.pharmacy_id=$1
     GROUP BY o.order_id,u.name,u.hostel,p.name,pr.verification_status,d.name
     ORDER BY o.created_at DESC`,
    [pharmacyId]
  );
  return rows;
}

export async function listInventory(pharmacyId) {
  const { rows } = await query(
    `SELECT i.inventory_id,m.medicine_id,m.name,m.price,m.requires_prescription,
            i.quantity,i.price_override
     FROM inventory i JOIN medicines m ON m.medicine_id=i.medicine_id
     WHERE i.pharmacy_id=$1 AND m.is_active ORDER BY m.name`,
    [pharmacyId]
  );
  return rows;
}

export async function updateInventory(user, inventoryId, { quantity, price_override }) {
  // Pharmacy staff can only touch their own rows; for admins pharmacyId is null (any row).
  const pharmacyId = user.role === "PHARMACY" ? user.pharmacy_id : null;
  const { rows } = await query(
    `UPDATE inventory SET quantity=COALESCE($1,quantity),
       price_override=CASE WHEN $5::boolean THEN $2 ELSE price_override END
     WHERE inventory_id=$3 AND ($4::int IS NULL OR pharmacy_id=$4) RETURNING *`,
    [quantity ?? null, price_override ?? null, inventoryId, pharmacyId, price_override !== undefined]
  );
  if (!rows.length) throw notFound("Inventory item not found");
  return rows[0];
}

export async function setOpen(pharmacyId, isOpen) {
  const { rows } = await query(
    `UPDATE pharmacies SET is_open=$1 WHERE pharmacy_id=$2 RETURNING ${PHARMACY_FIELDS}`,
    [isOpen, pharmacyId]
  );
  if (!rows.length) throw notFound("Pharmacy not found");
  return rows[0];
}
