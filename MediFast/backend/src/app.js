// Builds the Express app without starting it, so tests can use it directly.
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import pinoHttp from "pino-http";
import crypto from "crypto";
import { config } from "./config.js";
import { logger } from "./logger.js";
import { apiLimiter } from "./middleware/rateLimit.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import routes from "./routes/index.js";
import { buildOpenApi, docsPage, docsInit } from "./docs/openapi.js";
import { asyncHandler } from "./utils/asyncHandler.js";
import { razorpayWebhook } from "./controllers/order.controller.js";

export function createApp() {
  const app = express();

  // Behind a reverse proxy (Render, Railway, nginx) this makes rate limiting see the real client IP.
  app.set("trust proxy", 1);
  app.disable("x-powered-by");

  app.use(helmet());
  // credentials: true lets the browser send the refresh cookie when the app and API are on different origins.
  app.use(cors({ origin: config.clientUrls, credentials: true }));
  app.use(cookieParser());
  // Each request gets an id that appears in every log line about it (and in the X-Request-Id header).
  app.use(pinoHttp({
    logger,
    genReqId: (req, res) => {
      const id = req.headers["x-request-id"] || crypto.randomUUID();
      res.setHeader("X-Request-Id", id);
      return id;
    },
    autoLogging: { ignore: req => req.url === "/api/health" },
    // One short line per request: 4xx as warnings, 5xx as errors.
    customLogLevel: (req, res, err) => (err || res.statusCode >= 500 ? "error" : res.statusCode >= 400 ? "warn" : "info"),
    customSuccessMessage: (req, res, ms) => `${req.method} ${req.url} ${res.statusCode} ${Math.round(ms)}ms`,
    customErrorMessage: (req, res) => `${req.method} ${req.url} ${res.statusCode}`,
    serializers: { req: () => undefined, res: () => undefined, responseTime: () => undefined }
  }));
  // Razorpay signs the exact bytes it sends, so its webhook needs the raw body, before JSON parsing.
  app.post("/api/payments/razorpay/webhook", express.raw({ type: "application/json", limit: "200kb" }), asyncHandler(razorpayWebhook));
  app.use(express.json({ limit: "100kb" }));

  // Interactive API documentation. The spec is generated once, from the routes themselves.
  let spec;
  app.get("/api/openapi.json", (req, res) => res.json((spec ??= buildOpenApi())));
  app.get("/api/docs", (req, res) => {
    // This page loads Swagger UI from jsDelivr, so it gets its own, slightly wider, CSP.
    res.set("Content-Security-Policy", "default-src 'self'; script-src 'self' https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; img-src 'self' data: https:; connect-src 'self'");
    res.type("html").send(docsPage);
  });
  app.get("/api/docs/init.js", (req, res) => res.type("application/javascript").send(docsInit));

  app.use("/api", apiLimiter, routes);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
