import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Users, Store, Pill, Receipt, FileText, IndianRupee, Timer } from "lucide-react";
import api, { errMsg } from "../../api";
import { StatusBadge } from "../../components/StatusBadge";
import { Skeleton } from "../../components/Skeleton";
import { STATUS_LABEL, rupees, timeAgo } from "../../utils/format";

const weekday = day => new Date(`${day}T00:00:00`).toLocaleDateString(undefined, { weekday: "short" });

export default function Overview() {
  const [stats, setStats] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => { api.get("/admin/stats").then(r => setStats(r.data.stats)).catch(e => setError(errMsg(e))); }, []);

  if (error) return <div className="notice notice-bad">{error}</div>;
  if (!stats) return <Skeleton h={300} r={16} />;

  const cards = [
    [Users, "Users", stats.users], [Store, "Pharmacies", stats.pharmacies], [Pill, "Medicines", stats.medicines],
    [Receipt, "Orders", stats.orders], [FileText, "Prescriptions waiting", stats.pendingPrescriptions],
    [IndianRupee, "Order value", rupees(stats.revenue)],
    [Timer, "Avg. delivery time", stats.avgDeliveryMinutes != null ? `${stats.avgDeliveryMinutes} min` : "–"]
  ];
  const maxStatus = Math.max(1, ...stats.byStatus.map(s => s.count));
  const maxDay = Math.max(1, ...stats.daily.map(d => d.orders));
  const maxTop = Math.max(1, ...stats.topMedicines.map(m => m.quantity));

  return (
    <>
      <div className="stat-row seven">
        {cards.map(([Icon, label, value]) => (
          <div className="stat" key={label}><Icon size={18} /><span>{label}</span><strong>{value}</strong></div>
        ))}
      </div>

      <div className="two-col even">
        <section className="panel">
          <h2>Orders, last 7 days</h2>
          <div className="col-chart" role="img" aria-label={stats.daily.map(d => `${weekday(d.day)} ${d.orders}`).join(", ")}>
            {stats.daily.map(d => (
              <div className="col" key={d.day} title={`${d.orders} orders, ${rupees(d.revenue)}`}>
                <b>{d.orders || ""}</b>
                <i style={{ height: `${(d.orders / maxDay) * 100}%` }} />
                <span>{weekday(d.day)}</span>
              </div>
            ))}
          </div>
        </section>
        <section className="panel">
          <h2>Best sellers</h2>
          {stats.topMedicines.length ? (
            <div className="bars">
              {stats.topMedicines.map(m => (
                <div className="bar-row" key={m.name}>
                  <span>{m.name}</span>
                  <div className="bar"><i style={{ width: `${(m.quantity / maxTop) * 100}%` }} /></div>
                  <b>{m.quantity}</b>
                </div>
              ))}
            </div>
          ) : <p className="muted">No sales yet.</p>}
        </section>
        <section className="panel">
          <h2>Orders by status</h2>
          {stats.byStatus.length ? (
            <div className="bars">
              {stats.byStatus.map(s => (
                <div className="bar-row" key={s.status}>
                  <span>{STATUS_LABEL[s.status] || s.status}</span>
                  <div className="bar"><i style={{ width: `${(s.count / maxStatus) * 100}%` }} /></div>
                  <b>{s.count}</b>
                </div>
              ))}
            </div>
          ) : <p className="muted">No orders yet.</p>}
        </section>
        <section className="panel">
          <h2>Latest orders</h2>
          {stats.recentOrders.length ? (
            <div className="recent">
              {stats.recentOrders.map(o => (
                <div className="recent-row" key={o.order_id}>
                  <div><b>#{o.order_id}, {o.customer_name}</b><small>{o.pharmacy_name}, {timeAgo(o.created_at)}</small></div>
                  <StatusBadge status={o.status} /><b>{rupees(o.amount)}</b>
                </div>
              ))}
            </div>
          ) : <p className="muted">Orders will appear here.</p>}
        </section>
      </div>
      <p className="muted small">To work inside one pharmacy, open the <Link className="text-link" to="/pharmacy">pharmacy dashboard</Link>.</p>
    </>
  );
}
