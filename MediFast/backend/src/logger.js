import pino from "pino";
import { config } from "./config.js";

// Structured JSON logs in production; readable, coloured logs in development.
const usePretty = !config.isProduction && !config.isTest;

export const logger = pino({
  level: config.logLevel,
  redact: ["req.headers.authorization", "req.headers.cookie"],
  ...(usePretty && { transport: { target: "pino-pretty", options: { translateTime: "HH:MM:ss", ignore: "pid,hostname" } } })
});
