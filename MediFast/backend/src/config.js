import dotenv from "dotenv";

dotenv.config({ quiet: true });

const env = process.env.NODE_ENV || "development";

// Fail fast: a missing secret should stop the server, not surface later as a confusing 500.
// Vercel's Neon integration names the variable POSTGRES_URL in some setups.
process.env.DATABASE_URL ||= process.env.POSTGRES_URL || "";
const REQUIRED = ["DATABASE_URL", "JWT_SECRET"];
const missing = REQUIRED.filter(k => !process.env[k]);
if (missing.length) {
  console.error(`Missing required environment variables: ${missing.join(", ")}. Copy .env.example to .env and fill them in.`);
  process.exit(1);
}
if (env === "production" && process.env.JWT_SECRET.length < 32) {
  console.error("JWT_SECRET must be at least 32 characters in production.");
  process.exit(1);
}

export const config = {
  env,
  isTest: env === "test",
  isProduction: env === "production",
  port: Number(process.env.PORT) || 5000,
  databaseUrl: process.env.DATABASE_URL,
  jwtSecret: process.env.JWT_SECRET,
  // Access tokens are short-lived and kept only in browser memory.
  // The long-lived refresh token sits in an httpOnly cookie that JavaScript can't read.
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "15m",
  refreshTokenDays: Number(process.env.REFRESH_TOKEN_DAYS) || 30,
  // Send the login cookie over HTTPS only. On by default in production; set
  // COOKIE_SECURE=false when serving over plain http (e.g. Docker on a LAN address).
  cookieSecure: process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === "true" : env === "production",
  // Comma-separated list, e.g. "http://localhost:5173,https://medifast.example.com"
  clientUrls: (process.env.CLIENT_URL || "http://localhost:5173").split(",").map(s => s.trim()),
  logLevel: process.env.LOG_LEVEL || (env === "test" ? "silent" : "info"),
  // How long a verified prescription can be used for ordering.
  prescriptionValidDays: Number(process.env.PRESCRIPTION_VALID_DAYS) || 30,
  // Login/register attempts allowed per IP in 15 minutes.
  authRateLimit: Number(process.env.AUTH_RATE_LIMIT) || 20,
  // Requests per minute per signed-in user (or per IP for visitors who aren't signed in).
  apiRateLimit: Number(process.env.API_RATE_LIMIT) || 300,
  // Public address of the app, used for links in emails.
  // On Vercel, VERCEL_PROJECT_PRODUCTION_URL is set automatically (e.g. medifast.vercel.app).
  appUrl: (process.env.APP_URL
    || (process.env.VERCEL_PROJECT_PRODUCTION_URL && `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`)
    || process.env.CLIENT_URL || "http://localhost:5173").split(",")[0].trim(),

  // Maps (OpenStreetMap services, no key needed). The defaults are the free public servers;
  // point these at your own Photon/OSRM for heavy use.
  maps: {
    searchUrl: process.env.MAPS_SEARCH_URL || "https://photon.komoot.io",
    routeUrl: process.env.MAPS_ROUTE_URL || "https://router.project-osrm.org",
    // Centre of the service area. Searches are biased towards it and deliveries must be near it.
    campus: { lat: Number(process.env.CAMPUS_LAT) || 30.3564, lng: Number(process.env.CAMPUS_LNG) || 76.3647 },
    maxDeliveryKm: Number(process.env.MAX_DELIVERY_KM) || 15
  },

  // Optional integrations. Each one switches on only when its keys are set.
  pusher: process.env.PUSHER_APP_ID && process.env.PUSHER_KEY && process.env.PUSHER_SECRET
    ? {
        appId: process.env.PUSHER_APP_ID,
        key: process.env.PUSHER_KEY,
        secret: process.env.PUSHER_SECRET,
        cluster: process.env.PUSHER_CLUSTER || "ap2",
        // Only for tests or a self-hosted Pusher-compatible server.
        host: process.env.PUSHER_HOST || undefined,
        port: process.env.PUSHER_PORT || undefined,
        useTLS: process.env.PUSHER_USE_TLS !== "false",
        // Where browsers connect, if not Pusher's own servers (e.g. a self-hosted Soketi).
        wsHost: process.env.PUSHER_WS_HOST || undefined,
        wsPort: process.env.PUSHER_WS_PORT ? Number(process.env.PUSHER_WS_PORT) : undefined
      }
    : null,
  // Razorpay (test mode keys start with rzp_test_). The webhook secret is optional but recommended.
  razorpay: process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET
    ? {
        keyId: process.env.RAZORPAY_KEY_ID,
        keySecret: process.env.RAZORPAY_KEY_SECRET,
        webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || null,
        apiUrl: process.env.RAZORPAY_API_URL || "https://api.razorpay.com"
      }
    : null,
  // Unpaid online orders are cancelled after this many minutes, releasing their stock.
  paymentTimeoutMinutes: Number(process.env.PAYMENT_TIMEOUT_MINUTES) || 30,
  // Vercel Cron sends this as a Bearer token; anything else calling the cron endpoint is refused.
  cronSecret: process.env.CRON_SECRET || null,
  email: process.env.RESEND_API_KEY
    ? {
        apiKey: process.env.RESEND_API_KEY,
        from: process.env.EMAIL_FROM || "MediFast <onboarding@resend.dev>",
        apiUrl: process.env.RESEND_API_URL || "https://api.resend.com"
      }
    : null
};
