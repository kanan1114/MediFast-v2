import jwt from "jsonwebtoken";
import { config } from "../config.js";
import { query } from "../db.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { unauthorized, forbidden } from "../utils/httpError.js";

// Verifies the JWT, then loads the user from the database on every request.
// That one extra query means a deactivated account or a changed role takes
// effect immediately, instead of when the 7-day token expires.
export const authenticate = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) throw unauthorized("Authentication required");

  let payload;
  try {
    payload = jwt.verify(header.slice(7), config.jwtSecret);
  } catch {
    throw unauthorized("Invalid or expired token");
  }

  const { rows } = await query(
    "SELECT user_id,name,email,role,pharmacy_id,is_active FROM users WHERE user_id=$1",
    [payload.id]
  );
  const user = rows[0];
  if (!user || !user.is_active) throw unauthorized("This account is no longer active");

  req.user = { id: user.user_id, name: user.name, email: user.email, role: user.role, pharmacy_id: user.pharmacy_id };
  next();
});

export function authorize(...roles) {
  const check = (req, res, next) => (roles.includes(req.user.role) ? next() : next(forbidden()));
  check.roles = roles; // read by docs/openapi.js
  return check;
}
