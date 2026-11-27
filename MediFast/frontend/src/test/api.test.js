import { describe, it, expect, vi, beforeEach } from "vitest";
import axios from "axios";
import api, { setAccessToken, getAccessToken } from "../api";

// A fake network for the `api` instance: answers 401 while the old token is used.
function fakeServer() {
  const seen = [];
  api.defaults.adapter = async config => {
    seen.push({ url: config.url, auth: config.headers.Authorization });
    const ok = config.headers.Authorization === "Bearer fresh";
    const response = { config, status: ok ? 200 : 401, statusText: "", headers: {}, data: ok ? { url: config.url } : { message: "expired" } };
    if (!ok) { const e = new Error("401"); e.config = config; e.response = response; throw e; }
    return response;
  };
  return seen;
}

beforeEach(() => vi.restoreAllMocks());

describe("api client", () => {
  it("refreshes an expired token once, even when several requests fail together, then retries them", async () => {
    const seen = fakeServer();
    setAccessToken("stale");
    const refresh = vi.spyOn(axios, "post").mockImplementation(async () => {
      await new Promise(r => setTimeout(r, 20));
      return { data: { token: "fresh", user: { user_id: 1 } } };
    });

    const [a, b, c] = await Promise.all(["/orders", "/notifications", "/prescriptions"].map(u => api.get(u)));
    expect([a, b, c].map(r => r.status)).toEqual([200, 200, 200]);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(refresh.mock.calls[0][0]).toBe("/api/auth/refresh");
    expect(getAccessToken()).toBe("fresh");
    expect(seen.filter(s => s.auth === "Bearer fresh")).toHaveLength(3);
  });

  it("signs the user out when the session can't be refreshed", async () => {
    fakeServer();
    setAccessToken("stale");
    vi.spyOn(axios, "post").mockRejectedValue(Object.assign(new Error("401"), { response: { status: 401 } }));
    const loggedOut = vi.fn();
    window.addEventListener("medifast:logout", loggedOut);

    await expect(api.get("/orders")).rejects.toThrow();
    expect(loggedOut).toHaveBeenCalledTimes(1);
    expect(getAccessToken()).toBeNull();
  });

  it("never stores the token in localStorage", async () => {
    setAccessToken("secret-token");
    expect(JSON.stringify({ ...localStorage })).not.toContain("secret-token");
  });
});
