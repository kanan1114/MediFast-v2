// Every API endpoint in one place. Each line reads: method, path, who may call it,
// what the request must look like, and which controller handles it.
import express, { Router } from "express";
import { authenticate, authorize } from "../middleware/auth.js";
import { config } from "../config.js";
import { validate } from "../middleware/validate.js";
import { authLimiter } from "../middleware/rateLimit.js";
import { prescriptionUpload } from "../middleware/upload.js";
import { asyncHandler as h } from "../utils/asyncHandler.js";
import { idParam } from "../validators/common.js";
import * as authS from "../validators/auth.schemas.js";
import * as catalogS from "../validators/catalog.schemas.js";
import * as orderS from "../validators/order.schemas.js";
import * as rxS from "../validators/prescription.schemas.js";
import * as adminS from "../validators/admin.schemas.js";
import * as auth from "../controllers/auth.controller.js";
import * as catalog from "../controllers/catalog.controller.js";
import * as orders from "../controllers/order.controller.js";
import * as rx from "../controllers/prescription.controller.js";
import * as admin from "../controllers/admin.controller.js";
import * as system from "../controllers/system.controller.js";
import * as maps from "../controllers/maps.controller.js";
import * as mapS from "../validators/maps.schemas.js";

const r = Router();
const byId = validate({ params: idParam });
const staff = [authenticate, authorize("PHARMACY", "ADMIN")];
const student = [authenticate, authorize("STUDENT")];
const adminOnly = [authenticate, authorize("ADMIN")];
const forPharmacy = validate({ query: catalogS.pharmacyIdQuery });

// Scheduled jobs: only callers that know CRON_SECRET (Vercel Cron sends it automatically).
function cronOnly(req, res, next) {
  const ok = config.cronSecret && req.headers.authorization === `Bearer ${config.cronSecret}`;
  ok ? next() : res.status(401).json({ success: false, message: "Unauthorized" });
}

r.get("/health", (req, res) => res.json({ success: true, message: "MediFast API is running" }));
r.get("/config", system.publicConfig);

/* Notifications and live updates */
r.get("/notifications", authenticate, h(system.listNotifications));
r.post("/notifications/read-all", authenticate, h(system.readAllNotifications));
r.post("/notifications/:id/read", authenticate, byId, h(system.readNotification));
r.post("/realtime/auth", authenticate, express.urlencoded({ extended: false }), h(system.realtimeAuth));

/* Auth */
r.post("/auth/register", authLimiter, validate({ body: authS.registerSchema }), h(auth.register));
r.post("/auth/login", authLimiter, validate({ body: authS.loginSchema }), h(auth.login));
r.post("/auth/refresh", h(auth.refresh));
r.post("/auth/logout", h(auth.logout));
r.get("/auth/me", authenticate, h(auth.me));
r.patch("/auth/me", authenticate, validate({ body: authS.updateMeSchema }), h(auth.updateMe));
r.post("/auth/me/password", authenticate, authLimiter, validate({ body: authS.changePasswordSchema }), h(auth.changePassword));

/* Catalogue (public) */
r.get("/categories", h(catalog.categories));
r.get("/medicines", validate({ query: catalogS.medicineListQuery }), h(catalog.listMedicines));
r.get("/medicines/:id", byId, h(catalog.getMedicine));
r.get("/pharmacies", h(catalog.listPharmacies));

/* Pharmacy dashboard (registered before /pharmacies/:id so "dashboard" isn't read as an id) */
r.get("/pharmacies/dashboard/orders/list", ...staff, forPharmacy, h(catalog.dashboardOrders));
r.get("/pharmacies/dashboard/inventory", ...staff, forPharmacy, h(catalog.dashboardInventory));
r.patch("/pharmacies/dashboard/inventory/:id", ...staff, byId, validate({ body: catalogS.inventoryPatchSchema }), h(catalog.updateInventory));
r.patch("/pharmacies/dashboard/status", ...staff, forPharmacy, validate({ body: catalogS.pharmacyStatusSchema }), h(catalog.setOpen));
r.get("/pharmacies/:id", byId, h(catalog.getPharmacy));

/* Orders */
r.post("/orders", ...student, validate({ body: orderS.createOrderSchema }), h(orders.place));
r.get("/orders", ...student, h(orders.listMine));
r.get("/orders/:id", ...student, byId, h(orders.getMine));
r.post("/orders/:id/cancel", ...student, byId, h(orders.cancel));
r.post("/orders/:id/pay", ...student, byId, h(orders.pay));
r.post("/orders/:id/payment/verify", ...student, byId, validate({ body: orderS.verifyPaymentSchema }), h(orders.verifyPayment));
r.get("/cron/expire-payments", cronOnly, h(orders.expirePayments));
r.patch("/orders/:id/status", authenticate, authorize("PHARMACY", "DELIVERY", "ADMIN"), byId,
  validate({ body: orderS.statusSchema }), h(orders.changeStatus));

/* Delivery */
r.get("/delivery/orders", authenticate, authorize("DELIVERY", "ADMIN"), h(orders.deliveryDashboard));
r.post("/delivery/orders/:id/claim", authenticate, authorize("DELIVERY"), byId, h(orders.claim));
r.post("/delivery/orders/:id/location", authenticate, authorize("DELIVERY"), byId, validate({ body: mapS.locationSchema }), h(orders.shareLocation));

/* Maps (signed-in users only, to protect the free map services from abuse) */
r.get("/maps/search", authenticate, validate({ query: mapS.searchQuery }), h(maps.search));
r.get("/maps/reverse", authenticate, validate({ query: mapS.reverseQuery }), h(maps.reverse));
r.get("/maps/route", authenticate, validate({ query: mapS.routeQuery }), h(maps.route));

/* Prescriptions */
r.post("/prescriptions", ...student, prescriptionUpload, validate({ body: rxS.uploadSchema }), h(rx.upload));
r.get("/prescriptions", ...student, h(rx.listMine));
r.get("/prescriptions/pharmacy/all", ...staff, forPharmacy, h(rx.queue));
r.get("/prescriptions/:id/file", authenticate, byId, h(rx.file));
r.patch("/prescriptions/:id", ...staff, byId, validate({ body: rxS.reviewSchema }), h(rx.review));

/* Admin */
r.get("/admin/stats", ...adminOnly, h(admin.stats));
r.get("/admin/users", ...adminOnly, validate({ query: adminS.userListQuery }), h(admin.listUsers));
r.post("/admin/users", ...adminOnly, validate({ body: adminS.createUserSchema }), h(admin.createUser));
r.patch("/admin/users/:id", ...adminOnly, byId, validate({ body: adminS.updateUserSchema }), h(admin.updateUser));
r.get("/admin/pharmacies", ...adminOnly, h(admin.listPharmacies));
r.post("/admin/pharmacies", ...adminOnly, validate({ body: adminS.createPharmacySchema }), h(admin.createPharmacy));
r.patch("/admin/pharmacies/:id", ...adminOnly, byId, validate({ body: adminS.updatePharmacySchema }), h(admin.updatePharmacy));
r.get("/admin/medicines", ...adminOnly, h(admin.listMedicines));
r.post("/admin/medicines", ...adminOnly, validate({ body: adminS.createMedicineSchema }), h(admin.createMedicine));
r.patch("/admin/medicines/:id", ...adminOnly, byId, validate({ body: adminS.updateMedicineSchema }), h(admin.updateMedicine));

export default r;
