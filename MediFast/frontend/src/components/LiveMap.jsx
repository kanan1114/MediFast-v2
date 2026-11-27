
import React, { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { CAMPUS } from "../utils/geo";

const svg = path => `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;

const ICONS = {
  pharmacy: L.divIcon({
    className: "pin-wrap",
    html: `<div class="pin">${svg('<path d="M12 5v14M5 12h14"/>')}</div>`,
    iconSize: [38, 38],
    iconAnchor: [19, 38]
  }),
  destination: L.divIcon({
    className: "pin-wrap",
    html: `<div class="pin pin-home">${svg('<path d="M4 11l8-6 8 6v8a1 1 0 0 1-1 1h-4v-5h-6v5H5a1 1 0 0 1-1-1z"/>')}</div>`,
    iconSize: [38, 38],
    iconAnchor: [19, 38]
  }),
  rider: L.divIcon({
    className: "pin-wrap",
    html: `<div class="rider">${svg('<circle cx="6" cy="17" r="3"/><circle cx="18" cy="17" r="3"/><path d="M6 17l4-8h5l3 8M10 9l2-3h2"/>')}</div>`,
    iconSize: [34, 34],
    iconAnchor: [17, 17]
  })
};

/**
 * A Leaflet map showing:
 * pharmacy, destination, rider - {lat, lng} points
 * route - [[lat, lng], ...] line to draw
 *
 * Uses OpenStreetMap tiles (no API key required).
 */
export default function LiveMap({
  pharmacy,
  destination,
  rider,
  route,
  estimated = false,
  onPick,
  center,
  height = 300,
  label = "Map",
  fitKey
}) {
  const el = useRef(null);
  const map = useRef(null);
  const layers = useRef({});
  const pick = useRef(onPick);

  pick.current = onPick;

  useEffect(() => {
    const start = center || destination || pharmacy || CAMPUS;

    const m = L.map(el.current, {
      scrollWheelZoom: false
    }).setView([start.lat, start.lng], 16);

    // OpenStreetMap tiles - no CARTO API key required
    L.tileLayer(
      "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
      {
        maxZoom: 19,
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
      }
    ).addTo(m);

    m.on("click", e =>
      pick.current?.({
        lat: e.latlng.lat,
        lng: e.latlng.lng
      })
    );

    map.current = m;

    const t = setTimeout(() => m.invalidateSize(), 150);

    return () => {
      clearTimeout(t);
      m.remove();
      map.current = null;
      layers.current = {};
    };

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Creates, moves or removes one marker.
  const place = (name, point, options = {}) => {
    const m = map.current;
    const existing = layers.current[name];

    if (!point) {
      existing?.remove();
      delete layers.current[name];
      return;
    }

    if (existing) {
      existing.setLatLng([point.lat, point.lng]);
      return;
    }

    const mk = L.marker(
      [point.lat, point.lng],
      {
        icon: ICONS[name],
        keyboard: false,
        ...options
      }
    ).addTo(m);

    if (options.title) {
      mk.bindTooltip(options.title, {
        direction: "top",
        offset: [0, name === "rider" ? -16 : -34]
      });
    }

    if (options.draggable) {
      mk.on("dragend", () => {
        const p = mk.getLatLng();
        pick.current?.({
          lat: p.lat,
          lng: p.lng
        });
      });
    }

    layers.current[name] = mk;
  };

  useEffect(() => {
    place("pharmacy", pharmacy, {
      title: pharmacy?.name || "Pharmacy"
    });
  }, [pharmacy?.lat, pharmacy?.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    place("destination", destination, {
      title: "Delivery point",
      draggable: Boolean(onPick)
    });
  }, [destination?.lat, destination?.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    place("rider", rider, {
      title: "Delivery partner",
      zIndexOffset: 1000
    });
  }, [rider?.lat, rider?.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    layers.current.route?.remove();
    delete layers.current.route;

    if (route?.length > 1) {
      layers.current.route = L.polyline(route, {
        color: "#0b6b57",
        weight: 5,
        opacity: 0.85,
        dashArray: estimated ? "8 10" : null
      }).addTo(map.current);
    }
  }, [route, estimated]);

  // Zoom to show everything when fitKey changes.
  useEffect(() => {
    const pts = [pharmacy, destination, rider]
      .filter(Boolean)
      .map(p => [p.lat, p.lng]);

    if (pts.length > 1) {
      map.current.fitBounds(pts, {
        padding: [40, 40],
        maxZoom: 17
      });
    } else if (pts.length === 1) {
      map.current.setView(pts[0], 17);
    }

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey]);

  return (
    <div
      ref={el}
      className="map"
      style={{ height }}
      role="region"
      aria-label={label}
    />
  );
}
