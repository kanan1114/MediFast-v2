import { describe, it, expect, beforeEach } from "vitest";
import { api, resetDb, loginAll, bearer, placeOrder, setStatus, resetFake, fakeCalls, pusherEvents } from "./helpers.js";

let t;
beforeEach(async () => {
  await resetDb();
  await resetFake();
  t = await loginAll();
});
const get = (token, url) => api().get(url).set(bearer(token));

describe("address search and routes", () => {
  it("finds places near campus and drops far-away ones", async () => {
    const res = await get(t.student, "/api/maps/search?q=Ganga");
    expect(res.status).toBe(200);
    expect(res.body.places).toEqual([{ label: "Ganga Hostel, Campus Road, Patiala, Punjab", lat: 30.3561, lng: 76.3651 }]);
    const [call] = await fakeCalls(c => c.path === "/api");
    expect(call.query).toMatchObject({ q: "Ganga", lat: "30.3564", lon: "76.3647" }); // biased to campus
  });

  it("caches repeated searches", async () => {
    await get(t.student, "/api/maps/search?q=Library");
    await get(t.student, "/api/maps/search?q=library");
    expect(await fakeCalls(c => c.path === "/api" && c.query.q.toLowerCase() === "library", { min: 2, timeout: 300 })).toHaveLength(1);
  });

  it("turns a pin into an address", async () => {
    const res = await get(t.student, "/api/maps/reverse?lat=30.357&lng=76.366");
    expect(res.body.place).toMatchObject({ label: "Boys Hostel B, Patiala", lat: 30.357 });
  });

  it("returns a road route with distance and time", async () => {
    const res = await get(t.student, "/api/maps/route?from=30.3567,76.3656&to=30.3561,76.3651");
    expect(res.body.route).toEqual({
      source: "osrm", distance_m: 1234, duration_s: 300, path: [[30.3567, 76.3656], [30.3561, 76.3651]]
    });
  });

  it("falls back to an estimate when routing is down", async () => {
    const res = await get(t.student, "/api/maps/route?from=30.3567,76.3656&to=30.3561,77.1");
    expect(res.status).toBe(200);
    expect(res.body.route.source).toBe("estimate");
    expect(res.body.route.distance_m).toBeGreaterThan(70000);
    expect(res.body.route.path).toHaveLength(2);
  });

  it("validates input and requires sign-in", async () => {
    expect((await get(t.student, "/api/maps/search?q=a")).status).toBe(400);
    expect((await get(t.student, "/api/maps/route?from=abc&to=1,2")).status).toBe(400);
    expect((await api().get("/api/maps/search?q=Ganga")).status).toBe(401);
  });

  it("shares the campus centre in the public config", async () => {
    expect((await api().get("/api/config")).body.maps).toEqual({ campus: { lat: 30.3564, lng: 76.3647 }, maxDeliveryKm: 15 });
  });
});

describe("delivery point", () => {
  const order = extra => placeOrder(t.student, { pharmacyId: 1, items: [{ medicineId: 1, quantity: 1 }], ...extra });

  it("saves a pin with the order", async () => {
    const res = await order({ deliveryLat: 30.3561, deliveryLng: 76.3651 });
    expect(res.body.order).toMatchObject({ delivery_lat: 30.3561, delivery_lng: 76.3651 });
  });

  it("refuses half a pin or one outside the service area", async () => {
    expect((await order({ deliveryLat: 30.3561 })).status).toBe(400);
    const far = await order({ deliveryLat: 28.6139, deliveryLng: 77.209 });
    expect(far.status).toBe(400);
    expect(far.body.message).toMatch(/outside the area/);
  });
});

describe("live location", () => {
  let id;
  beforeEach(async () => {
    id = (await placeOrder(t.student, { pharmacyId: 1, items: [{ medicineId: 1, quantity: 1 }], deliveryLat: 30.3561, deliveryLng: 76.3651 })).body.order.order_id;
    for (const s of ["ACCEPTED", "PREPARING", "ASSIGNED"]) await setStatus(t.pharmacy, id, s);
  });
  const share = (token, body = { lat: 30.3565, lng: 76.3655 }) =>
    api().post(`/api/delivery/orders/${id}/location`).set(bearer(token)).send(body);

  it("only the assigned partner can share, and only during the delivery", async () => {
    expect((await share(t.delivery)).status).toBe(409); // not claimed yet
    await api().post(`/api/delivery/orders/${id}/claim`).set(bearer(t.delivery));
    expect((await share(t.delivery2)).status).toBe(409);
    expect((await share(t.student)).status).toBe(403);
    expect((await share(t.delivery)).status).toBe(200);
    expect((await share(t.delivery, { lat: 999, lng: 0 })).status).toBe(400);
  });

  it("pushes the position live and shows it to the student only while on the way", async () => {
    await api().post(`/api/delivery/orders/${id}/claim`).set(bearer(t.delivery));
    await share(t.delivery);
    // Ready for pickup: the student doesn't see where the partner is yet.
    let res = await get(t.student, `/api/orders/${id}`);
    expect(res.body.order.partner_lat).toBeNull();

    await setStatus(t.delivery, id, "PICKED_UP");
    await share(t.delivery, { lat: 30.3563, lng: 76.3653 });
    res = await get(t.student, `/api/orders/${id}`);
    expect(res.body.order).toMatchObject({ partner_lat: 30.3563, partner_lng: 76.3653 });

    const events = pusherEvents(await fakeCalls(c => c.path.endsWith("/events") && c.body.name === "location", { min: 2 }));
    expect(events.at(-1)).toMatchObject({ channels: [`private-order-${id}`], data: { orderId: id, lat: 30.3563, lng: 76.3653 } });

    // Once delivered, it's hidden again.
    await setStatus(t.delivery, id, "OUT_FOR_DELIVERY");
    await setStatus(t.delivery, id, "DELIVERED");
    res = await get(t.student, `/api/orders/${id}`);
    expect(res.body.order.partner_lat).toBeNull();
  });
});
