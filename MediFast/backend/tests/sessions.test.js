import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import { app, resetDb, bearer, pool } from "./helpers.js";

beforeEach(resetDb);

// A supertest agent keeps cookies between requests, like a browser.
async function signIn(email = "student@medifast.local", password = "Password@123") {
  const agent = request.agent(app);
  const res = await agent.post("/api/auth/login").send({ email, password });
  return { agent, res };
}
const cookieOf = res => (res.headers["set-cookie"] || []).find(c => c.startsWith("mf_refresh="));

describe("sessions", () => {
  it("puts the refresh token in a secure httpOnly cookie, not in the response body", async () => {
    const { res } = await signIn();
    const cookie = cookieOf(res);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/Path=\/api\/auth/);
    expect(cookie).toMatch(/SameSite=Lax/);
    expect(res.body.refreshToken).toBeUndefined();
    expect(res.body.token).toBeTruthy();
  });

  it("issues a new access token from the cookie and rotates the refresh token", async () => {
    const { agent, res } = await signIn();
    const first = cookieOf(res);
    const r = await agent.post("/api/auth/refresh");
    expect(r.status).toBe(200);
    expect(r.body.user.email).toBe("student@medifast.local");
    expect(cookieOf(r)).not.toBe(first);
    expect((await agent.get("/api/auth/me").set(bearer(r.body.token))).status).toBe(200);
  });

  it("refuses to refresh without a cookie", async () => {
    expect((await request(app).post("/api/auth/refresh")).status).toBe(401);
  });

  it("treats a reused refresh token as theft and signs the user out everywhere", async () => {
    const { res } = await signIn();
    const stolen = cookieOf(res).split(";")[0];
    const legit = await request(app).post("/api/auth/refresh").set("Cookie", stolen);
    expect(legit.status).toBe(200);
    // The attacker replays the old cookie...
    const replay = await request(app).post("/api/auth/refresh").set("Cookie", stolen);
    expect(replay.status).toBe(401);
    // ...and now even the legitimate, newest cookie is dead.
    const after = await request(app).post("/api/auth/refresh").set("Cookie", cookieOf(legit).split(";")[0]);
    expect(after.status).toBe(401);
  });

  it("logout revokes the session", async () => {
    const { agent } = await signIn();
    expect((await agent.post("/api/auth/logout")).status).toBe(200);
    expect((await agent.post("/api/auth/refresh")).status).toBe(401);
  });

  it("changing the password signs out other devices", async () => {
    const phone = await signIn();
    const laptop = await signIn();
    const changed = await laptop.agent.post("/api/auth/me/password").set(bearer(laptop.res.body.token))
      .send({ currentPassword: "Password@123", newPassword: "NewPass@456" });
    expect(changed.status).toBe(200);
    expect((await phone.agent.post("/api/auth/refresh")).status).toBe(401);
    expect((await laptop.agent.post("/api/auth/refresh")).status).toBe(200);
  });

  it("deactivating a user revokes their sessions", async () => {
    const { agent } = await signIn("delivery@medifast.local");
    const admin = await signIn("admin@medifast.local");
    const id = (await pool.query("SELECT user_id FROM users WHERE email='delivery@medifast.local'")).rows[0].user_id;
    await admin.agent.patch(`/api/admin/users/${id}`).set(bearer(admin.res.body.token)).send({ is_active: false });
    expect((await agent.post("/api/auth/refresh")).status).toBe(401);
  });

  it("stores only a hash of the refresh token", async () => {
    const { res } = await signIn();
    const raw = cookieOf(res).split(";")[0].split("=")[1];
    const { rows } = await pool.query("SELECT token_hash FROM refresh_tokens");
    expect(rows.some(r => r.token_hash === raw)).toBe(false);
    expect(rows[0].token_hash).toHaveLength(64);
  });
});
