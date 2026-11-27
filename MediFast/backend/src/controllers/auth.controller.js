import * as auth from "../services/auth.service.js";
import { REFRESH_COOKIE, refreshCookieOptions } from "../utils/token.js";

// The refresh token goes into an httpOnly cookie; only the short-lived access token is in the body.
function sendSession(res, status, { user, token, refreshToken }) {
  res.cookie(REFRESH_COOKIE, refreshToken, refreshCookieOptions());
  res.status(status).json({ success: true, user, token });
}

export async function register(req, res) {
  sendSession(res, 201, await auth.register(req.body));
}

export async function login(req, res) {
  sendSession(res, 200, await auth.login(req.body));
}

export async function refresh(req, res) {
  try {
    sendSession(res, 200, await auth.refreshSession(req.cookies?.[REFRESH_COOKIE]));
  } catch (err) {
    res.clearCookie(REFRESH_COOKIE, { ...refreshCookieOptions(), maxAge: undefined });
    throw err;
  }
}

export async function logout(req, res) {
  await auth.revokeSession(req.cookies?.[REFRESH_COOKIE]);
  res.clearCookie(REFRESH_COOKIE, { ...refreshCookieOptions(), maxAge: undefined });
  res.json({ success: true });
}

export async function me(req, res) {
  res.json({ success: true, user: await auth.getUser(req.user.id) });
}

export async function updateMe(req, res) {
  res.json({ success: true, user: await auth.updateProfile(req.user.id, req.body) });
}

export async function changePassword(req, res) {
  const session = await auth.changePassword(req.user.id, req.body);
  res.cookie(REFRESH_COOKIE, session.refreshToken, refreshCookieOptions());
  res.json({ success: true, message: "Password changed. Other devices have been signed out.", token: session.token });
}
