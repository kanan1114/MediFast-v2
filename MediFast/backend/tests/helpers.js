import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import request from "supertest";
import { createApp } from "../src/app.js";
import { pool } from "../src/db.js";

export const app = createApp();
export const api = () => request(app);

const seedSql = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../scripts/seed.sql"), "utf8");

// Puts the database back to the demo data. Call in beforeAll/beforeEach so tests don't depend on each other.
export async function resetDb() {
  await pool.query(`TRUNCATE notifications, refresh_tokens, order_status_log, order_items, orders, prescriptions, inventory,
    medicines, categories, users, pharmacies RESTART IDENTITY CASCADE`);
  await pool.query(seedSql);
}

export async function login(name) {
  const res = await api().post("/api/auth/login").send({ email: `${name}@medifast.local`, password: "Password@123" });
  if (res.status !== 200) throw new Error(`login ${name} failed: ${res.status} ${res.body.message}`);
  return res.body.token;
}

// Logs in every demo account. Returns { student, pharmacy, pharmacy2, delivery, delivery2, admin }.
export async function loginAll() {
  const names = ["student", "pharmacy", "pharmacy2", "delivery", "delivery2", "admin"];
  const tokens = await Promise.all(names.map(login));
  return Object.fromEntries(names.map((n, i) => [n, tokens[i]]));
}

export const bearer = token => ({ Authorization: `Bearer ${token}` });

// Small helpers for the common calls.
export const placeOrder = (token, body) =>
  api().post("/api/orders").set(bearer(token)).send({ address: "Hostel A, Room 1", ...body });
export const setStatus = (token, id, status) =>
  api().patch(`/api/orders/${id}/status`).set(bearer(token)).send({ status });
export const stockOf = async (pharmacyId, medicineId) =>
  (await pool.query("SELECT quantity FROM inventory WHERE pharmacy_id=$1 AND medicine_id=$2", [pharmacyId, medicineId])).rows[0].quantity;

export const PDF = Buffer.from("%PDF-1.4\n% test file\n");

export async function uploadRx(token, pharmacyId, { file = PDF, name = "rx.pdf", type = "application/pdf" } = {}) {
  const req = api().post("/api/prescriptions").set(bearer(token)).attach("prescription", file, { filename: name, contentType: type });
  if (pharmacyId !== undefined) req.field("pharmacyId", String(pharmacyId));
  return req;
}

export { pool };

// What the app sent to the fake external services (see fakeServices.js).
const FAKE = "http://127.0.0.1:4599";
export const resetFake = () => fetch(`${FAKE}/__reset`);
export async function fakeCalls(match = () => true, { min = 1, timeout = 2000 } = {}) {
  // Background sends happen just after the response, so wait briefly for them.
  const until = Date.now() + timeout;
  for (;;) {
    const calls = (await (await fetch(`${FAKE}/__log`)).json()).filter(match);
    if (calls.length >= min || Date.now() > until) return calls;
    await new Promise(r => setTimeout(r, 50));
  }
}
export const pusherEvents = calls => calls.filter(c => c.path.endsWith("/events")).map(c => ({ ...c.body, data: JSON.parse(c.body.data) }));
