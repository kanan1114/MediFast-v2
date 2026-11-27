import { describe, it, expect, beforeEach } from "vitest";
import { api, resetDb, loginAll, bearer, placeOrder, setStatus } from "./helpers.js";

let t;
let orderId;

beforeEach(async () => {
  await resetDb();
  t = await loginAll();
  orderId = (await placeOrder(t.student, { pharmacyId: 1, items: [{ medicineId: 1, quantity: 1 }] })).body.order.order_id;
  for (const s of ["ACCEPTED", "PREPARING", "ASSIGNED"]) await setStatus(t.pharmacy, orderId, s);
});

const claim = token => api().post(`/api/delivery/orders/${orderId}/claim`).set(bearer(token));

describe("delivery assignment", () => {
  it("shows a ready order as available, then as mine after claiming", async () => {
    let res = await api().get("/api/delivery/orders").set(bearer(t.delivery));
    expect(res.body.available.map(o => o.order_id)).toContain(orderId);
    expect(res.body.mine).toHaveLength(0);

    expect((await claim(t.delivery)).status).toBe(200);
    res = await api().get("/api/delivery/orders").set(bearer(t.delivery));
    expect(res.body.mine.map(o => o.order_id)).toContain(orderId);
    expect(res.body.available).toHaveLength(0);

    res = await api().get("/api/delivery/orders").set(bearer(t.delivery2));
    expect(res.body.mine).toHaveLength(0);
  });

  it("gives the order to exactly one partner when two claim at once", async () => {
    const [a, b] = await Promise.all([claim(t.delivery), claim(t.delivery2)]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
  });

  it("requires claiming before updating, and blocks other partners", async () => {
    expect((await setStatus(t.delivery, orderId, "PICKED_UP")).status).toBe(403);
    await claim(t.delivery);
    expect((await setStatus(t.delivery2, orderId, "PICKED_UP")).status).toBe(403);
    for (const s of ["PICKED_UP", "OUT_FOR_DELIVERY", "DELIVERED"]) {
      expect((await setStatus(t.delivery, orderId, s)).status).toBe(200);
    }
  });

  it("can't claim an order that isn't ready yet", async () => {
    const early = (await placeOrder(t.student, { pharmacyId: 1, items: [{ medicineId: 2, quantity: 1 }] })).body.order.order_id;
    const res = await api().post(`/api/delivery/orders/${early}/claim`).set(bearer(t.delivery));
    expect(res.status).toBe(409);
  });

  it("shows the student who is delivering", async () => {
    await claim(t.delivery);
    const res = await api().get(`/api/orders/${orderId}`).set(bearer(t.student));
    expect(res.body.order.delivery_partner_name).toBe("Delivery Partner");
  });
});
