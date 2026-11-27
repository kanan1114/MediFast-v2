import bcrypt from "bcryptjs";
import { query } from "../db.js";
import { config } from "../config.js";
import { createAccessToken, newRefreshToken, hashToken } from "../utils/token.js";
import { unauthorized, conflict, notFound, badRequest } from "../utils/httpError.js";

export const PUBLIC_USER_FIELDS = "user_id,name,email,phone,hostel,role,pharmacy_id,is_active,created_at";
const BCRYPT_ROUNDS = 10;

export const hashPassword = pw => bcrypt.hash(pw, BCRYPT_ROUNDS);

export async function register({ name, email, phone, password, hostel }) {
  const existing = await query("SELECT 1 FROM users WHERE email=$1", [email]);
  if (existing.rows.length) throw conflict("Email already registered");

  // Public sign-up always creates a STUDENT. Staff accounts are created by an admin.
  const { rows } = await query(
    `INSERT INTO users (name,email,phone,password_hash,hostel,role)
     VALUES ($1,$2,$3,$4,$5,'STUDENT') RETURNING ${PUBLIC_USER_FIELDS}`,
    [name, email, phone ?? null, await hashPassword(password), hostel ?? null]
  );
  return { user: rows[0], ...(await issueSession(rows[0])) };
}

export async function login({ email, password }) {
  const { rows } = await query(`SELECT ${PUBLIC_USER_FIELDS},password_hash FROM users WHERE email=$1`, [email]);
  const user = rows[0];
  // Same message for "no such email" and "wrong password", so emails can't be probed.
  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    throw unauthorized("Invalid email or password");
  }
  if (!user.is_active) throw unauthorized("This account has been deactivated. Contact an admin.");
  delete user.password_hash;
  return { user, ...(await issueSession(user)) };
}

export async function getUser(userId) {
  const { rows } = await query(`SELECT ${PUBLIC_USER_FIELDS} FROM users WHERE user_id=$1`, [userId]);
  if (!rows.length) throw notFound("User not found");
  return rows[0];
}

export async function updateProfile(userId, { name, phone, hostel }) {
  const { rows } = await query(
    `UPDATE users SET name=COALESCE($1,name),phone=COALESCE($2,phone),hostel=COALESCE($3,hostel)
     WHERE user_id=$4 RETURNING ${PUBLIC_USER_FIELDS}`,
    [name ?? null, phone ?? null, hostel ?? null, userId]
  );
  return rows[0];
}

// Changing the password signs out every other device: all sessions are revoked
// and a fresh one is issued for the device that made the change.
export async function changePassword(userId, { currentPassword, newPassword }) {
  const { rows } = await query(`SELECT ${PUBLIC_USER_FIELDS},password_hash FROM users WHERE user_id=$1`, [userId]);
  if (!rows.length || !(await bcrypt.compare(currentPassword, rows[0].password_hash))) {
    throw badRequest("Your current password is incorrect");
  }
  await query("UPDATE users SET password_hash=$1 WHERE user_id=$2", [await hashPassword(newPassword), userId]);
  await revokeAllSessions(userId, "password");
  return issueSession(rows[0]);
}

/* ---------- Sessions (refresh tokens) ---------- */

// Creates a session: a short-lived access token plus a refresh token stored (hashed) in the database.
export async function issueSession(user, client = { query }) {
  const refreshToken = newRefreshToken();
  await client.query(
    `INSERT INTO refresh_tokens(user_id,token_hash,expires_at)
     VALUES($1,$2,NOW() + make_interval(days => $3::int))`,
    [user.user_id, hashToken(refreshToken), config.refreshTokenDays]
  );
  return { token: createAccessToken(user), refreshToken };
}

// Swaps a refresh token for a new session (rotation). Each refresh token works once.
// If an already-used token shows up again, someone may have copied it, so every
// session of that user is revoked and they must log in again.
export async function refreshSession(rawToken) {
  if (!rawToken) throw unauthorized("Not signed in");
  const { rows } = await query(
    `SELECT t.token_id,t.revoked_at,t.revoked_reason,t.expires_at < NOW() AS expired,u.${PUBLIC_USER_FIELDS.split(",").join(",u.")}
     FROM refresh_tokens t JOIN users u ON u.user_id=t.user_id
     WHERE t.token_hash=$1`,
    [hashToken(rawToken)]
  );
  const row = rows[0];
  if (!row) throw unauthorized("Session not found. Please log in again.");
  if (row.revoked_at) {
    // A token that was already swapped for a new one is being used again: it was probably copied.
    if (row.revoked_reason === "rotated") await revokeAllSessions(row.user_id, "reuse");
    throw unauthorized("Your session has ended. Please log in again.");
  }
  if (row.expired) throw unauthorized("Your session expired. Please log in again.");
  if (!row.is_active) throw unauthorized("This account has been deactivated. Contact an admin.");

  // Revoke-and-replace only succeeds once, even if two tabs refresh at the same moment.
  const revoked = await query(
    "UPDATE refresh_tokens SET revoked_at=NOW(),revoked_reason='rotated' WHERE token_id=$1 AND revoked_at IS NULL RETURNING token_id",
    [row.token_id]
  );
  if (!revoked.rows.length) throw unauthorized("Session already refreshed. Please try again.");

  const user = Object.fromEntries(PUBLIC_USER_FIELDS.split(",").map(k => [k, row[k]]));
  return { user, ...(await issueSession(user)) };
}

export async function revokeSession(rawToken) {
  if (!rawToken) return;
  await query(
    "UPDATE refresh_tokens SET revoked_at=NOW(),revoked_reason='logout' WHERE token_hash=$1 AND revoked_at IS NULL",
    [hashToken(rawToken)]
  );
}

export async function revokeAllSessions(userId, reason) {
  await query(
    "UPDATE refresh_tokens SET revoked_at=NOW(),revoked_reason=$2 WHERE user_id=$1 AND revoked_at IS NULL",
    [userId, reason]
  );
}
