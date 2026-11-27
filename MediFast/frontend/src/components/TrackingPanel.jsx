import React, { useEffect, useRef, useState } from "react";
import { MapPin, Navigation, Bike, Clock } from "lucide-react";
import api from "../api";
import LiveMap from "./LiveMap";
import { directionsUrl, distanceM, fmtDistance, fmtMinutes, toPoint } from "../utils/geo";
import { timeAgo } from "../utils/format";

const RIDING = ["PICKED_UP", "OUT_FOR_DELIVERY"];

/**
 * Order map for the student: pharmacy, delivery point and, while the order is on its way,
 * the delivery partner moving live with a road ETA.
 * `riderLive` is the latest position from a live "location" event, if any.
 */
export default function TrackingPanel({ order, riderLive }) {
  const pharmacy = toPoint(order.latitude, order.longitude);
  const destination = toPoint(order.delivery_lat, order.delivery_lng);
  const riding = RIDING.includes(order.status);
  const rider = riding ? (riderLive || toPoint(order.partner_lat, order.partner_lng)) : null;
  const riderAt = riderLive?.at || order.partner_location_at;

  const [route, setRoute] = useState(null);
  const lastFrom = useRef(null);

  // The route starts at the rider while they're on the way, otherwise at the pharmacy.
  const from = rider || pharmacy;
  useEffect(() => {
    if (!from || !destination) { setRoute(null); return; }
    // Ask for a new route only when the start point moved more than 40 m.
    if (lastFrom.current && distanceM(lastFrom.current, from) < 40) return;
    lastFrom.current = from;
    api.get("/maps/route", { params: { from: `${from.lat},${from.lng}`, to: `${destination.lat},${destination.lng}` } })
      .then(r => setRoute(r.data.route)).catch(() => {});
  }, [from?.lat, from?.lng, destination?.lat, destination?.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  // Without a pin there's nothing to route to: just show the pharmacy.
  return (
    <section className="panel">
      <div className="row-between wrap">
        <h2>{riding ? "Live tracking" : "Route"}</h2>
        {riding && rider && riderAt && <small className="muted">Rider updated {timeAgo(riderAt)}</small>}
      </div>

      {route && destination && (
        <div className="eta-box">
          {riding ? <Bike size={20} /> : <Clock size={20} />}
          <div>
            <strong>{riding ? (rider ? `Arriving in about ${fmtMinutes(route.duration_s)}` : "On the way") : `${fmtDistance(route.distance_m)} from the pharmacy`}</strong>
            <small>
              {riding ? `${fmtDistance(route.distance_m)} to go` : `About ${fmtMinutes(route.duration_s)} by road once it's picked up`}
              {route.source === "estimate" && " (rough estimate)"}
            </small>
          </div>
        </div>
      )}
      {riding && !rider && <p className="muted small">Your delivery partner's location will appear here once their phone shares it.</p>}

      {(pharmacy || destination) && (
        <LiveMap pharmacy={pharmacy && { ...pharmacy, name: order.pharmacy_name }} destination={destination} rider={rider}
          route={route?.path} estimated={route?.source === "estimate"} height={300}
          fitKey={`${order.status}-${Boolean(rider)}`} label="Order tracking map" />
      )}
      <div className="track-meta">
        <span><MapPin size={15} /> Pickup: {order.pharmacy_name}, {order.pharmacy_location}</span>
        {pharmacy && <a className="text-link" href={directionsUrl(pharmacy.lat, pharmacy.lng)} target="_blank" rel="noreferrer"><Navigation size={14} /> Directions to the pharmacy</a>}
      </div>
    </section>
  );
}
