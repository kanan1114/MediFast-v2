import { describe, it, expect, beforeEach } from "vitest";
import { api, resetDb, loginAll, bearer, placeOrder, pool } from "./helpers.js";

let t;
beforeEach(async () => {
  await resetDb();
  t = await loginAll();
});

const as = token => ({
  get: url => api().get(url).set(bearer(token)),
  post: (url, body) => api().post(url).set(bearer(token)).send(body),
  patch: (url, body) => api().patch(url).set(bearer(token)).send(body)
});

describe("access", () => {
  it.each(["student", "pharmacy", "delivery"])("refuses %s", async who => {
    for (const url of ["/api/admin/stats", "/api/admin/users", "/api/admin/pharmacies", "/api/admin/medicines"]) {
      expect((await as(t[who]).get(url)).status).toBe(403);
    }
  });
});

describe("stats", () => {
  it("returns counts, a 7-day series and top medicines", async () => {
    await placeOrder(t.student, { pharmacyId: 1, items: [{ medicineId: 1, quantity: 2 }] });
    const res = await as(t.admin).get("/api/admin/stats");
    expect(res.status).toBe(200);
    expect(res.body.stats).toMatchObject({ orders: 1, revenue: 74, pharmacies: 3 });
    expect(res.body.stats.daily).toHaveLength(7);
    expect(res.body.stats.topMedicines[0]).toEqual({ name: "Dolo 650", quantity: 2 });
  });
});

describe("users", () => {
  it("creates pharmacy staff, who can then log in to their pharmacy", async () => {
    const res = await as(t.admin).post("/api/admin/users", {
      name: "City Pharmacist", email: "city@medifast.local", password: "Password@123", role: "PHARMACY", pharmacy_id: 3
    });
    expect(res.status).toBe(201);
    const login = await api().post("/api/auth/login").send({ email: "city@medifast.local", password: "Password@123" });
    const inv = await api().get("/api/pharmacies/dashboard/inventory").set(bearer(login.body.token));
    expect(inv.status).toBe(200);
    expect(inv.body.inventory.length).toBeGreaterThan(0);
  });

  it("requires a pharmacy for pharmacy staff and rejects duplicate emails", async () => {
    const noPh = await as(t.admin).post("/api/admin/users", { name: "X Y", email: "x@y.co", password: "Password@123", role: "PHARMACY" });
    expect(noPh.status).toBe(400);
    const dup = await as(t.admin).post("/api/admin/users", { name: "X Y", email: "student@medifast.local", password: "Password@123", role: "DELIVERY" });
    expect(dup.status).toBe(409);
  });

  it("filters by role", async () => {
    const res = await as(t.admin).get("/api/admin/users?role=DELIVERY");
    expect(res.body.users.map(u => u.email).sort()).toEqual(["delivery2@medifast.local", "delivery@medifast.local"]);
  });

  it("deactivates a user, which logs them out at once", async () => {
    const id = (await pool.query("SELECT user_id FROM users WHERE email='delivery@medifast.local'")).rows[0].user_id;
    expect((await as(t.admin).patch(`/api/admin/users/${id}`, { is_active: false })).status).toBe(200);
    expect((await as(t.delivery).get("/api/delivery/orders")).status).toBe(401);
  });

  it("won't let an admin lock themselves out", async () => {
    const id = (await pool.query("SELECT user_id FROM users WHERE email='admin@medifast.local'")).rows[0].user_id;
    expect((await as(t.admin).patch(`/api/admin/users/${id}`, { is_active: false })).status).toBe(400);
    expect((await as(t.admin).patch(`/api/admin/users/${id}`, { role: "STUDENT" })).status).toBe(400);
  });
});

describe("pharmacies", () => {
  it("creates a pharmacy with an empty stock row for every medicine", async () => {
    const res = await as(t.admin).post("/api/admin/pharmacies", {
      name: "Night Pharmacy", location: "Hostel Road", eta_min: 5, eta_max: 12, delivery_fee: 25, latitude: 30.35, longitude: 76.36
    });
    expect(res.status).toBe(201);
    const id = res.body.pharmacy.pharmacy_id;
    const { rows } = await pool.query("SELECT COUNT(*)::int AS n FROM inventory WHERE pharmacy_id=$1 AND quantity=0", [id]);
    const meds = await pool.query("SELECT COUNT(*)::int AS n FROM medicines");
    expect(rows[0].n).toBe(meds.rows[0].n);
  });

  it("checks that min ETA <= max ETA, also on partial updates", async () => {
    const bad = await as(t.admin).post("/api/admin/pharmacies", { name: "X X", location: "Y Y", eta_min: 20, eta_max: 10, delivery_fee: 5 });
    expect(bad.status).toBe(400);
    const patch = await as(t.admin).patch("/api/admin/pharmacies/1", { eta_min: 50 }); // max is 10
    expect(patch.status).toBe(400);
  });

  it("hides a deactivated pharmacy from students", async () => {
    await as(t.admin).patch("/api/admin/pharmacies/3", { is_active: false });
    const res = await api().get("/api/pharmacies");
    expect(res.body.pharmacies.map(p => p.pharmacy_id)).not.toContain(3);
    const order = await placeOrder(t.student, { pharmacyId: 3, items: [{ medicineId: 1, quantity: 1 }] });
    expect(order.status).toBe(404);
  });
});

describe("medicines", () => {
  it("adds a medicine that every pharmacy can then stock", async () => {
    const res = await as(t.admin).post("/api/admin/medicines", { name: "Cetirizine 10mg", price: 30, category_id: 1 });
    expect(res.status).toBe(201);
    const inv = await as(t.pharmacy).get("/api/pharmacies/dashboard/inventory");
    expect(inv.body.inventory.map(i => i.name)).toContain("Cetirizine 10mg");
  });

  it("rejects a bad price or unknown category", async () => {
    expect((await as(t.admin).post("/api/admin/medicines", { name: "Free pill", price: 0, category_id: 1 })).status).toBe(400);
    expect((await as(t.admin).post("/api/admin/medicines", { name: "Lost pill", price: 5, category_id: 999 })).status).toBe(400);
  });

  it("deactivating removes it from the catalogue and blocks ordering it", async () => {
    await as(t.admin).patch("/api/admin/medicines/1", { is_active: false });
    const list = await api().get("/api/medicines");
    expect(list.body.medicines.map(m => m.medicine_id)).not.toContain(1);
    expect((await api().get("/api/medicines/1")).status).toBe(404);
    const order = await placeOrder(t.student, { pharmacyId: 1, items: [{ medicineId: 1, quantity: 1 }] });
    expect(order.status).toBe(409);
    // ...but the admin list still shows it, so it can be turned back on.
    const all = await as(t.admin).get("/api/admin/medicines");
    expect(all.body.medicines.find(m => m.medicine_id === 1).is_active).toBe(false);
  });
});
