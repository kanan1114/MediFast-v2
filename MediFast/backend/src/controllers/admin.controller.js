import * as admin from "../services/admin.service.js";

export async function stats(req, res) {
  res.json({ success: true, stats: await admin.stats() });
}

export async function listUsers(req, res) {
  res.json({ success: true, users: await admin.listUsers(req.valid.query) });
}
export async function createUser(req, res) {
  res.status(201).json({ success: true, user: await admin.createUser(req.body) });
}
export async function updateUser(req, res) {
  res.json({ success: true, user: await admin.updateUser(req.user, req.params.id, req.body) });
}

export async function listPharmacies(req, res) {
  res.json({ success: true, pharmacies: await admin.listAllPharmacies() });
}
export async function createPharmacy(req, res) {
  res.status(201).json({ success: true, pharmacy: await admin.createPharmacy(req.body) });
}
export async function updatePharmacy(req, res) {
  res.json({ success: true, pharmacy: await admin.updatePharmacy(req.params.id, req.body) });
}

export async function listMedicines(req, res) {
  res.json({ success: true, medicines: await admin.listAllMedicines() });
}
export async function createMedicine(req, res) {
  res.status(201).json({ success: true, medicine: await admin.createMedicine(req.body) });
}
export async function updateMedicine(req, res) {
  res.json({ success: true, medicine: await admin.updateMedicine(req.params.id, req.body) });
}
