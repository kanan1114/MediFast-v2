import crypto from "crypto";
import jwt from "jsonwebtoken";
import { config } from "../config.js";

// Short-lived access token. It only identifies the user; role and pharmacy are
// re-read from the database on each request (see middleware/auth.js).
export function createAccessToken(user) {
  return jwt.sign({ id: user.user_id, role: user.role }, config.jwtSecret, { expiresIn: config.jwtExpiresIn });
}

// Refresh tokens are random strings, not JWTs, so they can be revoked by deleting them.
export const newRefreshToken = () => crypto.randomBytes(48).toString("base64url");
export const hashToken = token => crypto.createHash("sha256").update(token).digest("hex");

export const REFRESH_COOKIE = "mf_refresh";

export function refreshCookieOptions() {
  return {
    httpOnly: true, // JavaScript in the page can't read it, so an XSS bug can't steal it
    secure: config.cookieSecure, // HTTPS only (in production)
    sameSite: "lax", // not sent with cross-site POSTs, which blocks CSRF on /auth/refresh
    path: "/api/auth", // only sent to the auth endpoints
    maxAge: config.refreshTokenDays * 24 * 60 * 60 * 1000
  };
}
