import * as catalog from "../services/catalog.service.js";
import * as pharmacies from "../services/pharmacy.service.js";
import { expireQuietly } from "./order.controller.js";

export async function categories(req, res) {
  res.json({ success: true, categories: await catalog.listCategories() });
}

export async function listMedicines(req, res) {
  res.json({ success: true, ...(await catalog.listMedicines(req.valid.query)) });
}

export async function getMedicine(req, res) {
  res.json({ success: true, ...(await catalog.getMedicine(req.params.id)) });
}

export async function listPharmacies(req, res) {
  res.json({ success: true, pharmacies: await pharmacies.listPharmacies() });
}

export async function getPharmacy(req, res) {
  res.json({ success: true, pharmacy: await pharmacies.getPharmacy(req.params.id) });
}

/* Pharmacy dashboard. Staff are locked to their pharmacy; admins pass ?pharmacyId=. */
const target = req => pharmacies.resolvePharmacyId(req.user, req.valid?.query?.pharmacyId);

export async function dashboardOrders(req, res) {
  await expireQuietly();
  res.json({ success: true, orders: await pharmacies.listPharmacyOrders(target(req)) });
}

export async function dashboardInventory(req, res) {
  res.json({ success: true, inventory: await pharmacies.listInventory(target(req)) });
}

export async function updateInventory(req, res) {
  res.json({ success: true, inventory: await pharmacies.updateInventory(req.user, req.params.id, req.body) });
}

export async function setOpen(req, res) {
  res.json({ success: true, pharmacy: await pharmacies.setOpen(target(req), req.body.is_open) });
}
