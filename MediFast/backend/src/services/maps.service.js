// Address search and routing on OpenStreetMap data, with no API key:
//   Photon (https://photon.komoot.io) turns text into places
//   OSRM   (https://project-osrm.org)  finds the road route between two points
//
// The browser calls these through our API so that we can cache answers (the free public
// servers ask users to keep traffic low), and so the app keeps working when they're down:
// routing then falls back to a straight-line estimate.
import { config } from "../config.js";
import { logger } from "../logger.js";

const UA = "MediFast/1.0 (college project)";
const CACHE_TTL = 10 * 60 * 1000;
const CACHE_MAX = 500;
const cache = new Map();

async function cached(key, fn) {
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value;
  const value = await fn();
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value); // drop the oldest
  cache.set(key, { value, expires: Date.now() + CACHE_TTL });
  return value;
}

async function getJson(url) {
  const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}`);
  return res.json();
}

/** Straight-line distance in metres (haversine formula). */
export function distanceM(a, b) {
  const R = 6371000;
  const rad = d => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2
    + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export const withinServiceArea = p => distanceM(config.maps.campus, p) <= config.maps.maxDeliveryKm * 1000;

function placeLabel(props) {
  const first = [props.name, props.housenumber && props.street ? `${props.housenumber} ${props.street}` : props.street].filter(Boolean);
  const rest = [props.district, props.city, props.state].filter(Boolean);
  return [...new Set([...first, ...rest])].join(", ");
}

const toPlace = f => ({
  label: placeLabel(f.properties),
  lat: f.geometry.coordinates[1],
  lng: f.geometry.coordinates[0]
});

export function search(q) {
  const { campus } = config.maps;
  const url = `${config.maps.searchUrl}/api?q=${encodeURIComponent(q)}&lat=${campus.lat}&lon=${campus.lng}&limit=6&lang=en`;
  return cached(`s:${q.toLowerCase()}`, async () => {
    const data = await getJson(url);
    return data.features.map(toPlace).filter(p => p.label && withinServiceArea(p));
  });
}

export function reverse(lat, lng) {
  const url = `${config.maps.searchUrl}/reverse?lat=${lat}&lon=${lng}&lang=en`;
  return cached(`r:${lat.toFixed(5)},${lng.toFixed(5)}`, async () => {
    const data = await getJson(url);
    return data.features[0] ? toPlace(data.features[0]) : null;
  });
}

// Riding speed used when the routing service is unavailable (km/h), and how much
// longer than a straight line a real road usually is.
const FALLBACK_KMH = 18;
const ROAD_FACTOR = 1.35;

function estimate(from, to) {
  const distance = distanceM(from, to) * ROAD_FACTOR;
  return {
    source: "estimate",
    distance_m: Math.round(distance),
    duration_s: Math.round(distance / (FALLBACK_KMH * 1000 / 3600)),
    path: [[from.lat, from.lng], [to.lat, to.lng]]
  };
}

// Route by road between two points: distance, travel time and the line to draw.
export async function route(from, to) {
  // Round to ~10 m so a partner moving a little still hits the cache.
  const r = n => n.toFixed(4);
  const key = `rt:${r(from.lat)},${r(from.lng)};${r(to.lat)},${r(to.lng)}`;
  try {
    return await cached(key, async () => {
      const url = `${config.maps.routeUrl}/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`;
      const data = await getJson(url);
      const best = data.routes?.[0];
      if (data.code !== "Ok" || !best) throw new Error(`no route (${data.code})`);
      return {
        source: "osrm",
        distance_m: Math.round(best.distance),
        duration_s: Math.round(best.duration),
        path: best.geometry.coordinates.map(([lng, lat]) => [lat, lng])
      };
    });
  } catch (err) {
    logger.warn({ err: err.message }, "Routing unavailable, using a straight-line estimate");
    return estimate(from, to);
  }
}
