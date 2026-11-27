import { z } from "zod";
import { id, ORDER_STATUSES } from "./common.js";
import { lat, lng } from "./maps.schemas.js";

export const createOrderSchema = z.object({
  pharmacyId: id,
  address: z.string({ error: "Please enter a delivery address" }).trim().min(1, "Please enter a delivery address").max(300),
  prescriptionId: z.union([id, z.null()]).optional(),
  items: z
    .array(
      z.object({
        medicineId: id,
        quantity: z.coerce.number().int().min(1, "Invalid item or quantity").max(20, "You can order at most 20 of one item")
      }),
      { error: "Pharmacy and items are required" }
    )
    .min(1, "Pharmacy and items are required")
    .max(30, "Too many different items in one order"),
  // Optional pin for the delivery point. Both or neither.
  deliveryLat: lat.optional(),
  deliveryLng: lng.optional(),
  paymentMethod: z.enum(["COD", "ONLINE"], { error: "Choose a payment method" }).optional().default("COD")
}).refine(v => (v.deliveryLat === undefined) === (v.deliveryLng === undefined), {
  message: "Send both latitude and longitude for the delivery point", path: ["deliveryLng"]
});

export const statusSchema = z.object({
  status: z.enum(ORDER_STATUSES, { error: "Unknown order status" }),
  note: z.string().trim().max(300).optional()
});

// What Razorpay Checkout hands the browser after a successful payment.
export const verifyPaymentSchema = z.object({
  razorpay_order_id: z.string().min(1).max(40),
  razorpay_payment_id: z.string().min(1).max(40),
  razorpay_signature: z.string().regex(/^[a-f0-9]{64}$/, "Invalid payment signature")
});
