// Vercel serverless function: every request to /api/* is handled by the Express app.
// (vercel.json rewrites /api/anything to this file; Express still sees the original path.)
import { createApp } from "../backend/src/app.js";

export default createApp();
