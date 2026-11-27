// A tiny local stand-in for the external services MediFast talks to
// (Pusher, Resend, Razorpay, OSRM, Photon). Tests point the app at it, then
// read GET /__log to check what the app sent. Nothing leaves the machine.
import http from "http";

export const FAKE_PORT = 4599;
export const FAKE_URL = `http://127.0.0.1:${FAKE_PORT}`;

export function startFakeServices() {
  let log = [];
  let nextId = 1;
  const server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", c => (raw += c));
    req.on("end", () => {
      const url = new URL(req.url, FAKE_URL);
      const send = (status, body) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(body)); };
      if (url.pathname === "/__log") return send(200, log);
      if (url.pathname === "/__reset") { log = []; return send(200, {}); }

      let body = raw;
      try { body = JSON.parse(raw); } catch { /* not JSON */ }
      log.push({ method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), body, auth: req.headers.authorization || null });

      // Pusher HTTP API: POST /apps/{appId}/events
      if (/^\/apps\/\w+\/events$/.test(url.pathname)) return send(200, {});
      // Resend: POST /emails
      if (url.pathname === "/emails") {
        // Simulate the provider failing for one special address.
        if (body.to?.includes("bounce@medifast.local")) return send(500, { message: "fake outage" });
        return send(200, { id: `email_${nextId++}` });
      }
      // Razorpay: create order, fetch payment, refund
      if (url.pathname === "/v1/orders" && req.method === "POST") {
        return send(200, { id: `order_FAKE${nextId++}`, amount: body.amount, currency: body.currency, receipt: body.receipt, status: "created" });
      }
      if (/^\/v1\/payments\/[\w]+\/refund$/.test(url.pathname)) {
        // Simulate Razorpay refusing a refund for payment ids containing "FAIL".
        if (url.pathname.includes("FAIL")) return send(400, { error: { description: "fake: refund refused" } });
        return send(200, { id: `rfnd_FAKE${nextId++}`, status: "processed" });
      }
      // OSRM: /route/v1/driving/lng,lat;lng,lat
      if (url.pathname.startsWith("/route/v1/")) {
        const pts = url.pathname.split("/").pop().split(";").map(p => p.split(",").map(Number));
        // Simulate the routing service failing for points at longitude 77 or more.
        if (pts.some(([lng]) => lng >= 77)) return send(500, { code: "Error" });
        return send(200, { code: "Ok", routes: [{ distance: 1234, duration: 300, geometry: { type: "LineString", coordinates: pts } }] });
      }
      // Photon: /api?q=
      if (url.pathname === "/api") {
        return send(200, { features: [
          { geometry: { coordinates: [76.3651, 30.3561] }, properties: { name: `${url.searchParams.get("q")} Hostel`, street: "Campus Road", city: "Patiala", state: "Punjab" } },
          // Far away (Delhi): the app should filter this out.
          { geometry: { coordinates: [77.2090, 28.6139] }, properties: { name: `${url.searchParams.get("q")} Delhi`, city: "New Delhi" } }
        ] });
      }
      if (url.pathname === "/reverse") {
        return send(200, { features: [{ geometry: { coordinates: [Number(url.searchParams.get("lon")), Number(url.searchParams.get("lat"))] }, properties: { name: "Boys Hostel B", city: "Patiala" } }] });
      }
      send(404, { error: "fake: unknown path" });
    });
  });
  return new Promise((resolve, reject) => {
    server.once("error", err => reject(err.code === "EADDRINUSE"
      ? new Error(`Port ${FAKE_PORT} is busy. Another test run (or a leftover fake server) is using it; stop it and try again.`)
      : err));
    server.listen(FAKE_PORT, "127.0.0.1", () => resolve(server));
  });
}
