import React from "react";
import { Link } from "react-router-dom";
import { Clock, MapPin, Footprints, Navigation } from "lucide-react";
import { directionsUrl, fmtDistance, walkMins } from "../utils/geo";

export default function PharmacyCard({ pharmacy, distance, selected, onSelect, compact }) {
  const hasPoint = pharmacy.latitude != null;
  const Wrapper = onSelect ? "button" : "article";
  return (
    <Wrapper
      className={`pharm-card ${selected ? "is-selected" : ""} ${!pharmacy.is_open ? "is-closed" : ""}`}
      onClick={onSelect ? () => onSelect(pharmacy.pharmacy_id) : undefined}
      type={onSelect ? "button" : undefined}
    >
      <span className="pharm-mark" aria-hidden="true">+</span>
      <div className="pharm-body">
        <div className="row-between">
          <h3>{pharmacy.name}</h3>
          <span className={`badge ${pharmacy.is_open ? "badge-good" : "badge-bad"}`}>{pharmacy.is_open ? "Open" : "Closed"}</span>
        </div>
        <p className="pharm-line"><MapPin size={14} /> {pharmacy.location}</p>
        <p className="pharm-line"><Clock size={14} /> Delivers in {pharmacy.eta_min}–{pharmacy.eta_max} min</p>
        {distance != null && (
          <p className="pharm-line"><Footprints size={14} /> {fmtDistance(distance)} away, {walkMins(distance)} min walk</p>
        )}
        {!compact && (
          <div className="pharm-actions">
            <Link className="text-link" to={`/map?focus=${pharmacy.pharmacy_id}`} onClick={e => e.stopPropagation()}>See on map</Link>
            {hasPoint && (
              <a className="text-link" href={directionsUrl(pharmacy.latitude, pharmacy.longitude)} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()}>
                <Navigation size={14} /> Directions
              </a>
            )}
          </div>
        )}
      </div>
    </Wrapper>
  );
}
