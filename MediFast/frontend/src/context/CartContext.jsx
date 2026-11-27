import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import api from "../api";

const CartContext = createContext(null);
const MAX_QTY = 10;

export function CartProvider({ children }) {
  const [items, setItems] = useState(() => {
    try { return JSON.parse(localStorage.getItem("medifast_cart")) || []; } catch { return []; }
  });
  // Set when the student adds from a different pharmacy than the one already in the cart.
  const [pending, setPending] = useState(null);

  const save = next => {
    setItems(next);
    try { localStorage.setItem("medifast_cart", JSON.stringify(next)); } catch { /* storage unavailable */ }
  };

  const toLine = (medicine, pharmacy) => ({
    key: String(medicine.medicine_id),
    medicineId: medicine.medicine_id,
    name: medicine.name,
    category: medicine.category_name,
    price: Number(pharmacy.price ?? medicine.price),
    quantity: 1,
    requiresPrescription: !!medicine.requires_prescription,
    pharmacyId: pharmacy.pharmacy_id,
    pharmacyName: pharmacy.name
  });

  // A cart belongs to one pharmacy, because an order is fulfilled by one pharmacy.
  // Returns "added", "conflict" (needs confirmation) or "nopharmacy".
  const addToCart = (medicine, pharmacy) => {
    if (!pharmacy?.pharmacy_id) return "nopharmacy";
    if (items.length && items[0].pharmacyId !== pharmacy.pharmacy_id) {
      setPending({ medicine, pharmacy });
      return "conflict";
    }
    const existing = items.find(i => i.key === String(medicine.medicine_id));
    if (existing) {
      save(items.map(i => (i === existing ? { ...i, quantity: Math.min(MAX_QTY, i.quantity + 1) } : i)));
    } else {
      save([...items, toLine(medicine, pharmacy)]);
    }
    return "added";
  };

  const confirmSwitch = () => {
    if (pending) save([toLine(pending.medicine, pending.pharmacy)]);
    setPending(null);
  };
  const cancelSwitch = () => setPending(null);

  const updateQuantity = (key, quantity) => {
    if (quantity <= 0) save(items.filter(i => i.key !== key));
    else save(items.map(i => (i.key === key ? { ...i, quantity: Math.min(MAX_QTY, quantity) } : i)));
  };
  const removeItem = key => save(items.filter(i => i.key !== key));
  const clearCart = () => save([]);

  // The delivery fee is set per pharmacy. This is a preview; the server calculates the final total.
  const cartPharmacyId = items[0]?.pharmacyId;
  const [fee, setFee] = useState(null);
  useEffect(() => {
    if (!cartPharmacyId) { setFee(null); return; }
    let live = true;
    api.get(`/pharmacies/${cartPharmacyId}`)
      .then(r => live && setFee(Number(r.data.pharmacy.delivery_fee)))
      .catch(() => live && setFee(null));
    return () => { live = false; };
  }, [cartPharmacyId]);

  const subtotal = useMemo(() => items.reduce((sum, i) => sum + i.price * i.quantity, 0), [items]);
  const deliveryFee = items.length ? fee ?? 0 : 0;
  const total = subtotal + deliveryFee;
  const count = items.reduce((sum, i) => sum + i.quantity, 0);
  const pharmacy = items.length ? { id: items[0].pharmacyId, name: items[0].pharmacyName } : null;
  const needsPrescription = items.some(i => i.requiresPrescription);

  return (
    <CartContext.Provider
      value={{
        items, pharmacy, needsPrescription, pending, addToCart, confirmSwitch, cancelSwitch,
        updateQuantity, removeItem, clearCart, subtotal, deliveryFee, total, count, MAX_QTY
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export const useCart = () => useContext(CartContext);
