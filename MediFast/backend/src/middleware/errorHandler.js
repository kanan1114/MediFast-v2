import { logger } from "../logger.js";

export function notFoundHandler(req, res) {
  res.status(404).json({ success: false, message: `No route for ${req.method} ${req.originalUrl}` });
}

// Turns any thrown error into a JSON response. Internal errors are logged but never shown to the client.
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  let status = err.status || err.statusCode || 500;
  let message = err.message;

  if (err.type === "entity.parse.failed") { status = 400; message = "Request body is not valid JSON"; }
  // Postgres error codes for problems the client caused.
  if (err.code === "23505") { status = 409; message = "That record already exists"; }
  if (err.code === "23503") { status = 409; message = "This refers to a record that doesn't exist or is still in use"; }
  if (err.code === "22P02") { status = 400; message = "Invalid value in request"; }

  if (status >= 500) {
    (req.log || logger).error({ err }, "Unhandled error");
    message = "Something went wrong on our side";
  }
  res.status(status).json({ success: false, message, ...(err.details && status < 500 && { errors: err.details }) });
}
