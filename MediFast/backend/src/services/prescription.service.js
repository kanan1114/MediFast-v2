import { query } from "../db.js";
import { config } from "../config.js";
import { badRequest, forbidden, notFound, conflict } from "../utils/httpError.js";

const PUBLIC_COLS = `pr.prescription_id,pr.user_id,pr.pharmacy_id,pr.original_name,pr.mime_type,pr.note,
  pr.reject_reason,pr.verification_status,pr.uploaded_at,pr.verified_at,pr.valid_until,
  (pr.valid_until IS NOT NULL AND pr.valid_until < NOW()) AS expired`;

// Staff only see prescriptions sent to their own pharmacy. Admins see everything.
const staffCanSee = (user, row) =>
  user.role === "ADMIN" || (user.role === "PHARMACY" && row.pharmacy_id === user.pharmacy_id);

export async function create(user, file, { pharmacyId, note }) {
  const ph = await query("SELECT 1 FROM pharmacies WHERE pharmacy_id=$1 AND is_active", [pharmacyId]);
  if (!ph.rows.length) throw badRequest("Choose the pharmacy that should review this prescription");
  const { rows } = await query(
    `INSERT INTO prescriptions AS pr (user_id,pharmacy_id,file_data,file_size,original_name,mime_type,note,verification_status)
     VALUES($1,$2,$3,$4,$5,$6,$7,'PENDING') RETURNING ${PUBLIC_COLS}`,
    [user.id, pharmacyId, file.buffer, file.size, file.originalname.slice(0, 255), file.mimetype, note ?? null]
  );
  return rows[0];
}

export async function listForStudent(userId) {
  const { rows } = await query(
    `SELECT ${PUBLIC_COLS},p.name AS pharmacy_name
     FROM prescriptions pr JOIN pharmacies p ON p.pharmacy_id=pr.pharmacy_id
     WHERE pr.user_id=$1 ORDER BY pr.uploaded_at DESC`,
    [userId]
  );
  return rows;
}

export async function reviewQueue(user, requestedPharmacyId) {
  const pharmacyId = user.role === "PHARMACY" ? user.pharmacy_id : requestedPharmacyId ?? null;
  if (user.role === "PHARMACY" && !pharmacyId) throw badRequest("No pharmacy is linked to this account");
  const { rows } = await query(
    `SELECT ${PUBLIC_COLS},u.name AS user_name,u.email
     FROM prescriptions pr JOIN users u ON u.user_id=pr.user_id
     WHERE ($1::int IS NULL OR pr.pharmacy_id=$1)
     ORDER BY (pr.verification_status='PENDING') DESC, pr.uploaded_at DESC`,
    [pharmacyId]
  );
  return rows;
}

// Returns the file's bytes and type if this user may see it.
export async function fileFor(user, id) {
  // Check access before loading the (possibly large) file bytes.
  const { rows } = await query("SELECT user_id,pharmacy_id FROM prescriptions WHERE prescription_id=$1", [id]);
  const row = rows[0];
  if (!row) throw notFound("Prescription not found");
  if (row.user_id !== user.id && !staffCanSee(user, row)) throw forbidden();
  const file = await query("SELECT file_data,mime_type FROM prescriptions WHERE prescription_id=$1", [id]);
  if (!file.rows[0].file_data) throw notFound("File missing");
  return { data: file.rows[0].file_data, mimeType: file.rows[0].mime_type || "application/octet-stream" };
}

export async function review(user, id, { verification_status, reject_reason }) {
  const current = await query("SELECT pharmacy_id,verification_status FROM prescriptions WHERE prescription_id=$1", [id]);
  const row = current.rows[0];
  // Another pharmacy's prescription answers exactly like a missing one, so its existence isn't leaked.
  if (!row || !staffCanSee(user, row)) throw notFound("Prescription not found");
  if (row.verification_status !== "PENDING" && user.role !== "ADMIN") {
    throw conflict("This prescription has already been reviewed");
  }
  const { rows } = await query(
    `UPDATE prescriptions AS pr
     SET verification_status=$1::varchar, verified_at=NOW(), verified_by=$2,
         valid_until=CASE WHEN $1::varchar='VERIFIED' THEN NOW() + make_interval(days => $5::int) ELSE NULL END,
         reject_reason=CASE WHEN $1::varchar='REJECTED' THEN $3::text ELSE NULL END
     WHERE prescription_id=$4 RETURNING ${PUBLIC_COLS}`,
    [verification_status, user.id, reject_reason ?? null, id, config.prescriptionValidDays]
  );
  return rows[0];
}
