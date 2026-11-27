import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { FileCheck2, FileText, ShoppingBag, Banknote, CreditCard } from "lucide-react";
import api, { errMsg } from "../api";
import AddressPicker from "../components/AddressPicker";
import { getConfig } from "../realtime";
import { payOnline } from "../utils/razorpay";
import { useCart } from "../context/CartContext";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../components/Toast";
import EmptyState from "../components/EmptyState";
import { rupees, timeAgo, shortDate } from "../utils/format";

const usable = (p, pharmacyId) =>
  p.verification_status === "VERIFIED" && !p.expired && p.pharmacy_id === pharmacyId;

export default function Checkout() {
  const { items, pharmacy, needsPrescription, subtotal, deliveryFee, total, clearCart } = useCart();
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [address, setAddress] = useState(user?.hostel || "");
  const [pin, setPin] = useState(null);
  const [method, setMethod] = useState("COD");
  const [onlineAvailable, setOnlineAvailable] = useState(false);
  useEffect(() => { getConfig().then(c => setOnlineAvailable(Boolean(c.payments))); }, []);
  const [prescriptions, setPrescriptions] = useState([]);
  const [rxId, setRxId] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!needsPrescription) return;
    api.get("/prescriptions").then(r => {
      setPrescriptions(r.data.prescriptions);
      const first = r.data.prescriptions.find(p => usable(p, pharmacy?.id));
      if (first) setRxId(first.prescription_id);
    }).catch(() => {});
  }, [needsPrescription, pharmacy?.id]);

  if (!items.length) {
    return <div className="container page"><EmptyState icon={ShoppingBag} title="Your cart is empty" action={<Link className="btn btn-primary" to="/search">Browse medicines</Link>} /></div>;
  }

  // Only prescriptions verified by this cart's pharmacy, and not expired, can be used.
  const verified = prescriptions.filter(p => usable(p, pharmacy.id));
  const pending = prescriptions.filter(p => p.verification_status === "PENDING" && p.pharmacy_id === pharmacy.id).length;
  const blocked = needsPrescription && !rxId;

  const place = async e => {
    e.preventDefault();
    setError("");
    if (!address.trim()) return setError("Enter where we should deliver, such as Hostel A, Room 204.");
    if (blocked) return setError("Select a verified prescription to continue.");
    setLoading(true);
    try {
      const { data } = await api.post("/orders", {
        pharmacyId: pharmacy.id,
        address: address.trim(),
        ...(pin && { deliveryLat: pin.lat, deliveryLng: pin.lng }),
        paymentMethod: method,
        prescriptionId: needsPrescription ? rxId : undefined,
        items: items.map(i => ({ medicineId: i.medicineId, quantity: i.quantity }))
      });
      // The order exists now (with its stock reserved), so the cart can go.
      clearCart();
      const orderUrl = `/orders/${data.order.order_id}`;
      if (method !== "ONLINE") {
        toast.success("Order placed");
        return navigate(orderUrl);
      }
      if (!data.payment) {
        toast.error(data.paymentError || "Couldn't start the payment. You can pay from the order page.");
        return navigate(orderUrl);
      }
      try {
        const result = await payOnline(data.order.order_id, data.payment);
        if (result === "paid") toast.success("Payment received. Order placed!");
        else toast.info("Order saved. Complete the payment within 30 minutes to keep it.");
      } catch (err) {
        toast.error(errMsg(err, err.message));
      }
      navigate(orderUrl);
    } catch (err) {
      setError(errMsg(err, "Could not place the order."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="container page">
      <div className="page-head"><h1>Checkout</h1></div>
      <form className="two-col" onSubmit={place}>
        <div className="stack">
          <section className="panel">
            <h2>Delivery</h2>
            <AddressPicker value={pin} onChange={setPin} onLabel={label => setAddress(a => (a.trim() ? a : label))} />
            <label className="field">Hostel, room or landmark
              <input value={address} onChange={e => setAddress(e.target.value)} placeholder="Hostel A, Room 204" required />
            </label>
            {!pin && <p className="muted small">Adding a pin lets your delivery partner find you and shows you a live ETA.</p>}
            <label className="field">Phone
              <input value={user?.phone || "Not added yet"} readOnly />
            </label>
            <p className="muted small">Your order comes from <b>{pharmacy.name}</b>.</p>
          </section>

          {needsPrescription && (
            <section className="panel">
              <h2>Prescription</h2>
              {verified.length ? (
                <div className="radio-list">
                  {verified.map(p => (
                    <label key={p.prescription_id} className={`radio-card ${rxId === p.prescription_id ? "is-on" : ""}`}>
                      <input type="radio" name="rx" checked={rxId === p.prescription_id} onChange={() => setRxId(p.prescription_id)} />
                      <FileCheck2 size={20} />
                      <span><b>{p.original_name || `Prescription #${p.prescription_id}`}</b><small>Verified {timeAgo(p.verified_at)}, valid until {shortDate(p.valid_until)}</small></span>
                    </label>
                  ))}
                </div>
              ) : (
                <div className="notice notice-warn">
                  <FileText size={18} />
                  <span>
                    {pending
                      ? `${pending} of your prescriptions ${pending === 1 ? "is" : "are"} still under review. You can check out once one is verified.`
                      : `You need a prescription verified by ${pharmacy.name} for the medicines in your cart.`}{" "}
                    <Link to="/prescription">{pending ? "View prescriptions" : "Upload one"}</Link>
                  </span>
                </div>
              )}
            </section>
          )}

          <section className="panel">
            <h2>Payment</h2>
            <div className="radio-list">
              <label className={`radio-card ${method === "COD" ? "is-on" : ""}`}>
                <input type="radio" name="pay" checked={method === "COD"} onChange={() => setMethod("COD")} />
                <Banknote size={20} /><span><b>Pay on delivery</b><small>Cash or UPI to the delivery partner</small></span>
              </label>
              {onlineAvailable && (
                <label className={`radio-card ${method === "ONLINE" ? "is-on" : ""}`}>
                  <input type="radio" name="pay" checked={method === "ONLINE"} onChange={() => setMethod("ONLINE")} />
                  <CreditCard size={20} /><span><b>Pay online now</b><small>UPI, cards or netbanking through Razorpay (test mode, no real money)</small></span>
                </label>
              )}
            </div>
          </section>
        </div>

        <aside className="summary">
          <h2>Summary</h2>
          {items.map(i => <div className="sum-row" key={i.key}><span>{i.name} × {i.quantity}</span><b>{rupees(i.price * i.quantity)}</b></div>)}
          <div className="sum-row sum-sep"><span>Subtotal</span><b>{rupees(subtotal)}</b></div>
          <div className="sum-row"><span>Delivery</span><b>{rupees(deliveryFee)}</b></div>
          <div className="sum-row sum-total"><span>Total</span><b>{rupees(total)}</b></div>
          <p className="muted small">The final total is confirmed when you place the order.</p>
          {error && <div className="notice notice-bad" role="alert">{error}</div>}
          <button className="btn btn-primary btn-block" disabled={loading || blocked}>{loading ? "Placing order..." : method === "ONLINE" ? `Pay ${rupees(total)}` : "Place order"}</button>
        </aside>
      </form>
    </div>
  );
}
