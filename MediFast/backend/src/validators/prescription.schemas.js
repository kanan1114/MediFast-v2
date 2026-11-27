import { z } from "zod";
import { optionalText } from "./common.js";

// Multipart form fields arrive as strings, so the id is coerced.
export const uploadSchema = z.object({
  pharmacyId: z.coerce
    .number({ error: "Choose the pharmacy that should review this prescription" })
    .int()
    .positive("Choose the pharmacy that should review this prescription"),
  note: optionalText(500)
});

export const reviewSchema = z
  .object({
    verification_status: z.enum(["VERIFIED", "REJECTED"], { error: "Status must be VERIFIED or REJECTED" }),
    reject_reason: optionalText(500)
  })
  .refine(v => v.verification_status !== "REJECTED" || v.reject_reason, {
    message: "Please give a reason for rejecting",
    path: ["reject_reason"]
  });
