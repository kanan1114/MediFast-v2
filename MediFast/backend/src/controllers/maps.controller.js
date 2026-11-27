import * as maps from "../services/maps.service.js";
import { HttpError } from "../utils/httpError.js";

export async function search(req, res) {
  try {
    res.json({ success: true, places: await maps.search(req.valid.query.q) });
  } catch {
    throw new HttpError(503, "Address search is unavailable right now. Type your address and drop a pin on the map instead.");
  }
}

export async function reverse(req, res) {
  try {
    res.json({ success: true, place: await maps.reverse(req.valid.query.lat, req.valid.query.lng) });
  } catch {
    res.json({ success: true, place: null });
  }
}

// Never fails: falls back to a straight-line estimate when the routing service is down.
export async function route(req, res) {
  res.json({ success: true, route: await maps.route(req.valid.query.from, req.valid.query.to) });
}
