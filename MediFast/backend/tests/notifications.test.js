import crypto from "crypto";
import { describe, it, expect, beforeEach } from "vitest";
import { api, resetDb, loginAll, bearer, placeOrder, setStatus, uploadRx, resetFake, fakeCalls, pusherEvents, pool } from "./helpers.js";

let t;
beforeEach(async () => {
  await resetDb();
  await resetFake();
  t = await loginAll();
});

const myNotifications = token => api().get("/api/notifications").set(bearer(token));
const titles = res => res.body.notifications.map(n => n.title);

describe("notifications", () => {
  it("tells the pharmacy about a new order, live and in the bell", async () => {
    const id = (await placeOrder(t.student, { pharmacyId: 1, items: [{ medicineId: 1, quantity: 1 }] })).body.order.order_id;
    const res = await myNotifications(t.pharmacy);
    expect(titles(res)).toContain(`New order #${id}`);
    expect(res.body.unread).toBe(1);
    // Other pharmacies hear nothing.
    expect((await myNotifications(t.pharmacy2)).body.unread).toBe(0);

    const events = pusherEvents(await fakeCalls(c => c.path.endsWith("/events"), { min: 2 }));
    const order = events.find(e => e.name === "order");
    expect(order.channels).toEqual(expect.arrayContaining(["private-pharmacy-1", `private-order-${id}`]));
    expect(order.data).toEqual({ orderId: id, status: "PLACED" });
  });

  it("keeps the student posted and emails the important steps", async () => {
    const id = (await placeOrder(t.student, { pharmacyId: 1, items: [{ medicineId: 1, quantity: 1 }] })).body.order.order_id;
    for (const s of ["ACCEPTED", "PREPARING", "ASSIGNED"]) await setStatus(t.pharmacy, id, s);
    await api().post(`/api/delivery/orders/${id}/claim`).set(bearer(t.delivery));
    for (const s of ["PICKED_UP", "OUT_FOR_DELIVERY", "DELIVERED"]) await setStatus(t.delivery, id, s);

    const res = await myNotifications(t.student);
    expect(titles(res)).toEqual(expect.arrayContaining([
      `Order #${id} accepted`, `Order #${id} is packed`, `Delivery Partner will deliver order #${id}`,
      `Order #${id} is on the way`, `Order #${id} delivered`
    ]));
    expect(res.body.notifications[0].link).toBe(`/orders/${id}`);

    const emails = await fakeCalls(c => c.path === "/emails", { min: 2 });
    expect(emails.map(e => e.body.subject).sort()).toEqual([`MediFast: Order #${id} delivered`, `MediFast: Order #${id} is on the way`]);
    expect(emails[0].body.to).toEqual(["student@medifast.local"]);
    expect(emails[0].auth).toBe("Bearer re_test");
    expect(emails[0].body.html).toContain(`http://localhost:5173/orders/${id}`);
  });

  it("tells delivery partners when an order is ready", async () => {
    const id = (await placeOrder(t.student, { pharmacyId: 1, items: [{ medicineId: 1, quantity: 1 }] })).body.order.order_id;
    for (const s of ["ACCEPTED", "PREPARING", "ASSIGNED"]) await setStatus(t.pharmacy, id, s);
    const events = pusherEvents(await fakeCalls(c => c.path.endsWith("/events") && c.body.channels.includes("private-delivery")));
    expect(events[0].data).toEqual({ orderId: id, status: "ASSIGNED" });
  });

  it("emails the student the reason when a prescription is rejected", async () => {
    const rx = (await uploadRx(t.student, 1)).body.prescription;
    expect(titles(await myNotifications(t.pharmacy))).toContain("New prescription to review");
    await api().patch(`/api/prescriptions/${rx.prescription_id}`).set(bearer(t.pharmacy))
      .send({ verification_status: "REJECTED", reject_reason: "The date is not readable" });
    expect(titles(await myNotifications(t.student))).toContain("Prescription rejected");
    const [email] = await fakeCalls(c => c.path === "/emails");
    expect(email.body.html).toContain("The date is not readable");
  });

  it("escapes user text in emails", async () => {
    const rx = (await uploadRx(t.student, 1)).body.prescription;
    await api().patch(`/api/prescriptions/${rx.prescription_id}`).set(bearer(t.pharmacy))
      .send({ verification_status: "REJECTED", reject_reason: "<script>alert(1)</script>" });
    const [email] = await fakeCalls(c => c.path === "/emails");
    expect(email.body.html).not.toContain("<script>");
    expect(email.body.html).toContain("&lt;script&gt;");
  });

  it("marks one or all as read, and only your own", async () => {
    await placeOrder(t.student, { pharmacyId: 1, items: [{ medicineId: 1, quantity: 1 }] });
    await placeOrder(t.student, { pharmacyId: 1, items: [{ medicineId: 2, quantity: 1 }] });
    const list = await myNotifications(t.pharmacy);
    expect(list.body.unread).toBe(2);
    const first = list.body.notifications[0].notification_id;

    expect((await api().post(`/api/notifications/${first}/read`).set(bearer(t.student))).status).toBe(404);
    expect((await api().post(`/api/notifications/${first}/read`).set(bearer(t.pharmacy))).status).toBe(200);
    expect((await myNotifications(t.pharmacy)).body.unread).toBe(1);
    await api().post("/api/notifications/read-all").set(bearer(t.pharmacy));
    expect((await myNotifications(t.pharmacy)).body.unread).toBe(0);
  });

  it("never fails the request when the email provider is down", async () => {
    await pool.query("UPDATE users SET email='bounce@medifast.local' WHERE email='student@medifast.local'");
    const id = (await placeOrder(t.student, { pharmacyId: 1, items: [{ medicineId: 1, quantity: 1 }] })).body.order.order_id;
    const res = await setStatus(t.pharmacy, id, "CANCELLED");
    expect(res.status).toBe(200);
    // The provider really was called and really failed...
    const [attempt] = await fakeCalls(c => c.path === "/emails");
    expect(attempt.body.to).toEqual(["bounce@medifast.local"]);
    // ...and the in-app notification still exists.
    expect(titles(await myNotifications(t.student))).toContain(`Order #${id} was cancelled`);
  });
});

