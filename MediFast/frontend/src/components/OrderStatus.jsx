import React from "react";
import { Check, X } from "lucide-react";
import { clockTime } from "../utils/format";

// PICKED_UP and OUT_FOR_DELIVERY both show as "On the way" for the student.
const steps = [
  ["PLACED", "Order placed", "Waiting for the pharmacy to accept"],
  ["ACCEPTED", "Accepted", "The pharmacy has your order"],
  ["PREPARING", "Preparing", "Items are being packed"],
  ["ASSIGNED", "Ready for pickup", "Waiting for the delivery partner"],
  ["OUT_FOR_DELIVERY", "On the way", "Your delivery partner is heading to you"],
  ["DELIVERED", "Delivered", "Enjoy, and get well soon"]
];
const rank = s => (s === "PICKED_UP" ? 4 : steps.findIndex(x => x[0] === s));

// When each step was reached, from the server's status log. PICKED_UP counts as "On the way".
function stepTimes(history = []) {
  const t = {};
  for (const h of history) {
    const key = h.to_status === "PICKED_UP" ? "OUT_FOR_DELIVERY" : h.to_status;
    if (!t[key]) t[key] = h.created_at;
  }
  return t;
}

export default function OrderStatus({ status, history }) {
  const times = stepTimes(history);
  if (status === "CANCELLED") {
    const at = times.CANCELLED;
    return (
      <div className="timeline">
        <div className="tl-step is-cancelled">
          <span className="tl-dot"><X size={14} /></span>
          <div><strong>Order cancelled</strong><small>{at ? `${clockTime(at)}, ` : ""}Stock was returned to the pharmacy</small></div>
        </div>
      </div>
    );
  }
  const active = Math.max(0, rank(status));
  return (
    <ol className="timeline">
      {steps.map(([key, label, hint], i) => (
        <li className={`tl-step ${i < active ? "is-done" : ""} ${i === active ? "is-current" : ""}`} key={key}>
          <span className="tl-dot">{i < active || status === "DELIVERED" ? <Check size={14} /> : null}</span>
          <div>
            <strong>{label}</strong>
            {times[key] && i <= active && <small className="tl-time">{clockTime(times[key])}</small>}
            {i === active && status !== "DELIVERED" && <small>{hint}</small>}
          </div>
        </li>
      ))}
    </ol>
  );
}
