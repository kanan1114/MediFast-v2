// Change CAMPUS to move the "you are here" marker and the default map centre.
export const CAMPUS = { lat: 30.3564, lng: 76.3647, name: "Campus" };

export function distanceM(a, b) {
  const R = 6371000;
  const toRad = d => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function fmtDistance(m) {
  if (m < 1000) return `${Math.max(10, Math.round(m / 10) * 10)} m`;
  return `${(m / 1000).toFixed(1)} km`;
}

export const walkMins = m => Math.max(1, Math.round(m / 80));

export const pharmacyPoint = p =>
  p && p.latitude != null && p.longitude != null
    ? { lat: Number(p.latitude), lng: Number(p.longitude) }
    : null;

// Opens turn-by-turn directions in the phone's maps app.
export const directionsUrl = (lat, lng, mode = "walking") =>
  `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=${mode}`;

export const fmtMinutes = s => {
  const m = Math.max(1, Math.round(s / 60));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
};

export const toPoint = (lat, lng) => (lat != null && lng != null ? { lat: Number(lat), lng: Number(lng) } : null);
