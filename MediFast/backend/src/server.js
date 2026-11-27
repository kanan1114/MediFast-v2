import { config } from "./config.js";
import { logger } from "./logger.js";
import { pool } from "./db.js";
import { createApp } from "./app.js";

const server = createApp().listen(config.port, () => {
  logger.info(`MediFast API running on http://localhost:${config.port}`);
});

// Finish in-flight requests and close database connections on Ctrl+C or a container stop.
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    logger.info(`${signal} received, shutting down`);
    server.close(() => pool.end().then(() => process.exit(0)));
    setTimeout(() => process.exit(1), 10000).unref();
  });
}
