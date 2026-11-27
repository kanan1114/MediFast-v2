import multer from "multer";
import { badRequest } from "../utils/httpError.js";

const ALLOWED = ["image/jpeg", "image/png", "application/pdf"];

// 4 MB, because serverless hosts such as Vercel reject request bodies over 4.5 MB.
export const MAX_FILE_SIZE = 4 * 1024 * 1024;

// Files are kept in memory and then saved to the database (see prescription.service.js),
// because serverless hosts have no permanent disk.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE, files: 1 },
  fileFilter: (req, file, cb) =>
    ALLOWED.includes(file.mimetype) ? cb(null, true) : cb(badRequest("Only JPG, PNG or PDF files are allowed"))
});

// The browser's claimed type can be faked, so also check the file's first bytes.
function looksLike(buffer, mime) {
  if (mime === "application/pdf") return buffer.subarray(0, 5).toString("latin1") === "%PDF-";
  if (mime === "image/png") return buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (mime === "image/jpeg") return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  return false;
}

// Accepts one file in the "prescription" field and turns multer errors into friendly 400s.
export function prescriptionUpload(req, res, next) {
  upload.single("prescription")(req, res, err => {
    if (err?.code === "LIMIT_FILE_SIZE") return next(badRequest("File is too large. Maximum size is 4 MB"));
    if (err instanceof multer.MulterError) return next(badRequest(err.message));
    if (err) return next(err);
    if (req.file && !looksLike(req.file.buffer, req.file.mimetype)) {
      return next(badRequest("That file doesn't look like a real JPG, PNG or PDF"));
    }
    next();
  });
}
