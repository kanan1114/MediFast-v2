// General API behaviour: catalogue, pharmacy dashboard, errors and security headers.
import { describe, it, expect, beforeAll } from "vitest";
import { api, resetDb, loginAll, bearer } from "./helpers.js";

let t;
beforeAll(async () => {
  await resetDb();
  t = await loginAll();
});

describe("catalogue", () => {
  it("lists medicines with pagination and a default pharmacy", async () => {
    const res = await api().get("/api/medicines?limit=5&page=2");
    expect(res.status).toBe(200);
    expect(res.body.medicines).toHaveLength(5);
    expect(res.body.pagination).toMatchObject({ page: 2, limit: 5, total: 18, pages: 4 });
    expect(res.body.medicines[0].default_pharmacy_id).toBeTruthy();
    expect(typeof res.body.medicines[0].price).toBe("number");
  });

  it("searches and filters by category", async () => {
    const search = await api().get("/api/medicines?search=dolo");
    expect(search.body.medicines.map(m => m.name)).toEqual(["Dolo 650"]);
    const cat = await api().get("/api/medicines?category=Vitamins");
    expect(cat.body.medicines.every(m => m.category_name === "Vitamins")).toBe(true);
  });

  it("lists categories and pharmacies with their delivery fee", async () => {
    expect((await api().get("/api/categories")).body.categories).toHaveLength(8);
    const ph = await api().get("/api/pharmacies");
    expect(ph.body.pharmacies.map(p => p.delivery_fee)).toEqual([10, 15, 20]);
  });
});

describe("pharmacy dashboard", () => {
  it("updates stock only for the staff member's own pharmacy", async () => {
    const inv = await api().get("/api/pharmacies/dashboard/inventory").set(bearer(t.pharmacy));
    const row = inv.body.inventory[0];
    const ok = await api().patch(`/api/pharmacies/dashboard/inventory/${row.inventory_id}`).set(bearer(t.pharmacy)).send({ quantity: 7 });
    expect(ok.body.inventory.quantity).toBe(7);
    const other = await api().patch(`/api/pharmacies/dashboard/inventory/${row.inventory_id}`).set(bearer(t.pharmacy2)).send({ quantity: 0 });
    expect(other.status).toBe(404);
    const neg = await api().patch(`/api/pharmacies/dashboard/inventory/${row.inventory_id}`).set(bearer(t.pharmacy)).send({ quantity: -1 });
    expect(neg.status).toBe(400);
  });

  it("lets an admin pick the pharmacy, and requires one", async () => {
    expect((await api().get("/api/pharmacies/dashboard/orders/list").set(bearer(t.admin))).status).toBe(400);
    expect((await api().get("/api/pharmacies/dashboard/orders/list?pharmacyId=2").set(bearer(t.admin))).status).toBe(200);
  });
});

describe("errors and security", () => {
  it("answers unknown routes with JSON 404", async () => {
    const res = await api().get("/api/nope");
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });

  it("answers malformed JSON with 400", async () => {
    const res = await api().post("/api/auth/login").set("Content-Type", "application/json").send("{bad json");
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/not valid JSON/);
  });

  it("sets security headers and a request id", async () => {
    const res = await api().get("/api/health");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-powered-by"]).toBeUndefined();
    expect(res.headers["x-request-id"]).toBeTruthy();
  });
});

describe("API documentation", () => {
  it("describes every route, generated from the real router and validators", async () => {
    const res = await api().get("/api/openapi.json");
    expect(res.status).toBe(200);
    expect(res.body.openapi).toBe("3.1.0");
    const ops = Object.entries(res.body.paths).flatMap(([path, methods]) => Object.entries(methods).map(([m, op]) => ({ path, m, op })));
    expect(ops.length).toBeGreaterThanOrEqual(50);
    // A new route without a summary in docs/openapi.js fails this test.
    expect(ops.filter(o => /^(GET|POST|PATCH|DELETE) \//.test(o.op.summary)).map(o => `${o.m} ${o.path}`)).toEqual([]);

    const place = res.body.paths["/orders"].post;
    expect(place.security).toEqual([{ bearerAuth: [] }]);
    expect(place.description).toBe("Roles: STUDENT");
    expect(place.requestBody.content["application/json"].schema.properties.paymentMethod.enum).toEqual(["COD", "ONLINE"]);
    expect(res.body.paths["/prescriptions"].post.requestBody.content["multipart/form-data"].schema.required).toContain("prescription");
    expect(res.body.paths["/medicines"].get.security).toBeUndefined();
  });

  it("serves the Swagger UI page", async () => {
    const res = await api().get("/api/docs");
    expect(res.status).toBe(200);
    expect(res.text).toContain("swagger-ui-bundle.js");
    expect(res.headers["content-security-policy"]).toContain("cdn.jsdelivr.net");
  });
});
