import { z } from "zod";
import { id } from "./common.js";

export const medicineListQuery = z.object({
  search: z.string().trim().max(100).optional().default(""),
  category: z.string().trim().max(100).optional().default(""),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(100)
});

export const pharmacyIdQuery = z.object({ pharmacyId: id.optional() });

export const inventoryPatchSchema = z
  .object({
    quantity: z.coerce.number().int("Quantity must be a whole number").min(0, "Quantity can't be negative").max(100000).optional(),
    price_override: z.union([z.coerce.number().min(0).max(100000), z.null()]).optional()
  })
  .refine(v => v.quantity !== undefined || v.price_override !== undefined, "Nothing to update");

export const pharmacyStatusSchema = z.object({ is_open: z.boolean({ error: "is_open must be true or false" }) });
