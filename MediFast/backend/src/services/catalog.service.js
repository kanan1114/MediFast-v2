import { query } from "../db.js";
import { notFound } from "../utils/httpError.js";

export async function listCategories() {
  const { rows } = await query("SELECT category_id,name FROM categories ORDER BY name");
  return rows;
}

// Public catalogue. Each medicine comes with the fastest open pharmacy that has it in stock,
// which the UI uses for the one-click "Add" button.
export async function listMedicines({ search, category, page, limit }) {
  const { rows } = await query(
    `SELECT m.*, c.name AS category_name,
       COALESCE(SUM(i.quantity),0)::int AS total_stock,
       dp.pharmacy_id AS default_pharmacy_id,
       dp.name AS default_pharmacy_name,
       dp.price AS default_price,
       COUNT(*) OVER()::int AS total_count
     FROM medicines m
     LEFT JOIN categories c ON c.category_id=m.category_id
     LEFT JOIN inventory i ON i.medicine_id=m.medicine_id
     LEFT JOIN LATERAL (
       SELECT p.pharmacy_id,p.name,COALESCE(i2.price_override,m.price) AS price
       FROM inventory i2 JOIN pharmacies p ON p.pharmacy_id=i2.pharmacy_id
       WHERE i2.medicine_id=m.medicine_id AND i2.quantity>0 AND p.is_active AND p.is_open
       ORDER BY p.eta_min LIMIT 1
     ) dp ON true
     WHERE m.is_active
       AND ($1='' OR m.name ILIKE '%'||$1||'%' OR m.description ILIKE '%'||$1||'%')
       AND ($2='' OR c.name=$2)
     GROUP BY m.medicine_id,c.name,dp.pharmacy_id,dp.name,dp.price
     ORDER BY m.name
     LIMIT $3 OFFSET $4`,
    [search, category, limit, (page - 1) * limit]
  );
  const total = rows[0]?.total_count ?? 0;
  rows.forEach(r => delete r.total_count);
  return { medicines: rows, pagination: { page, limit, total, pages: Math.ceil(total / limit) } };
}

export async function getMedicine(id) {
  const medicine = await query(
    `SELECT m.*, c.name AS category_name
     FROM medicines m LEFT JOIN categories c ON c.category_id=m.category_id
     WHERE m.medicine_id=$1 AND m.is_active`,
    [id]
  );
  if (!medicine.rows.length) throw notFound("Medicine not found");

  const pharmacies = await query(
    `SELECT p.pharmacy_id,p.name,p.location,p.latitude,p.longitude,p.is_open,
            i.quantity,i.price_override,COALESCE(i.price_override,m.price) AS price,
            p.eta_min,p.eta_max,p.delivery_fee
     FROM inventory i
     JOIN pharmacies p ON p.pharmacy_id=i.pharmacy_id
     JOIN medicines m ON m.medicine_id=i.medicine_id
     WHERE i.medicine_id=$1 AND i.quantity>0 AND p.is_active
     ORDER BY p.eta_min`,
    [id]
  );
  return { medicine: medicine.rows[0], pharmacies: pharmacies.rows };
}
