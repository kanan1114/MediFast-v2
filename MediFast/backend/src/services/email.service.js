// Sends email through Resend (https://resend.com). Without RESEND_API_KEY the
// email is only written to the log, which is handy during development.
import { config } from "../config.js";
import { logger } from "../logger.js";

const escape = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function layout({ title, body, link }) {
  const button = link
    ? `<p><a href="${escape(config.appUrl + link)}" style="display:inline-block;background:#0b6b57;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">Open MediFast</a></p>`
    : "";
  return `<div style="font-family:system-ui,sans-serif;max-width:520px;margin:auto;color:#12201b">
    <h2 style="color:#0b6b57">MediFast</h2><h3>${escape(title)}</h3><p>${escape(body || "")}</p>${button}
    <p style="color:#64736d;font-size:12px">You get this email because you use MediFast.</p></div>`;
}

// Never throws; returns true if the email was handed to the provider.
export async function sendEmail({ to, title, body, link }) {
  if (!to) return false;
  if (!config.email) {
    logger.info({ to, title }, "Email (not sent: RESEND_API_KEY not set)");
    return false;
  }
  try {
    const res = await fetch(`${config.email.apiUrl}/emails`, {
      method: "POST",
      headers: { Authorization: `Bearer ${config.email.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: config.email.from, to: [to], subject: `MediFast: ${title}`, html: layout({ title, body, link }) }),
      signal: AbortSignal.timeout(5000)
    });
    if (!res.ok) throw new Error(`Resend answered ${res.status}: ${await res.text()}`);
    return true;
  } catch (err) {
    logger.warn({ err: err.message, to }, "Email failed");
    return false;
  }
}
