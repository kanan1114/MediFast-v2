import React, { useEffect, useMemo, useState } from "react";
import { useSearchParams, Link } from "react-router-dom";
import { Locate, Navigation, Clock, Footprints, Store } from "lucide-react";
import api from "../api";
import MapView from "../components/MapView";
import PharmacyCard from "../components/PharmacyCard";
import { Skeleton } from "../components/Skeleton";
import { useToast } from "../components/Toast";
import { CAMPUS, distanceM, directionsUrl, fmtDistance, pharmacyPoint, walkMins } from "../utils/geo";

export default function MapPage() {
  const [params] = useSearchParams();
  const toast = useToast();
  const [pharmacies, setPharmacies] = useState(null);
  const [selectedId, setSelectedId] = useState(Number(params.get("focus")) || null);
  const [userPos, setUserPos] = useState(null);
  const [locating, setLocating] = useState(false);
  const [onlyOpen, setOnlyOpen] = useState(false);

  useEffect(() => {
    api.get("/pharmacies").then(r => setPharmacies(r.data.pharmacies)).catch(() => { setPharmacies([]); toast.error("Couldn't load pharmacies."); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const origin = userPos || CAMPUS;
  const rows = useMemo(() => (pharmacies || [])
    .filter(p => !onlyOpen || p.is_open)
    .map(p => { const pt = pharmacyPoint(p); return { p, d: pt ? distanceM(origin, pt) : null }; })
    .sort((a, b) => (a.d ?? 1e9) - (b.d ?? 1e9)), [pharmacies, origin, onlyOpen]);

  const selected = rows.find(r => r.p.pharmacy_id === selectedId);

  const locate = () => {
    if (!navigator.geolocation) return toast.error("Your browser can't share its location.");
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      pos => { setUserPos({ lat: pos.coords.latitude, lng: pos.coords.longitude }); setLocating(false); toast.success("Distances now start from your location"); },
      () => { setLocating(false); toast.error("Location is blocked. Allow it in your browser to see distances from you."); },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  return (
    <div className="container page">
      <div className="page-head">
        <h1>Pharmacy map</h1>
        <p>Tap a pin or a pharmacy to see the distance and walking directions.</p>
      </div>

      <div className="toolbar">
        <button className="btn btn-quiet" onClick={locate} disabled={locating}><Locate size={17} /> {locating ? "Locating..." : userPos ? "Update my location" : "Use my location"}</button>
        <label className="check"><input type="checkbox" checked={onlyOpen} onChange={e => setOnlyOpen(e.target.checked)} /> Open now</label>
        <span className="muted small grow-right">Distances from {userPos ? "you" : "campus"}</span>
      </div>

      {pharmacies === null ? <Skeleton h={460} r={16} /> : (
        <div className="map-layout">
          <div className="map-col">
            <MapView pharmacies={rows.map(r => r.p)} selectedId={selectedId} onSelect={setSelectedId} userPos={userPos} height={460} />
            {selected && (
              <div className="map-sheet">
                <div>
                  <h3>{selected.p.name}</h3>
                  <p className="pharm-line"><Clock size={14} /> Delivers in {selected.p.eta_min}–{selected.p.eta_max} min</p>
                  {selected.d != null && <p className="pharm-line"><Footprints size={14} /> {fmtDistance(selected.d)}, about {walkMins(selected.d)} min on foot</p>}
                </div>
                <div className="btn-row tight">
                  <Link to="/search" className="btn btn-quiet btn-sm"><Store size={15} /> Browse medicines</Link>
                  {selected.p.latitude != null && (
                    <a className="btn btn-primary btn-sm" href={directionsUrl(selected.p.latitude, selected.p.longitude)} target="_blank" rel="noreferrer"><Navigation size={15} /> Directions</a>
                  )}
                </div>
              </div>
            )}
          </div>
          <div className="map-list">
            {rows.length ? rows.map(({ p, d }) => (
              <PharmacyCard key={p.pharmacy_id} pharmacy={p} distance={d} selected={p.pharmacy_id === selectedId} onSelect={setSelectedId} compact />
            )) : <p className="muted">No pharmacies match.</p>}
          </div>
        </div>
      )}
    </div>
  );
}
