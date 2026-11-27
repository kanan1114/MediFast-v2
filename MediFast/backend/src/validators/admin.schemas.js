import { z } from "zod";
import { id, email, password, phone, optionalText, money, ROLES } from "./common.js";

const coord = (min, max) => z.union([z.coerce.number().min(min).max(max), z.null()]).optional();

export const userListQuery = z.object({
  role: z.enum(ROLES).optional(),
  search: z.string().trim().max(100).optional().default("")
});

const needsPharmacy = v => v.role !== "PHARMACY" || v.pharmacy_id;
const pharmacyMsg = { message: "Pharmacy staff must be linked to a pharmacy", path: ["pharmacy_id"] };

export const createUserSchema = z
  .object({
    name: z.string().trim().min(2, "Enter a name").max(120),
    email,
    password,
    phone,
    hostel: optionalText(120),
    role: z.enum(ROLES, { error: "Choose a role" }),
    pharmacy_id: z.union([id, z.null()]).optional()
  })
  .refine(needsPharmacy, pharmacyMsg);

export const updateUserSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  phone,
  role: z.enum(ROLES).optional(),
  pharmacy_id: z.union([id, z.null()]).optional(),
  is_active: z.boolean().optional()
});

const pharmacyFields = {
  name: z.string().trim().min(2, "Enter a name").max(150),
  location: z.string().trim().min(2, "Enter a location").max(255),
  latitude: coord(-90, 90),
  longitude: coord(-180, 180),
  eta_min: z.coerce.number().int().min(1).max(240),
  eta_max: z.coerce.number().int().min(1).max(240),
  delivery_fee: money,
  is_open: z.boolean().optional(),
  is_active: z.boolean().optional()
};
const etaOrder = v => v.eta_min === undefined || v.eta_max === undefined || v.eta_min <= v.eta_max;
const etaMsg = { message: "Minimum ETA can't be more than maximum ETA", path: ["eta_max"] };

export const createPharmacySchema = z.object(pharmacyFields).refine(etaOrder, etaMsg);
export const updatePharmacySchema = z.object(pharmacyFields).partial().refine(etaOrder, etaMsg);

const medicineFields = {
  name: z.string().trim().min(2, "Enter a name").max(180),
  price: money.refine(v => v > 0, "Price must be more than 0"),
  category_id: id,
  description: optionalText(2000),
  requires_prescription: z.boolean().optional().default(false),
  is_active: z.boolean().optional()
};
export const createMedicineSchema = z.object(medicineFields);
export const updateMedicineSchema = z.object({ ...medicineFields, requires_prescription: z.boolean().optional() }).partial();
