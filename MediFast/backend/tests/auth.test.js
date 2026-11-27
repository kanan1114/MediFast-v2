import { describe, it, expect, beforeAll } from "vitest";
import { api, resetDb, login, bearer, pool } from "./helpers.js";

beforeAll(resetDb);

describe("register", () => {
  it("creates a STUDENT, even if the client asks for another role", async () => {
    const res = await api().post("/api/auth/register")
      .send({ name: "New Student", email: "NEW@Example.com", password: "longpassword", role: "ADMIN" });
    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ email: "new@example.com", role: "STUDENT" });
    expect(res.body.user.password_hash).toBeUndefined();
    expect(res.body.token).toBeTruthy();
  });

  it("rejects a duplicate email", async () => {
    const res = await api().post("/api/auth/register").send({ name: "Again", email: "new@example.com", password: "longpassword" });
    expect(res.status).toBe(409);
  });

  it.each([
    [{ name: "A", email: "a@b.co", password: "longpassword" }, "Enter your name"],
    [{ name: "Abc", email: "not-an-email", password: "longpassword" }, "Enter a valid email address"],
    [{ name: "Abc", email: "a@b.co", password: "short" }, "Password must be at least 8 characters"],
    [{ name: "Abc", email: "a@b.co", password: "longpassword", phone: "call me" }, "Enter a valid phone number"]
  ])("validates input %#", async (body, message) => {
    const res = await api().post("/api/auth/register").send(body);
    expect(res.status).toBe(400);
    expect(res.body.message).toBe(message);
    expect(res.body.errors.length).toBeGreaterThan(0);
  });
});

describe("login", () => {
  it("gives the same answer for a wrong password and an unknown email", async () => {
    const wrongPw = await api().post("/api/auth/login").send({ email: "student@medifast.local", password: "nope12345" });
    const noUser = await api().post("/api/auth/login").send({ email: "ghost@medifast.local", password: "nope12345" });
    expect(wrongPw.status).toBe(401);
    expect(noUser.status).toBe(401);
    expect(wrongPw.body.message).toBe(noUser.body.message);
  });

  it("requires a token for /me and rejects a forged one", async () => {
    expect((await api().get("/api/auth/me")).status).toBe(401);
    expect((await api().get("/api/auth/me").set(bearer("abc.def.ghi"))).status).toBe(401);
  });
});

describe("account changes take effect immediately", () => {
  it("blocks a deactivated user even with a token that hasn't expired", async () => {
    const token = await login("delivery2");
    expect((await api().get("/api/auth/me").set(bearer(token))).status).toBe(200);
    await pool.query("UPDATE users SET is_active=false WHERE email='delivery2@medifast.local'");
    expect((await api().get("/api/auth/me").set(bearer(token))).status).toBe(401);
    const relogin = await api().post("/api/auth/login").send({ email: "delivery2@medifast.local", password: "Password@123" });
    expect(relogin.status).toBe(401);
    expect(relogin.body.message).toMatch(/deactivated/);
  });

  it("uses the role from the database, not the token", async () => {
    const token = await login("pharmacy2");
    await pool.query("UPDATE users SET role='STUDENT',pharmacy_id=NULL WHERE email='pharmacy2@medifast.local'");
    const res = await api().get("/api/pharmacies/dashboard/inventory").set(bearer(token));
    expect(res.status).toBe(403);
  });
});

describe("profile", () => {
  it("updates name and hostel", async () => {
    const token = await login("student");
    const res = await api().patch("/api/auth/me").set(bearer(token)).send({ name: "Renamed", hostel: "Hostel B" });
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ name: "Renamed", hostel: "Hostel B" });
  });

  it("changes the password only with the right current password", async () => {
    const token = await login("student");
    const bad = await api().post("/api/auth/me/password").set(bearer(token)).send({ currentPassword: "wrong", newPassword: "NewPass@456" });
    expect(bad.status).toBe(400);
    const ok = await api().post("/api/auth/me/password").set(bearer(token)).send({ currentPassword: "Password@123", newPassword: "NewPass@456" });
    expect(ok.status).toBe(200);
    const relogin = await api().post("/api/auth/login").send({ email: "student@medifast.local", password: "NewPass@456" });
    expect(relogin.status).toBe(200);
  });
});
