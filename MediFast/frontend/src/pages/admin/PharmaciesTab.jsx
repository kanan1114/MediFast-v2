import React, { Suspense, lazy, useState } from "react";
import { Plus, Pencil, Store } from "lucide-react";
import api, { errMsg } from "../../api";
import Modal from "../../components/Modal";
import EmptyState from "../../components/EmptyState";
import { useToast } from "../../components/Toast";
import { rupees } from "../../utils/format";
import { CAMPUS } from "../../utils/geo";
import { useList, useForm, ActiveBadge, FormFooter, changed } from "./shared";

const NUMERIC = ["latitude", "longitude", "eta_min", "eta_max", "delivery_fee"];
const LiveMap = lazy(() => import("../../components/LiveMap"));

function PharmacyForm({ pharmacy, onDone, onCancel }) {
  const isNew = !pharmacy;
  const start = isNew
    ? { name: "", location: "", latitude: CAMPUS?.lat ?? "", longitude: CAMPUS?.lng ?? "", eta_min: 10, eta_max: 15, delivery_fee: 10 }
    : Object.fromEntries(["name", "location", ...NUMERIC].map(k => [k, pharmacy[k] ?? ""]));

  const form = useForm(start, async v => {
    const body = Object.fromEntries(Object.entries(v).map(([k, val]) => [k, NUMERIC.includes(k) ? (val === "" ? null : Number(val)) : val]));
    if (isNew) await api.post("/admin/pharmacies", body);
    else {
      const diff = changed(pharmacy, v, NUMERIC);
      if (Object.keys(diff).length) await api.patch(`/admin/pharmacies/${pharmacy.pharmacy_id}`, diff);
    }
    onDone(isNew ? "Pharmacy added. Its staff can now set stock levels." : "Pharmacy updated");
  });

  return (
    <form onSubmit={form.onSubmit} className="stack">
      <label className="field">Name<input {...form.bind("name")} required /></label>
      <label className="field">Address or landmark<input {...form.bind("location")} required /></label>
      <div className="field-pair">
        <label className="field">Latitude<input type="number" step="any" {...form.bind("latitude")} /></label>
        <label className="field">Longitude<input type="number" step="any" {...form.bind("longitude")} /></label>
      </div>
      <div className="field-pair three">
        <label className="field">Min. ETA (min)<input type="number" min="1" {...form.bind("eta_min")} required /></label>
        <label className="field">Max. ETA (min)<input type="number" min="1" {...form.bind("eta_max")} required /></label>
        <label className="field">Delivery fee (₹)<input type="number" min="0" step="1" {...form.bind("delivery_fee")} required /></label>
      </div>
      <Suspense fallback={<div className="map skeleton" style={{ height: 200 }} />}>
        <LiveMap
          pharmacy={form.values.latitude !== "" && form.values.longitude !== "" ? { lat: Number(form.values.latitude), lng: Number(form.values.longitude), name: form.values.name } : null}
          onPick={p => { form.set("latitude", p.lat.toFixed(6)); form.set("longitude", p.lng.toFixed(6)); }}
          height={200} fitKey="open" label="Click to set the pharmacy's location" />
      </Suspense>
      <p className="muted small">Click the map to place the pharmacy, or type the coordinates.</p>
      <FormFooter error={form.error} saving={form.saving} onCancel={onCancel} label={isNew ? "Add pharmacy" : "Save"} />
    </form>
  );
}

export default function PharmaciesTab() {
  const toast = useToast();
  const [pharmacies, reload] = useList("/admin/pharmacies", "pharmacies");
  const [editing, setEditing] = useState(null);

  const toggle = async p => {
    try {
      await api.patch(`/admin/pharmacies/${p.pharmacy_id}`, { is_active: !p.is_active });
      toast.success(p.is_active ? `${p.name} is hidden from students` : `${p.name} is live again`);
      reload();
    } catch (err) { toast.error(errMsg(err)); }
  };
  const done = msg => { setEditing(null); toast.success(msg); reload(); };

  return (
    <>
      <div className="toolbar">
        <p className="muted">Deactivating hides a pharmacy from students. Its order history is kept.</p>
        <button className="btn btn-primary btn-sm grow-right" onClick={() => setEditing("new")}><Plus size={15} /> Add pharmacy</button>
      </div>
      {pharmacies === null ? <div className="skeleton" style={{ height: 160, borderRadius: 14 }} /> : pharmacies.length ? (
        <div className="panel flush">
          <div className="data-table">
            <div className="data-row head pharmacies"><span>Pharmacy</span><span>Delivery</span><span>Activity</span><span>Status</span><span /></div>
            {pharmacies.map(p => (
              <div className={`data-row pharmacies ${p.is_active ? "" : "is-off"}`} key={p.pharmacy_id}>
                <span className="cell-main"><b>{p.name}</b><small>{p.location}</small></span>
                <span>{p.eta_min}–{p.eta_max} min<small>Fee {rupees(p.delivery_fee)}</small></span>
                <span>{p.order_count} orders<small>{p.staff_count} staff</small></span>
                <span className="badge-stack">
                  <ActiveBadge active={p.is_active} />
                  {p.is_active && <small>{p.is_open ? "Open now" : "Closed now"}</small>}
                </span>
                <span className="cell-actions">
                  <button className="icon-btn" onClick={() => setEditing(p)} aria-label={`Edit ${p.name}`}><Pencil size={16} /></button>
                  <button className="btn btn-quiet btn-sm" onClick={() => toggle(p)}>{p.is_active ? "Deactivate" : "Activate"}</button>
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : <EmptyState icon={Store} title="No pharmacies yet">Add the first pharmacy to start taking orders.</EmptyState>}

      {editing && (
        <Modal title={editing === "new" ? "Add a pharmacy" : `Edit ${editing.name}`} onClose={() => setEditing(null)}>
          <PharmacyForm pharmacy={editing === "new" ? null : editing} onDone={done} onCancel={() => setEditing(null)} />
        </Modal>
      )}
    </>
  );
}
