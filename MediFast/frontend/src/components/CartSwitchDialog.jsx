import React from "react";
import { useCart } from "../context/CartContext";
import Modal from "./Modal";

export default function CartSwitchDialog() {
  const { pending, items, confirmSwitch, cancelSwitch } = useCart();
  if (!pending) return null;
  return (
    <Modal title="Start a new cart?" onClose={cancelSwitch}>
      <p className="muted">
        Your cart has items from <b>{items[0]?.pharmacyName}</b>. Each order comes from one pharmacy, so adding
        {" "}<b>{pending.medicine.name}</b> from <b>{pending.pharmacy.name}</b> will replace your current cart.
      </p>
      <div className="btn-row">
        <button className="btn btn-quiet" onClick={cancelSwitch}>Keep current cart</button>
        <button className="btn btn-primary" onClick={confirmSwitch}>Replace cart</button>
      </div>
    </Modal>
  );
}
