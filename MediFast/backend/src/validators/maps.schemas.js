import { z } from "zod";

export const lat = z.coerce.number({ error: "Invalid latitude" }).min(-90).max(90);
export const lng = z.coerce.number({ error: "Invalid longitude" }).min(-180).max(180);

// "30.3564,76.3647" -> { lat, lng }
const point = z.string().regex(/^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/, "Use the form lat,lng")
  .transform(s => { const [a, b] = s.split(",").map(Number); return { lat: a, lng: b }; })
  .refine(p => Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180, "Coordinates out of range");

export const searchQuery = z.object({ q: z.string().trim().min(2, "Type at least 2 characters").max(100) });
export const reverseQuery = z.object({ lat, lng });
export const routeQuery = z.object({ from: point, to: point });
export const locationSchema = z.object({ lat, lng });
