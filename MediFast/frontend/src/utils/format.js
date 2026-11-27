export const STATUS_LABEL = {
  PLACED: "Order placed",
  ACCEPTED: "Accepted",
  PREPARING: "Preparing",
  ASSIGNED: "Ready for pickup",
  PICKED_UP: "Picked up",
  OUT_FOR_DELIVERY: "On the way",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled"
};

export const statusTone = s =>
  s === "DELIVERED" ? "good" : s === "CANCELLED" ? "bad" : s === "PLACED" ? "wait" : "live";

export const RX_LABEL = { PENDING: "Under review", VERIFIED: "Verified", REJECTED: "Rejected" };
export const rxTone = s => (s === "VERIFIED" ? "good" : s === "REJECTED" ? "bad" : "wait");

export const rupees = n => `₹${Number(n).toFixed(0)}`;

export const timeAgo = iso => {
  const s = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
};

export const shortDate = iso =>
  iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "";

export const clockTime = iso =>
  new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
