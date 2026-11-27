import React from "react";
import { Link } from "react-router-dom";
import { Plus, FileText } from "lucide-react";
import { useCart } from "../context/CartContext";
import { useToast } from "./Toast";
import ProductVisual from "./ProductVisual";
import { rupees } from "../utils/format";

// Adds a medicine to the cart and reports the result. Used by cards and the detail page.
export function useAddToCart() {
  const { addToCart } = useCart();
  const toast = useToast();
  return (medicine, pharmacy) => {
    const result = addToCart(medicine, pharmacy);
    if (result === "added") toast.success(`${medicine.name} added to cart`);
    if (result === "nopharmacy") toast.error(`${medicine.name} is out of stock right now`);
    return result;
  };
}

export default function MedicineCard({ medicine }) {
  const add = useAddToCart();
  const available = medicine.default_pharmacy_id != null;
  const pharmacy = available
    ? { pharmacy_id: medicine.default_pharmacy_id, name: medicine.default_pharmacy_name, price: medicine.default_price }
    : null;

  return (
    <article className="med-card">
      <Link to={`/medicine/${medicine.medicine_id}`} className="med-visual" aria-label={`View ${medicine.name}`}>
        <ProductVisual medicine={medicine} />
        {medicine.requires_prescription && <span className="rx-tag"><FileText size={12} /> Rx</span>}
      </Link>
      <div className="med-info">
        <span className="med-cat">{medicine.category_name}</span>
        <Link to={`/medicine/${medicine.medicine_id}`}><h3>{medicine.name}</h3></Link>
        <p className="med-sub">
          {available ? `From ${medicine.default_pharmacy_name}` : "Out of stock"}
        </p>
        <div className="med-bottom">
          <strong>{rupees(medicine.default_price ?? medicine.price)}</strong>
          <button
            className="add-btn"
            disabled={!available}
            onClick={() => add(medicine, pharmacy)}
            aria-label={`Add ${medicine.name} to cart`}
          >
            <Plus size={16} /> Add
          </button>
        </div>
      </div>
    </article>
  );
}
