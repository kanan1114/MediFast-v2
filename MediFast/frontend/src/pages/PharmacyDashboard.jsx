import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Eye, Check, X, Minus, Plus, ClipboardList, FileText, Boxes, Inbox, AlertTriangle, Power } from "lucide-react";
import api, { errMsg } from "../api";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../components/Toast";
import { StatusBadge, RxBadge } from "../components/StatusBadge";
import PrescriptionViewer from "../components/PrescriptionViewer";
import Modal from "../components/Modal";
import EmptyState from "../components/EmptyState";
import useInterval from "../hooks/useInterval";
import { useLive } from "../realtime";
import { rupees, timeAgo } from "../utils/format";
import { PAYMENT_LABEL, paymentTone } from "../utils/razorpay";

const NEXT = {
  PLACED: [["ACCEPTED", "Accept", "primary"], ["CANCELLED", "Reject", "danger"]],
  ACCEPTED: [["PREPARING", "Start preparing", "primary"]],
  PREPARING: [["ASSIGNED", "Ready for pickup", "primary"]]
};

export default function PharmacyDashboard() {
  const { user } = useAuth();
  const toast = useToast();
  const isAdmin = user.role === "ADMIN";
  const [pharmacies, setPharmacies] = useState([]);
  const [pharmacyId, setPharmacyId] = useState(isAdmin ? null : user.pharmacy_id);
  const [tab, setTab] = useState("orders");
  const [orders, setOrders] = useState(null);
  const [inventory, setInventory] = useState([]);
  const [rx, setRx] = useState([]);
  const [viewing, setViewing] = useState(null);
  const [rejecting, setRejecting] = useState(null);
  const [reason, setReason] = useState("");
  const [filter, setFilter] = useState("");
  const [edits, setEdits] = useState({});
  const [shop, setShop] = useState(null);

  useEffect(() => {
    if (!isAdmin) return;
    api.get("/pharmacies").then(r => { setPharmacies(r.data.pharmacies); setPharmacyId(r.data.pharmacies[0]?.pharmacy_id ?? null); });
  }, [isAdmin]);

  const load = useCallback(() => {
    if (!pharmacyId) { setOrders([]); return; }
    const params = isAdmin ? { pharmacyId } : {};
    Promise.all([
      api.get("/pharmacies/dashboard/orders/list", { params }),
      api.get("/pharmacies/dashboard/inventory", { params }),
      api.get("/prescriptions/pharmacy/all", { params }),
      api.get(`/pharmacies/${pharmacyId}`)
    ]).then(([o, i, p, s]) => {
      setOrders(o.data.orders); setInventory(i.data.inventory); setRx(p.data.prescriptions); setShop(s.data.pharmacy);
    })
      .catch(err => { setOrders([]); toast.error(errMsg(err)); });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pharmacyId, isAdmin]);
  useEffect(load, [load]);
  // New orders and prescriptions arrive live when Pusher is set up; otherwise every 15 seconds.
  const live = useLive(pharmacyId ? `private-pharmacy-${pharmacyId}` : null, (event, data) => {
    if (event === "order" && data.status === "PLACED") toast.info(`New order #${data.orderId}`);
    load();
  });
  useInterval(load, live ? 60000 : 15000);

  const setStatus = async (id, status) => {
    try { await api.patch(`/orders/${id}/status`, { status }); toast.success(status === "CANCELLED" ? "Order rejected" : "Order updated"); load(); }
    catch (err) { toast.error(errMsg(err)); load(); }
  };

  const toggleOpen = async () => {
    const params = isAdmin ? { pharmacyId } : {};
    try {
      const { data } = await api.patch("/pharmacies/dashboard/status", { is_open: !shop.is_open }, { params });
      setShop(data.pharmacy);
      toast.success(data.pharmacy.is_open ? "You're open for orders" : "Closed. Students can't order from you right now.");
    } catch (err) { toast.error(errMsg(err)); }
  };

  const review = async (id, verification_status, reject_reason) => {
    try {
      await api.patch(`/prescriptions/${id}`, { verification_status, reject_reason });
      toast.success(verification_status === "VERIFIED" ? "Prescription verified" : "Prescription rejected");
      setRejecting(null); setReason(""); load();
    } catch (err) { toast.error(errMsg(err)); }
  };

  const saveStock = async (item, quantity) => {
    if (quantity < 0 || Number.isNaN(quantity)) return;
    try {
      await api.patch(`/pharmacies/dashboard/inventory/${item.inventory_id}`, { quantity, price_override: item.price_override });
      setInventory(list => list.map(i => (i.inventory_id === item.inventory_id ? { ...i, quantity } : i)));
      setEdits(e => { const n = { ...e }; delete n[item.inventory_id]; return n; });
    } catch (err) { toast.error(errMsg(err)); }
  };

  const stats = useMemo(() => ({
    fresh: (orders || []).filter(o => o.status === "PLACED").length,
    active: (orders || []).filter(o => ["ACCEPTED", "PREPARING", "ASSIGNED", "PICKED_UP", "OUT_FOR_DELIVERY"].includes(o.status)).length,
    pendingRx: rx.filter(r => r.verification_status === "PENDING").length,
    low: inventory.filter(i => i.quantity <= 5).length
  }), [orders, rx, inventory]);

  const shownInventory = inventory.filter(i => i.name.toLowerCase().includes(filter.toLowerCase()));
  const open = (orders || []).filter(o => !["DELIVERED", "CANCELLED"].includes(o.status));
  const closed = (orders || []).filter(o => ["DELIVERED", "CANCELLED"].includes(o.status));

  if (!isAdmin && !user.pharmacy_id) {
    return <div className="container page"><EmptyState icon={AlertTriangle} title="No pharmacy linked to this account">Ask an admin to link your account to a pharmacy.</EmptyState></div>;
  }

  return (
    <div className="container page">
      <div className="page-head row-between wrap">
        <div><h1>{shop ? shop.name : "Pharmacy dashboard"}</h1><p>Orders, prescriptions and stock for your counter. {live && <span className="live-pill">Live</span>}</p></div>
        <div className="btn-row tight">
          {isAdmin && (
            <select value={pharmacyId ?? ""} onChange={e => setPharmacyId(Number(e.target.value))} aria-label="Pharmacy">
              {pharmacies.map(p => <option key={p.pharmacy_id} value={p.pharmacy_id}>{p.name}</option>)}
            </select>
          )}
          {shop && (
            <button className={`btn btn-sm ${shop.is_open ? "btn-quiet" : "btn-primary"}`} onClick={toggleOpen} aria-pressed={shop.is_open}>
              <Power size={15} /> {shop.is_open ? "Open · Close now" : "Closed · Open now"}
            </button>
          )}
        </div>
      </div>

      <div className="stat-row">
        <div className={`stat ${stats.fresh ? "is-hot" : ""}`}><span>New orders</span><strong>{stats.fresh}</strong></div>
        <div className="stat"><span>In progress</span><strong>{stats.active}</strong></div>
        <div className={`stat ${stats.pendingRx ? "is-hot" : ""}`}><span>Prescriptions to review</span><strong>{stats.pendingRx}</strong></div>
        <div className={`stat ${stats.low ? "is-warn" : ""}`}><span>Low stock items</span><strong>{stats.low}</strong></div>
      </div>

      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === "orders"} className={tab === "orders" ? "is-on" : ""} onClick={() => setTab("orders")}><ClipboardList size={16} /> Orders</button>
        <button role="tab" aria-selected={tab === "rx"} className={tab === "rx" ? "is-on" : ""} onClick={() => setTab("rx")}><FileText size={16} /> Prescriptions{stats.pendingRx > 0 && <b className="count">{stats.pendingRx}</b>}</button>
        <button role="tab" aria-selected={tab === "stock"} className={tab === "stock" ? "is-on" : ""} onClick={() => setTab("stock")}><Boxes size={16} /> Stock</button>
      </div>

      {tab === "orders" && (orders === null ? <div className="skeleton" style={{ height: 120, borderRadius: 14 }} /> : (
        <>
          {open.length ? (
            <div className="stack">
              {open.map(o => (
                <div className="work-card" key={o.order_id}>
                  <div className="work-main">
                    <div className="row-between"><b>Order #{o.order_id}, {o.customer_name}</b><StatusBadge status={o.status} /></div>
                    <p>{o.items.map(i => `${i.name} × ${i.quantity}`).join(", ")}</p>
                    <small>Deliver to {o.address || o.hostel || "campus"}, placed {timeAgo(o.created_at)}</small>
                    {o.payment_method === "ONLINE" && (
                      <div className="rx-line"><span className={`badge badge-${paymentTone(o.payment_status)}`}>{PAYMENT_LABEL[o.payment_status]}</span></div>
                    )}
                    {o.prescription_status && <div className="rx-line"><FileText size={14} /> Prescription <RxBadge status={o.prescription_status} /></div>}
                  </div>
                  <div className="work-side">
                    <strong>{rupees(o.amount)}</strong>
                    <div className="btn-row tight">
                      {o.status === "PLACED" && o.payment_method === "ONLINE" && o.payment_status !== "PAID" && <small className="muted">Waiting for payment</small>}
                      {(NEXT[o.status] || []).filter(([to]) => !(to === "ACCEPTED" && o.payment_method === "ONLINE" && o.payment_status !== "PAID")).map(([to, label, kind]) => (
                        <button key={to} className={`btn btn-sm ${kind === "danger" ? "btn-danger-quiet" : "btn-primary"}`} onClick={() => setStatus(o.order_id, to)}>{label}</button>
                      ))}
                      {o.status === "ASSIGNED" && !o.delivery_partner_name && <small className="muted">Waiting for a delivery partner</small>}
                      {o.delivery_partner_name && <small className="muted">With {o.delivery_partner_name}</small>}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : <EmptyState icon={Inbox} title="No open orders">New orders appear here automatically.</EmptyState>}
          {closed.length > 0 && (
            <details className="past">
              <summary>Completed and cancelled ({closed.length})</summary>
              <div className="stack">{closed.slice(0, 15).map(o => (
                <div className="work-card slim" key={o.order_id}><span>#{o.order_id}, {o.customer_name}</span><StatusBadge status={o.status} /><b>{rupees(o.amount)}</b></div>
              ))}</div>
            </details>
          )}
        </>
      ))}

      {tab === "rx" && (rx.length ? (
        <div className="stack">
          {rx.map(r => (
            <div className="work-card" key={r.prescription_id}>
              <div className="work-main">
                <div className="row-between"><b>{r.user_name}</b><RxBadge status={r.verification_status} /></div>
                <p>{r.original_name || `Prescription #${r.prescription_id}`}</p>
                {r.note && <p className="note-quote">"{r.note}"</p>}
                <small>Uploaded {timeAgo(r.uploaded_at)}</small>
                {r.reject_reason && <p className="reject-reason">Rejected: {r.reject_reason}</p>}
              </div>
              <div className="work-side">
                <div className="btn-row tight">
                  <button className="btn btn-quiet btn-sm" onClick={() => setViewing(r)}><Eye size={15} /> View</button>
                  {r.verification_status === "PENDING" && (
                    <>
                      <button className="btn btn-primary btn-sm" onClick={() => review(r.prescription_id, "VERIFIED")}><Check size={15} /> Verify</button>
                      <button className="btn btn-danger-quiet btn-sm" onClick={() => setRejecting(r)}><X size={15} /> Reject</button>
                    </>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : <EmptyState icon={FileText} title="No prescriptions yet">Student uploads will show up here for review.</EmptyState>)}

      {tab === "stock" && (
        <div className="panel">
          <div className="toolbar flush">
            <input className="plain-input" placeholder="Filter medicines" value={filter} onChange={e => setFilter(e.target.value)} aria-label="Filter stock" />
          </div>
          <div className="stock-table">
            {shownInventory.map(i => {
              const draft = edits[i.inventory_id] ?? i.quantity;
              const changed = Number(draft) !== i.quantity;
              return (
                <div className={`stock-row ${i.quantity <= 5 ? "is-low" : ""}`} key={i.inventory_id}>
                  <div><b>{i.name}</b>{i.requires_prescription && <span className="rx-inline"><FileText size={12} /> Rx</span>}<small>{rupees(i.price_override ?? i.price)}</small></div>
                  <div className="qty">
                    <button onClick={() => setEdits(e => ({ ...e, [i.inventory_id]: Math.max(0, Number(draft) - 1) }))} aria-label="Decrease"><Minus size={14} /></button>
                    <input type="number" min="0" value={draft} onChange={e => setEdits(x => ({ ...x, [i.inventory_id]: e.target.value }))} aria-label={`${i.name} quantity`} />
                    <button onClick={() => setEdits(e => ({ ...e, [i.inventory_id]: Number(draft) + 1 }))} aria-label="Increase"><Plus size={14} /></button>
                  </div>
                  <button className="btn btn-primary btn-sm" disabled={!changed} onClick={() => saveStock(i, Number(draft))}>Save</button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {viewing && <PrescriptionViewer id={viewing.prescription_id} mime={viewing.mime_type} name={viewing.original_name} onClose={() => setViewing(null)} />}
      {rejecting && (
        <Modal title="Reject this prescription" onClose={() => { setRejecting(null); setReason(""); }}>
          <p className="muted">The student will see your reason, so say what they should fix.</p>
          <label className="field">Reason
            <textarea rows={3} value={reason} onChange={e => setReason(e.target.value)} placeholder="The doctor's signature isn't visible. Upload a clearer photo." autoFocus />
          </label>
          <div className="btn-row">
            <button className="btn btn-quiet" onClick={() => { setRejecting(null); setReason(""); }}>Cancel</button>
            <button className="btn btn-danger" disabled={!reason.trim()} onClick={() => review(rejecting.prescription_id, "REJECTED", reason)}>Reject prescription</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
