import { describe, it, expect, beforeEach } from "vitest";
import { api, resetDb, loginAll, bearer, placeOrder, setStatus, stockOf, pool } from "./helpers.js";

let t;
beforeEach(async () => {
  await resetDb();
  t = await loginAll();
});

describe("placing an order", () => {
  it("calculates the price on the server, with the pharmacy's delivery fee", async () => {
    // Dolo 650 costs 32. Health Pharmacy (id 2) charges a delivery fee of 15.
    const res = await placeOrder(t.student, { pharmacyId: 2, items: [{ medicineId: 1, quantity: 3 }] });
    expect(res.status).toBe(201);
    expect(res.body.order).toMatchObject({ subtotal: 96, delivery_fee: 15, amount: 111, status: "PLACED" });
  });

  it("uses a pharmacy's price override", async () => {
    await pool.query("UPDATE inventory SET price_override=28 WHERE pharmacy_id=1 AND medicine_id=1");
    const res = await placeOrder(t.student, { pharmacyId: 1, items: [{ medicineId: 1, quantity: 2 }] });
    expect(res.body.order).toMatchObject({ subtotal: 56, amount: 66 });
  });

  it("merges duplicate lines and reduces stock", async () => {
    const before = await stockOf(1, 2);
    const res = await placeOrder(t.student, { pharmacyId: 1, items: [{ medicineId: 2, quantity: 2 }, { medicineId: 2, quantity: 3 }] });
    expect(res.status).toBe(201);
    expect(await stockOf(1, 2)).toBe(before - 5);
  });

  it("refuses to sell more than is in stock", async () => {
    await pool.query("UPDATE inventory SET quantity=2 WHERE pharmacy_id=1 AND medicine_id=3");
    const res = await placeOrder(t.student, { pharmacyId: 1, items: [{ medicineId: 3, quantity: 3 }] });
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/Only 2 of/);
  });

  it("never oversells when two orders race for the last items", async () => {
    await pool.query("UPDATE inventory SET quantity=5 WHERE pharmacy_id=1 AND medicine_id=4");
    const results = await Promise.all(
      Array.from({ length: 4 }, () => placeOrder(t.student, { pharmacyId: 1, items: [{ medicineId: 4, quantity: 2 }] }))
    );
    // 2 + 2 fits in 5, a third order of 2 doesn't. The losers must get a clean 409, not a crash.
    expect(results.map(r => r.status).sort()).toEqual([201, 201, 409, 409]);
    expect(await stockOf(1, 4)).toBe(1);
  });

  it("refuses orders to a closed pharmacy", async () => {
    await api().patch("/api/pharmacies/dashboard/status").set(bearer(t.pharmacy)).send({ is_open: false });
    const res = await placeOrder(t.student, { pharmacyId: 1, items: [{ medicineId: 1, quantity: 1 }] });
    expect(res.status).toBe(409);
  });

  it.each([
    [{ pharmacyId: 1, items: [] }, "Pharmacy and items are required"],
    [{ pharmacyId: 1, address: " ", items: [{ medicineId: 1, quantity: 1 }] }, "Please enter a delivery address"],
    [{ pharmacyId: 1, items: [{ medicineId: 1, quantity: 0 }] }, "Invalid item or quantity"],
    [{ pharmacyId: 1, items: [{ medicineId: 1, quantity: 21 }] }, "You can order at most 20 of one item"],
    [{ pharmacyId: "abc", items: [{ medicineId: 1, quantity: 1 }] }, "Must be a number"]
  ])("validates the request %#", async (body, message) => {
    const res = await placeOrder(t.student, body);
    expect(res.status).toBe(400);
    expect(res.body.message).toBe(message);
  });

  it("only lets students place orders", async () => {
    const res = await placeOrder(t.pharmacy, { pharmacyId: 1, items: [{ medicineId: 1, quantity: 1 }] });
    expect(res.status).toBe(403);
  });
});

describe("order status", () => {
  async function newOrder() {
    return (await placeOrder(t.student, { pharmacyId: 1, items: [{ medicineId: 1, quantity: 2 }] })).body.order.order_id;
  }

  it("follows the state machine and records every step", async () => {
    const id = await newOrder();
    expect((await setStatus(t.pharmacy, id, "PREPARING")).status).toBe(409); // can't skip ACCEPTED
    for (const s of ["ACCEPTED", "PREPARING", "ASSIGNED"]) expect((await setStatus(t.pharmacy, id, s)).status).toBe(200);
    expect((await setStatus(t.pharmacy, id, "PICKED_UP")).status).toBe(403); // that's the delivery partner's job

    const res = await api().get(`/api/orders/${id}`).set(bearer(t.student));
    expect(res.body.history.map(h => h.to_status)).toEqual(["PLACED", "ACCEPTED", "PREPARING", "ASSIGNED"]);
  });

  it("stops a pharmacy from touching another pharmacy's orders", async () => {
    const id = await newOrder();
    const res = await setStatus(t.pharmacy2, id, "ACCEPTED");
    expect(res.status).toBe(403);
  });

  it("returns stock when the pharmacy rejects an order", async () => {
    const before = await stockOf(1, 1);
    const id = await newOrder();
    expect(await stockOf(1, 1)).toBe(before - 2);
    await setStatus(t.pharmacy, id, "CANCELLED");
    expect(await stockOf(1, 1)).toBe(before);
  });

  it("lets the student cancel only before the pharmacy accepts", async () => {
    const id = await newOrder();
    const other = await newOrder();
    expect((await api().post(`/api/orders/${id}/cancel`).set(bearer(t.student))).status).toBe(200);
    await setStatus(t.pharmacy, other, "ACCEPTED");
    expect((await api().post(`/api/orders/${other}/cancel`).set(bearer(t.student))).status).toBe(409);
  });

  it("hides one student's orders from another", async () => {
    const id = await newOrder();
    const reg = await api().post("/api/auth/register").send({ name: "Other", email: "other@x.com", password: "longpassword" });
    const res = await api().get(`/api/orders/${id}`).set(bearer(reg.body.token));
    expect(res.status).toBe(404);
  });

  it("rejects an unknown status and a non-numeric id", async () => {
    const id = await newOrder();
    expect((await setStatus(t.pharmacy, id, "TELEPORTED")).status).toBe(400);
    expect((await setStatus(t.pharmacy, "abc", "ACCEPTED")).status).toBe(400);
  });
});
