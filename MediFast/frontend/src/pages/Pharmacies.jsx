import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import api from "../api";
import PharmacyCard from "../components/PharmacyCard";
import { Skeleton } from "../components/Skeleton";
import { CAMPUS, distanceM, pharmacyPoint } from "../utils/geo";

export default function Pharmacies() {
  const [items, setItems] = useState(null);
  useEffect(() => { api.get("/pharmacies").then(r => setItems(r.data.pharmacies)).catch(() => setItems([])); }, []);

  const sorted = useMemo(() => (items || []).map(p => {
    const pt = pharmacyPoint(p);
    return { p, d: pt ? distanceM(CAMPUS, pt) : null };
  }).sort((a, b) => (a.d ?? 1e9) - (b.d ?? 1e9)), [items]);

  return (
    <div className="container page">
      <div className="page-head">
        <h1>Pharmacies</h1>
        <p>Every pharmacy that delivers to campus, with how long a delivery takes. <Link className="text-link" to="/map">View them on the map</Link></p>
      </div>
      {items === null ? (
        <div className="pharm-grid"><Skeleton h={150} r={16} /><Skeleton h={150} r={16} /><Skeleton h={150} r={16} /></div>
      ) : (
        <div className="pharm-grid">{sorted.map(({ p, d }) => <PharmacyCard key={p.pharmacy_id} pharmacy={p} distance={d} />)}</div>
      )}
    </div>
  );
}
