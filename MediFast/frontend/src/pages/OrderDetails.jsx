import React, { useCallback, useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { ChevronLeft, Bike } from "lucide-react";
import api, { errMsg } from "../api";
import OrderStatus from "../components/OrderStatus";
import TrackingPanel from "../components/TrackingPanel";
import Modal from "../components/Modal";
import { StatusBadge } from "../components/StatusBadge";
import { useToast } from "../components/Toast";
import { Skeleton } from "../components/Skeleton";
import EmptyState from "../components/EmptyState";
import useInterval from "../hooks/useInterval";
import { useLive } from "../realtime";
import { payOnline, PAYMENT_LABEL, paymentTone } from "../utils/razorpay";
import { rupees } from "../utils/format";

export default function OrderDetails() {
  const { id } = useParams();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [missing, setMissing] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [riderLive, setRiderLive] = useState(null);
  const [paying, setPaying] = useState(false);

  const load = useCallback(() => {
    api.get(`/orders/${id}`).then(r => setData(r.data)).catch(() => setMissing(true));
  }, [id]);
  useEffect(load, [load]);

  const moving = data && !["DELIVERED", "CANCELLED"].includes(data.order.status);
  // Live updates when Pusher is set up; otherwise check every 10 seconds while the order is moving.
  // "location" events move the rider on the map without reloading; anything else reloads the order.
  const live = useLive(moving ? `private-order-${id}` : null, (event, data) => {
    if (event === "location") setRiderLive({ lat: data.lat, lng: data.lng, at: data.at });
    else load();
  });
  useInterval(load, moving ? (live ? 60000 : 10000) : null);

  const cancel = async () => {
    try {
      await api.post(`/orders/${id}/cancel`);
      toast.success("Order cancelled");
      setConfirm(false);
      load();
    } catch (err) {
      toast.error(errMsg(err));
      setConfirm(false);
      load();
    }
  };

  const payNow = async () => {
    setPaying(true);
    try {
      const { data: d } = await api.post(`/orders/${id}/pay`);
      const result = await payOnline(Number(id), d.payment);
      if (result === "paid") toast.success("Payment received");
    } catch (err) {
      toast.error(errMsg(err, err.message));
    } finally {
      setPaying(false);
      load();
    }
  };

  if (missing) return <div className="container page"><EmptyState title="Order not found" action={<Link className="btn btn-primary" to="/orders">Your orders</Link>} /></div>;
  if (!data) return <div className="container page"><Skeleton h={360} r={16} /></div>;

  const { order, items, history } = data;

  return (
    <div className="container page">
      <Link to="/orders" className="back-link"><ChevronLeft size={18} /> Your orders</Link>
      <div className="page-head row-between">
        <h1>Order #{order.order_id}</h1>
        <div className="btn-row tight">{live && <span className="live-pill">Live</span>}<StatusBadge status={order.status} /></div>
      </div>

      <div className="two-col">
        <div className="stack">
          <section className="panel">
            <h2>Progress</h2>
            <OrderStatus status={order.status} history={history} />
            {order.delivery_partner_name && order.status !== "CANCELLED" && (
              <p className="pharm-line"><Bike size={15} /> Delivery partner: <b>{order.delivery_partner_name}</b>
                {order.delivery_partner_phone && order.status !== "DELIVERED" && <> · <a className="text-link" href={`tel:${order.delivery_partner_phone}`}>{order.delivery_partner_phone}</a></>}
              </p>
            )}
          </section>
          <TrackingPanel order={order} riderLive={riderLive} />
        </div>

        <aside className="summary">
          <h2>Items</h2>
          {items.map(i => <div className="sum-row" key={i.order_item_id}><span>{i.name} × {i.quantity}</span><b>{rupees(Number(i.unit_price) * i.quantity)}</b></div>)}
          <div className="sum-row sum-sep"><span>Subtotal</span><b>{rupees(order.subtotal)}</b></div>
          <div className="sum-row"><span>Delivery</span><b>{rupees(order.delivery_fee)}</b></div>
          <div className="sum-row sum-total"><span>{order.payment_method === "ONLINE" ? "Total" : "Total, pay on delivery"}</span><b>{rupees(order.amount)}</b></div>
          {order.payment_method === "ONLINE" && (
            <div className="sum-row"><span>Payment</span><span className={`badge badge-${paymentTone(order.payment_status)}`}>{PAYMENT_LABEL[order.payment_status]}</span></div>
          )}
          {order.payment_method === "ONLINE" && ["PENDING", "FAILED"].includes(order.payment_status) && order.status === "PLACED" && (
            <>
              <button className="btn btn-primary btn-block" onClick={payNow} disabled={paying}>{paying ? "Opening payment..." : `Pay ${rupees(order.amount)} now`}</button>
              <p className="muted small">The pharmacy starts once you've paid. Unpaid orders are cancelled after 30 minutes.</p>
            </>
          )}
          {order.payment_status === "REFUNDED" && <p className="muted small">Your refund has been started. Banks usually take 5–7 working days.</p>}
          <div className="sum-meta"><span>Deliver to</span><b>{order.address || "Campus address"}</b></div>
          {order.status === "PLACED" && <button className="btn btn-danger-quiet btn-block" onClick={() => setConfirm(true)}>Cancel order</button>}
        </aside>
      </div>

      {confirm && (
        <Modal title="Cancel this order?" onClose={() => setConfirm(false)}>
          <p className="muted">
            The pharmacy hasn't accepted it yet, so you can cancel for free.
            {order.payment_status === "PAID" && " Your online payment will be refunded in full."}
          </p>
          <div className="btn-row">
            <button className="btn btn-quiet" onClick={() => setConfirm(false)}>Keep order</button>
            <button className="btn btn-danger" onClick={cancel}>Cancel order</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
