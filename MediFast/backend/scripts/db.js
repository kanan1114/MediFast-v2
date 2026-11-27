// Database helper that works the same on Windows, macOS and Linux (no psql needed).
//
//   npm run db:setup    create the database if missing, run migrations, seed demo data if empty
//   npm run db:migrate  apply new migrations only
//   npm run db:seed     load demo data (only into an empty database)
//   npm run db:reset    DELETE EVERYTHING, then migrate and seed again (refuses in production)
//   node scripts/db.js deploy   migrate, then seed only if empty (used by the Vercel build)
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
import pg from "pg";
import bcrypt from "bcryptjs";
import { runner } from "node-pg-migrate";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: path.join(root, ".env"), quiet: true });

// Migrations need a direct connection: connection poolers (like Neon's "-pooler" host)
// don't support the session locks migrations use. Neon on Vercel provides both URLs.
const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL || process.env.POSTGRES_URL;
if (!url && process.argv[2] === "deploy") {
  // First Vercel deploy, before a database is connected: build the site anyway.
  console.warn("\n⚠  No database connected yet (DATABASE_URL is not set), so migrations were skipped.");
  console.warn("   In Vercel: Storage → Create Database → Neon, connect it to this project, then redeploy.\n");
  process.exit(0);
}
if (!url) {
  console.error("DATABASE_URL is not set. Copy backend/.env.example to backend/.env and fill it in.");
  process.exit(1);
}

async function withClient(connectionString, fn) {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try { return await fn(client); } finally { await client.end(); }
}

async function canConnect() {
  try { await withClient(url, c => c.query("SELECT 1")); return true; } catch { return false; }
}

async function createDatabaseIfMissing() {
  // Hosted databases (Neon, Supabase...) already exist and usually forbid CREATE DATABASE.
  if (await canConnect()) return console.log("Database is reachable");
  const target = new URL(url);
  const name = decodeURIComponent(target.pathname.slice(1));
  if (!/^[A-Za-z0-9_]+$/.test(name)) throw new Error(`Unsupported database name "${name}"`);
  // Connect to the built-in "postgres" database to check for (and create) ours.
  const admin = new URL(url);
  admin.pathname = "/postgres";
  await withClient(admin.toString(), async c => {
    const { rows } = await c.query("SELECT 1 FROM pg_database WHERE datname=$1", [name]);
    if (rows.length) return console.log(`Database "${name}" exists`);
    await c.query(`CREATE DATABASE "${name}"`);
    console.log(`Created database "${name}"`);
  });
}

async function migrate() {
  const applied = await runner({
    databaseUrl: url,
    dir: path.join(root, "migrations"),
    direction: "up",
    migrationsTable: "pgmigrations",
    log: () => {}
  });
  console.log(applied.length ? `Applied migrations: ${applied.map(m => m.name).join(", ")}` : "Migrations up to date");
}

async function seed({ force = false } = {}) {
  await withClient(url, async c => {
    const { rows } = await c.query("SELECT COUNT(*)::int AS n FROM users");
    if (rows[0].n > 0 && !force) return console.log("Database already has data, skipping seed (use db:reset for a clean start)");
    await c.query(fs.readFileSync(path.join(root, "scripts", "seed.sql"), "utf8"));
    console.log("Seeded demo data. All demo accounts use the password Password@123");
    // On a public deployment everyone knows the demo password, so let the admin's be replaced.
    if (process.env.ADMIN_PASSWORD) {
      if (process.env.ADMIN_PASSWORD.length < 8) throw new Error("ADMIN_PASSWORD must be at least 8 characters");
      const hash = await bcrypt.hash(process.env.ADMIN_PASSWORD, 10);
      await c.query("UPDATE users SET password_hash=$1 WHERE email='admin@medifast.local'", [hash]);
      console.log("Admin password set from ADMIN_PASSWORD");
    }
  });
}

async function reset() {
  if (process.env.NODE_ENV === "production") throw new Error("db:reset is disabled in production");
  await withClient(url, c => c.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;"));
  console.log("Dropped all tables");
  await migrate();
  await seed({ force: true });
}

const commands = {
  setup: async () => { await createDatabaseIfMissing(); await migrate(); await seed(); },
  deploy: async () => { await migrate(); await seed(); },
  migrate,
  seed: () => seed(),
  reset
};

const cmd = process.argv[2];
if (!commands[cmd]) {
  console.error(`Usage: node scripts/db.js <${Object.keys(commands).join("|")}>`);
  process.exit(1);
}
commands[cmd]().catch(err => {
  console.error(err.code === "ECONNREFUSED"
    ? "Can't connect to PostgreSQL. Is it running, and is DATABASE_URL in backend/.env correct?"
    : `Database ${cmd} failed: ${err.message}`);
  process.exit(1);
});
