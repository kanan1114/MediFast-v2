import { z } from "zod";
import { email, password, phone, optionalText } from "./common.js";

export const registerSchema = z.object({
  name: z.string().trim().min(2, "Enter your name").max(120),
  email,
  password,
  phone,
  hostel: optionalText(120)
});

export const loginSchema = z.object({
  email,
  password: z.string().min(1, "Enter your password")
});

export const updateMeSchema = z.object({
  name: z.string().trim().min(2, "Enter your name").max(120).optional(),
  phone,
  hostel: optionalText(120)
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Enter your current password"),
  newPassword: password
});