describe("live update permissions", () => {
  const auth = (token, channel) =>
    api().post("/api/realtime/auth").set(bearer(token)).type("form").send({ socket_id: "123.456", channel_name: channel });

  it("signs a channel the user may join, with the Pusher secret", async () => {
    const res = await auth(t.student, "private-user-1");
    expect(res.status).toBe(200);
    const expected = crypto.createHmac("sha256", "testsecret").update("123.456:private-user-1").digest("hex");
    expect(res.body.auth).toBe(`testkey:${expected}`);
  });

  it("lets only the right people follow an order", async () => {
    const id = (await placeOrder(t.student, { pharmacyId: 1, items: [{ medicineId: 1, quantity: 1 }] })).body.order.order_id;
    const ch = `private-order-${id}`;
    expect((await auth(t.student, ch)).status).toBe(200);
    expect((await auth(t.pharmacy, ch)).status).toBe(200);
    expect((await auth(t.admin, ch)).status).toBe(200);
    expect((await auth(t.pharmacy2, ch)).status).toBe(403);
    expect((await auth(t.delivery, ch)).status).toBe(403); // not assigned yet
  });

  it("keeps people off other people's channels", async () => {
    expect((await auth(t.student, "private-user-2")).status).toBe(403);
    expect((await auth(t.student, "private-pharmacy-1")).status).toBe(403);
    expect((await auth(t.pharmacy, "private-pharmacy-2")).status).toBe(403);
    expect((await auth(t.student, "private-delivery")).status).toBe(403);
    expect((await auth(t.delivery, "private-delivery")).status).toBe(200);
    expect((await auth(t.student, "presence-anything")).status).toBe(403);
  });

  it("shares the public key but never the secret", async () => {
    const res = await api().get("/api/config");
    expect(res.body.realtime).toEqual({ provider: "pusher", key: "testkey", cluster: "ap2" });
    expect(JSON.stringify(res.body)).not.toContain("testsecret");
  });
});
