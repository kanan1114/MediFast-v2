import { describe, it, expect, beforeEach } from "vitest";
import { api, resetDb, loginAll, bearer, placeOrder, uploadRx, pool, PDF } from "./helpers.js";

let t;
beforeEach(async () => {
  await resetDb();
  t = await loginAll();
});

// "Prescription Medicine A" is medicine 11.
const rxOrder = (pharmacyId, prescriptionId) =>
  placeOrder(t.student, { pharmacyId, prescriptionId, items: [{ medicineId: 11, quantity: 1 }] });
const review = (token, id, body) => api().patch(`/api/prescriptions/${id}`).set(bearer(token)).send(body);

describe("uploading", () => {
  it("requires a pharmacy", async () => {
    const res = await uploadRx(t.student, undefined);
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/Choose the pharmacy/);
  });

  it("accepts a PDF for a chosen pharmacy", async () => {
    const res = await uploadRx(t.student, 1);
    expect(res.status).toBe(201);
    expect(res.body.prescription).toMatchObject({ pharmacy_id: 1, verification_status: "PENDING" });
    expect(res.body.prescription.image_url).toBeUndefined(); // the file path stays private
  });

  it("rejects other file types, fake files, and files over 4 MB", async () => {
    const txt = await uploadRx(t.student, 1, { file: Buffer.from("hello"), name: "a.txt", type: "text/plain" });
    expect(txt.status).toBe(400);
    // Claims to be a PDF but isn't one.
    const fake = await uploadRx(t.student, 1, { file: Buffer.from("MZ not a pdf"), name: "virus.pdf" });
    expect(fake.status).toBe(400);
    expect(fake.body.message).toMatch(/doesn't look like/);
    const big = await uploadRx(t.student, 1, { file: Buffer.concat([PDF, Buffer.alloc(4 * 1024 * 1024)]), name: "big.pdf" });
    expect(big.status).toBe(400);
    expect(big.body.message).toMatch(/too large/);
  });

  it("stores the file in the database and serves the same bytes back", async () => {
    const id = (await uploadRx(t.student, 1)).body.prescription.prescription_id;
    const file = await api().get(`/api/prescriptions/${id}/file`).set(bearer(t.student)).buffer(true).parse((res, cb) => {
      const chunks = []; res.on("data", c => chunks.push(c)); res.on("end", () => cb(null, Buffer.concat(chunks)));
    });
    expect(Buffer.compare(file.body, PDF)).toBe(0);
  });
});

describe("privacy", () => {
  it("only the chosen pharmacy can list, open or review it", async () => {
    const id = (await uploadRx(t.student, 1)).body.prescription.prescription_id;

    const q2 = await api().get("/api/prescriptions/pharmacy/all").set(bearer(t.pharmacy2));
    expect(q2.body.prescriptions.map(p => p.prescription_id)).not.toContain(id);
    expect((await api().get(`/api/prescriptions/${id}/file`).set(bearer(t.pharmacy2))).status).toBe(403);
    expect((await review(t.pharmacy2, id, { verification_status: "VERIFIED" })).status).toBe(404);

    const q1 = await api().get("/api/prescriptions/pharmacy/all").set(bearer(t.pharmacy));
    expect(q1.body.prescriptions.map(p => p.prescription_id)).toContain(id);
    const file = await api().get(`/api/prescriptions/${id}/file`).set(bearer(t.pharmacy));
    expect(file.status).toBe(200);
    expect(file.headers["content-type"]).toMatch(/pdf/);
    expect(file.headers["cache-control"]).toMatch(/no-store/);
  });

  it("the owner can open their own file, other students can't", async () => {
    const id = (await uploadRx(t.student, 1)).body.prescription.prescription_id;
    expect((await api().get(`/api/prescriptions/${id}/file`).set(bearer(t.student))).status).toBe(200);
    const other = await api().post("/api/auth/register").send({ name: "Other", email: "o@x.com", password: "longpassword" });
    expect((await api().get(`/api/prescriptions/${id}/file`).set(bearer(other.body.token))).status).toBe(403);
  });
});

describe("review and use at checkout", () => {
  it("needs a reason to reject, and can't be reviewed twice by a pharmacist", async () => {
    const id = (await uploadRx(t.student, 1)).body.prescription.prescription_id;
    expect((await review(t.pharmacy, id, { verification_status: "REJECTED" })).status).toBe(400);
    const ok = await review(t.pharmacy, id, { verification_status: "VERIFIED" });
    expect(ok.status).toBe(200);
    expect(new Date(ok.body.prescription.valid_until).getTime()).toBeGreaterThan(Date.now() + 29 * 86400000);
    expect((await review(t.pharmacy, id, { verification_status: "REJECTED", reject_reason: "x" })).status).toBe(409);
  });

  it("is required for prescription medicines", async () => {
    const res = await rxOrder(1, undefined);
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/verified prescription/);
  });

  it("can't be used while pending", async () => {
    const id = (await uploadRx(t.student, 1)).body.prescription.prescription_id;
    expect((await rxOrder(1, id)).body.message).toMatch(/not been verified/);
  });

  it("works only at the pharmacy that verified it, and only until it expires", async () => {
    const id = (await uploadRx(t.student, 1)).body.prescription.prescription_id;
    await review(t.pharmacy, id, { verification_status: "VERIFIED" });

    const elsewhere = await rxOrder(2, id);
    expect(elsewhere.status).toBe(400);
    expect(elsewhere.body.message).toMatch(/different pharmacy/);

    expect((await rxOrder(1, id)).status).toBe(201);

    await pool.query("UPDATE prescriptions SET valid_until=NOW()-interval '1 minute' WHERE prescription_id=$1", [id]);
    const expired = await rxOrder(1, id);
    expect(expired.status).toBe(400);
    expect(expired.body.message).toMatch(/expired/);

    const mine = await api().get("/api/prescriptions").set(bearer(t.student));
    expect(mine.body.prescriptions[0]).toMatchObject({ expired: true, pharmacy_name: "Campus Chemist" });
  });
});
