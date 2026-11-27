import { z } from "zod";

export const id = z.coerce.number({ error: "Must be a number" }).int().positive("Must be a positive number");
export const idParam = z.object({ id });

// Turns "" and null from HTML forms into undefined so optional fields behave.
export const optionalText = max =>
  z.preprocess(v => (v === "" || v === null ? undefined : v), z.string().trim().max(max).optional());

export const phone = z.preprocess(
  v => (v === "" || v === null ? undefined : v),
  z.string().trim().regex(/^[0-9+\-\s]{7,20}$/, "Enter a valid phone number").optional()
);

export const email = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address"));
export const password = z.string().min(8, "Password must be at least 8 characters").max(72, "Password is too long");
export const money = z.coerce.number().min(0, "Amount can't be negative").max(100000);
export const ROLES = ["STUDENT", "PHARMACY", "DELIVERY", "ADMIN"];
export const ORDER_STATUSES = ["PLACED", "ACCEPTED", "PREPARING", "ASSIGNED", "PICKED_UP", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"];
