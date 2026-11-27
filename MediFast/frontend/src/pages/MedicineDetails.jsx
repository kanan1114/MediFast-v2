import React, { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { FileText, Clock, MapPin, ChevronLeft, CheckCircle2 } from "lucide-react";
import api from "../api";
import ProductVisual from "../components/ProductVisual";
import { useAddToCart } from "../components/MedicineCard";
import { Skeleton } from "../components/Skeleton";
import EmptyState from "../components/EmptyState";
import { rupees } from "../utils/format";

export default function MedicineDetails() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const add = useAddToCart();

  useEffect(() => {
    setData(null); setError(false);
    api.get(`/medicines/${id}`).then(r => setData(r.data)).catch(() => setError(true));
  }, [id]);

  if (error) return <div className="container page"><EmptyState title="Medicine not found" action={<Link className="btn btn-primary" to="/search">Back to medicines</Link>}>It may have been removed.</EmptyState></div>;
  if (!data) return <div className="container page"><div className="detail"><Skeleton h={320} r={16} /><div style={{ display: "grid", gap: 14 }}><Skeleton h={18} w="30%" /><Skeleton h={36} w="70%" /><Skeleton h={80} /></div></div></div>;

  const { medicine, pharmacies } = data;
  return (
    <div className="container page">
      <Link to="/search" className="back-link"><ChevronLeft size={18} /> Medicines</Link>
      <div className="detail">
        <div className="detail-visual"><ProductVisual medicine={medicine} size="lg" /></div>
        <div>
          <span className="med-cat">{medicine.category_name}</span>
          <h1>{medicine.name}</h1>
          <p className="lead">{medicine.description}</p>
          <div className={`notice ${medicine.requires_prescription ? "notice-warn" : "notice-good"}`}>
            {medicine.requires_prescription
              ? <><FileText size={18} /><span>Needs a prescription. Upload it and wait for the pharmacist to verify it before you check out. <Link to="/prescription">Upload prescription</Link></span></>
              : <><CheckCircle2 size={18} /><span>No prescription needed.</span></>}
          </div>

          <h2 className="h3">Where to get it</h2>
          {pharmacies.length ? (
            <ul className="avail">
              {pharmacies.map(p => (
                <li key={p.pharmacy_id}>
                  <div>
                    <strong>{p.name}</strong>
                    <small><MapPin size={13} /> {p.location}</small>
                    <small><Clock size={13} /> {p.eta_min}–{p.eta_max} min{p.quantity <= 5 ? `, only ${p.quantity} left` : ""}</small>
                  </div>
                  <div className="avail-buy">
                    <b>{rupees(p.price)}</b>
                    <button className="btn btn-primary btn-sm" onClick={() => add(medicine, p)}>Add to cart</button>
                  </div>
                </li>
              ))}
            </ul>
          ) : <div className="notice notice-bad">Not in stock at any pharmacy right now.</div>}
        </div>
      </div>
    </div>
  );
}
