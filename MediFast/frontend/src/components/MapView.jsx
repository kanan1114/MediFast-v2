
import React, { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { CAMPUS, pharmacyPoint } from "../utils/geo";

const cross =
  '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';

const pharmacyIcon = (p, selected) =>
  L.divIcon({
    className: "pin-wrap",
    html: `<div class="pin ${p.is_open ? "" : "pin-closed"} ${selected ? "pin-selected" : ""}">${cross}</div>`,
    iconSize: [38, 38],
    iconAnchor: [19, 38]
  });

const dotIcon = (cls, label) =>
  L.divIcon({
    className: "pin-wrap",
    html: `<div class="dot ${cls}"><span>${label}</span></div>`,
    iconSize: [16, 16],
    iconAnchor: [8, 8]
  });

/**
 * Leaflet map using OpenStreetMap tiles (no API key required).
 * pharmacies: rows from /api/pharmacies. selectedId highlights one pin.
 */
export default function MapView({
  pharmacies = [],
  selectedId = null,
  onSelect,
  userPos = null,
  campus = CAMPUS,
  height = 420,
  className = "",
  interactive = true
}) {
  const el = useRef(null);
  const map = useRef(null);
  const markers = useRef({});
  const userMarker = useRef(null);
  const fitted = useRef("");

  useEffect(() => {
    const m = L.map(el.current, {
      zoomControl: interactive,
      dragging: interactive,
      scrollWheelZoom: false,
      doubleClickZoom: interactive,
      touchZoom: interactive,
      attributionControl: true
    }).setView([campus.lat, campus.lng], 16);

    // OpenStreetMap tiles - no CARTO API key required.
    L.tileLayer(
      "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
      {
        maxZoom: 19,
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
      }
    ).addTo(m);

    L.marker(
      [campus.lat, campus.lng],
      {
        icon: dotIcon("dot-campus", "You"),
        keyboard: false,
        zIndexOffset: -100
      }
    )
      .addTo(m)
      .bindTooltip(campus.name, {
        direction: "top",
        offset: [0, -8]
      });

    map.current = m;

    const t = setTimeout(() => m.invalidateSize(), 150);

    return () => {
      clearTimeout(t);
      m.remove();
      map.current = null;
      markers.current = {};
      fitted.current = "";
    };
  }, [campus.lat, campus.lng, campus.name, interactive]);

  // Pharmacy pins
  useEffect(() => {
    const m = map.current;
    if (!m) return;

    Object.values(markers.current).forEach(mk => mk.remove());
    markers.current = {};

    const pts = [[campus.lat, campus.lng]];

    pharmacies.forEach(p => {
      const pt = pharmacyPoint(p);
      if (!pt) return;

      pts.push([pt.lat, pt.lng]);

      const mk = L.marker(
        [pt.lat, pt.lng],
        {
          icon: pharmacyIcon(p, p.pharmacy_id === selectedId),
          title: p.name
        }
      )
        .addTo(m)
        .bindTooltip(
          `${p.name}${p.is_open ? "" : " (closed)"}`,
          {
            direction: "top",
            offset: [0, -34]
          }
        );

      if (onSelect) {
        mk.on("click", () => onSelect(p.pharmacy_id));
      }

      markers.current[p.pharmacy_id] = mk;
    });

    const sig = pts.map(p => p.join(",")).join("|");

    if (pts.length > 1 && fitted.current !== sig) {
      m.fitBounds(pts, {
        padding: [50, 50],
        maxZoom: 17
      });

      fitted.current = sig;
    }

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pharmacies, campus.lat, campus.lng]);

  // Selection highlight
  useEffect(() => {
    pharmacies.forEach(p => {
      const mk = markers.current[p.pharmacy_id];
      if (!mk) return;

      const sel = p.pharmacy_id === selectedId;

      mk.setIcon(pharmacyIcon(p, sel));
      mk.setZIndexOffset(sel ? 1000 : 0);

      if (sel && map.current) {
        map.current.panTo(mk.getLatLng(), {
          animate: true
        });
      }
    });

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, pharmacies]);

  // The student's own location, when they allow it
  useEffect(() => {
    const m = map.current;
    if (!m) return;

    if (userMarker.current) {
      userMarker.current.remove();
      userMarker.current = null;
    }

    if (userPos) {
      userMarker.current = L.marker(
        [userPos.lat, userPos.lng],
        {
          icon: dotIcon("dot-user", "Me"),
          keyboard: false
        }
      )
        .addTo(m)
        .bindTooltip("Your location", {
          direction: "top",
          offset: [0, -8]
        });
    }
  }, [userPos]);

  return (
    <div
      ref={el}
      className={`map ${className}`}
      style={{ height }}
      aria-label="Map of nearby pharmacies"
    />
  );
}
