import { rateLimit, ipKeyGenerator } from "express-rate-limit";
import jwt from "jsonwebtoken";
import { config } from "../config.js";

const reply = message => ({ success: false, message });

// Slows down password guessing on login and account spam on register. Keyed by IP on purpose.
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: config.authRateLimit,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: reply("Too many attempts. Please wait 15 minutes and try again.")
});

// Signed-in requests are counted per user, anonymous ones per IP address.
// On a campus, a whole hostel often shares one public IP (college Wi-Fi), so a
// per-IP limit would make students block each other. The token is verified,
// so a made-up token can't be used to dodge the limit.
function userOrIp(req) {
  const header = req.headers.authorization;
  if (header?.startsWith("Bearer ")) {
    try { return `user:${jwt.verify(header.slice(7), config.jwtSecret).id}`; } catch { /* fall through to IP */ }
  }
  return `ip:${ipKeyGenerator(req.ip)}`;
}

export const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: config.apiRateLimit,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: userOrIp,
  skip: () => config.isTest,
  message: reply("Too many requests. Slow down a little.")
});
