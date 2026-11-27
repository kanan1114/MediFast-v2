import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Package, ChevronRight } from "lucide-react";
import api from "../api";
import { StatusBadge } from "../components/StatusBadge";
import EmptyState from "../components/EmptyState";
import { Skeleton } from "../components/Skeleton";
import { rupees, timeAgo } from "../utils/format";

export default function Orders() {
  const [orders, setOrders] = useState(null);
  const [tab, setTab] = useState("active");

  useEffect(() => { api.get("/orders").then(r => setOrders(r.data.orders)).catch(() => setOrders([])); }, []);

  const done = o => ["DELIVERED", "CANCELLED"].includes(o.status);
  const shown = (orders || []).filter(o => (tab === "active" ? !done(o) : done(o)));

  return (
    <div className="container page">
      <div className="page-head"><h1>Your orders</h1></div>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === "active"} className={tab === "active" ? "is-on" : ""} onClick={() => setTab("active")}>In progress</button>
        <button role="tab" aria-selected={tab === "past"} className={tab === "past" ? "is-on" : ""} onClick={() => setTab("past")}>Past orders</button>
      </div>
      {orders === null ? (
        <div className="stack"><Skeleton h={92} r={14} /><Skeleton h={92} r={14} /></div>
      ) : shown.length ? (
        <div className="stack">
          {shown.map(o => (
            <Link to={`/orders/${o.order_id}`} className="order-row" key={o.order_id}>
              <span className="order-ico"><Package size={22} /></span>
              <div className="order-main">
                <div className="row-between"><h3>{o.pharmacy_name}</h3><StatusBadge status={o.status} /></div>
                <p>{o.items.map(i => `${i.name} × ${i.quantity}`).join(", ")}</p>
                <small>Order #{o.order_id}, {timeAgo(o.created_at)}</small>
              </div>
              <strong>{rupees(o.amount)}</strong>
              <ChevronRight size={18} className="chev" />
            </Link>
          ))}
        </div>
      ) : (
        <EmptyState icon={Package} title={tab === "active" ? "No orders in progress" : "No past orders yet"}
          action={<Link className="btn btn-primary" to="/search">Browse medicines</Link>}>
          {tab === "active" ? "Place an order and you can follow it here." : "Delivered and cancelled orders appear here."}
        </EmptyState>
      )}
    </div>
  );
}
