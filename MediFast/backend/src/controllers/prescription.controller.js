import * as prescriptions from "../services/prescription.service.js";
import * as events from "../services/events.service.js";
import { badRequest } from "../utils/httpError.js";

export async function upload(req, res) {
  if (!req.file) throw badRequest("Please choose a prescription file to upload");
  const prescription = await prescriptions.create(req.user, req.file, req.body);
  await events.prescriptionUploaded(prescription);
  res.status(201).json({ success: true, prescription });
}

export async function listMine(req, res) {
  res.json({ success: true, prescriptions: await prescriptions.listForStudent(req.user.id) });
}

export async function queue(req, res) {
  res.json({ success: true, prescriptions: await prescriptions.reviewQueue(req.user, req.valid?.query?.pharmacyId) });
}

export async function file(req, res) {
  const { data, mimeType } = await prescriptions.fileFor(req.user, req.params.id);
  // Medical documents: never cache them in shared caches.
  res.set("Cache-Control", "private, no-store");
  res.type(mimeType).send(data);
}

export async function review(req, res) {
  const prescription = await prescriptions.review(req.user, req.params.id, req.body);
  await events.prescriptionReviewed(prescription);
  res.json({ success: true, prescription });
}
