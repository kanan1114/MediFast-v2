import pg from "pg";
import { config } from "./config.js";

const { Pool } = pg;

// Return NUMERIC/DECIMAL columns as JS numbers instead of strings (prices here are small, so this is safe).
pg.types.setTypeParser(1700, v => (v === null ? null : Number(v)));

export const pool = new Pool({
  connectionString: config.databaseUrl,
  // Serverless: many small instances, each needs only a few connections.
  max: process.env.VERCEL ? 5 : 10,
  idleTimeoutMillis: process.env.VERCEL ? 5000 : 10000
});

// On Vercel, lets the platform close idle connections before an instance is frozen,
// so connections aren't leaked between invocations.
if (process.env.VERCEL) {
  const { attachDatabasePool } = await import("@vercel/functions");
  attachDatabasePool(pool);
}

export function query(text, params = []) {
  return pool.query(text, params);
}

// Runs fn(client) inside BEGIN/COMMIT and rolls back if it throws.
// Use the client it gives you for every query that must be part of the transaction.
export async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
