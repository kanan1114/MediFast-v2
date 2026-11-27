import React, { Suspense, lazy, useEffect, useRef, useState } from "react";
import { Search, LocateFixed, MapPin, Loader2 } from "lucide-react";
import api, { errMsg } from "../api";
import { getConfig } from "../realtime";
import { CAMPUS } from "../utils/geo";

const LiveMap = lazy(() => import("./LiveMap"));

/**
 * Lets the student choose where the order goes: search for a place, use the phone's
 * location, or click/drag the pin. Calls onChange({ lat, lng }) and, when a place is
 * chosen from the search, onLabel(text) to prefill the address field.
 */
export default function AddressPicker({ value, onChange, onLabel }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [note, setNote] = useState("");
  const [locating, setLocating] = useState(false);
  const [center, setCenter] = useState(CAMPUS);
  const [fit, setFit] = useState(0);
  const typed = useRef(false);

  useEffect(() => { getConfig().then(c => c.maps?.campus && setCenter(c.maps.campus)); }, []);

  // Search 350 ms after the student stops typing.
  useEffect(() => {
    if (!typed.current || q.trim().length < 2) { setResults([]); return; }
    setSearching(true);
    const t = setTimeout(() => {
      api.get("/maps/search", { params: { q: q.trim() } })
        .then(r => { setResults(r.data.places); setNote(r.data.places.length ? "" : "No matches nearby. Drop the pin on the map instead."); })
        .catch(err => { setResults([]); setNote(errMsg(err)); })
        .finally(() => setSearching(false));
    }, 350);
    return () => clearTimeout(t);
  }, [q]);

  const choose = place => {
    onChange({ lat: place.lat, lng: place.lng });
    onLabel?.(place.label);
    setQ(place.label);
    typed.current = false;
    setResults([]);
    setFit(f => f + 1);
  };

  const locate = () => {
    if (!navigator.geolocation) return setNote("This browser can't share its location. Drop the pin on the map.");
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      pos => {
        setLocating(false);
        const p = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        onChange(p);
        setFit(f => f + 1);
        setNote("");
        api.get("/maps/reverse", { params: p }).then(r => r.data.place && onLabel?.(r.data.place.label)).catch(() => {});
      },
      () => { setLocating(false); setNote("Location permission was denied. Search or drop the pin instead."); },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  return (
    <div className="addr-picker">
      <div className="addr-search">
        <Search size={17} aria-hidden="true" />
        <input type="search" value={q} placeholder="Search a hostel, building or street"
          onChange={e => { typed.current = true; setQ(e.target.value); }} aria-label="Search for your delivery location"
          aria-autocomplete="list" aria-expanded={results.length > 0} />
        {searching && <Loader2 size={17} className="spin" aria-label="Searching" />}
      </div>
      {results.length > 0 && (
        <ul className="addr-results" role="listbox">
          {results.map(p => (
            <li key={`${p.lat},${p.lng}`}>
              <button type="button" role="option" aria-selected="false" onClick={() => choose(p)}><MapPin size={15} /> {p.label}</button>
            </li>
          ))}
        </ul>
      )}
      <div className="row-between wrap addr-tools">
        <button type="button" className="btn btn-quiet btn-sm" onClick={locate} disabled={locating}>
          <LocateFixed size={15} /> {locating ? "Finding you..." : "Use my location"}
        </button>
        <small className="muted">{value ? "Drag the pin to your exact building." : "Or tap the map to drop a pin."}</small>
      </div>
      {note && <p className="muted small addr-note">{note}</p>}
      <Suspense fallback={<div className="map skeleton" style={{ height: 230 }} />}>
        <LiveMap destination={value} center={center} onPick={p => { onChange(p); }} height={230} fitKey={fit} label="Choose your delivery point" />
      </Suspense>
    </div>
  );
}
