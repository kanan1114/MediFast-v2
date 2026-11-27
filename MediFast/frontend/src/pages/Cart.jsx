import React from "react";
import { Link } from "react-router-dom";
import { Minus, Plus, Trash2, ShoppingBag, FileText, Store } from "lucide-react";
import { useCart } from "../context/CartContext";
import EmptyState from "../components/EmptyState";
import { rupees } from "../utils/format";

export default function Cart() {
  const { items, pharmacy, needsPrescription, updateQuantity, removeItem, subtotal, deliveryFee, total, MAX_QTY } = useCart();

  if (!items.length) {
    return (
      <div className="container page">
        <EmptyState icon={ShoppingBag} title="Your cart is empty" action={<Link className="btn btn-primary" to="/search">Browse medicines</Link>}>
          Add medicines and they will show up here.
        </EmptyState>
      </div>
    );
  }

  return (
    <div className="container page">
      <div className="page-head"><h1>Cart</h1><p className="inline-note"><Store size={16} /> Ordering from {pharmacy.name}</p></div>
      <div className="two-col">
        <div className="stack">
          {items.map(i => (
            <div className="line" key={i.key}>
              <Link to={`/medicine/${i.medicineId}`} className="line-main">
                <h3>{i.name}</h3>
                <small>{i.category}</small>
                {i.requiresPrescription && <span className="rx-inline"><FileText size={13} /> Prescription needed</span>}
              </Link>
              <div className="qty" role="group" aria-label={`Quantity of ${i.name}`}>
                <button onClick={() => updateQuantity(i.key, i.quantity - 1)} aria-label="Decrease"><Minus size={15} /></button>
                <span>{i.quantity}</span>
                <button onClick={() => updateQuantity(i.key, i.quantity + 1)} disabled={i.quantity >= MAX_QTY} aria-label="Increase"><Plus size={15} /></button>
              </div>
              <strong className="line-price">{rupees(i.price * i.quantity)}</strong>
              <button className="icon-btn" onClick={() => removeItem(i.key)} aria-label={`Remove ${i.name}`}><Trash2 size={17} /></button>
            </div>
          ))}
          {needsPrescription && (
            <div className="notice notice-warn"><FileText size={18} /><span>This cart has prescription medicines. At checkout you will choose a verified prescription. <Link to="/prescription">Upload one now</Link></span></div>
          )}
        </div>
        <aside className="summary">
          <h2>Order summary</h2>
          <div className="sum-row"><span>Subtotal</span><b>{rupees(subtotal)}</b></div>
          <div className="sum-row"><span>Delivery</span><b>{rupees(deliveryFee)}</b></div>
          <div className="sum-row sum-total"><span>Total</span><b>{rupees(total)}</b></div>
          <Link to="/checkout" className="btn btn-primary btn-block">Continue to checkout</Link>
        </aside>
      </div>
    </div>
  );
}
