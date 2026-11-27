import React, { useEffect, useMemo, useState } from "react";
import { Plus, Pencil, Pill, FileText } from "lucide-react";
import api, { errMsg } from "../../api";
import Modal from "../../components/Modal";
import EmptyState from "../../components/EmptyState";
import { useToast } from "../../components/Toast";
import { rupees } from "../../utils/format";
import { useList, useForm, ActiveBadge, FormFooter, changed } from "./shared";

function MedicineForm({ medicine, categories, onDone, onCancel }) {
  const isNew = !medicine;
  const start = isNew
    ? { name: "", price: "", category_id: categories[0]?.category_id ?? "", description: "", requires_prescription: false }
    : { name: medicine.name, price: medicine.price, category_id: medicine.category_id, description: medicine.description || "", requires_prescription: medicine.requires_prescription };

  const form = useForm(start, async v => {
    const body = { ...v, price: Number(v.price), category_id: Number(v.category_id) };
    if (isNew) {
      if (!body.description) delete body.description;
      await api.post("/admin/medicines", body);
    } else {
      const diff = changed(medicine, body, ["price", "category_id"]);
      if (Object.keys(diff).length) await api.patch(`/admin/medicines/${medicine.medicine_id}`, diff);
    }
    onDone(isNew ? "Medicine added. Pharmacies can now stock it." : "Medicine updated");
  });

  return (
    <form onSubmit={form.onSubmit} className="stack">
      <label className="field">Name<input {...form.bind("name")} required /></label>
      <div className="field-pair">
        <label className="field">Base price (₹)<input type="number" min="1" step="0.5" {...form.bind("price")} required /></label>
        <label className="field">Category
          <select {...form.bind("category_id")}>
            {categories.map(c => <option key={c.category_id} value={c.category_id}>{c.name}</option>)}
          </select>
        </label>
      </div>
      <label className="field">Description<textarea rows={3} {...form.bind("description")} /></label>
      <label className="check">
        <input type="checkbox" checked={!!form.values.requires_prescription} onChange={e => form.set("requires_prescription", e.target.checked)} />
        Needs a verified prescription
      </label>
      <p className="muted small">Pharmacies can set their own price for it from their stock page.</p>
      <FormFooter error={form.error} saving={form.saving} onCancel={onCancel} label={isNew ? "Add medicine" : "Save"} />
    </form>
  );
}

export default function MedicinesTab() {
  const toast = useToast();
  const [medicines, reload] = useList("/admin/medicines", "medicines");
  const [categories, setCategories] = useState([]);
  const [filter, setFilter] = useState("");
  const [editing, setEditing] = useState(null);

  useEffect(() => { api.get("/categories").then(r => setCategories(r.data.categories)).catch(() => {}); }, []);

  const shown = useMemo(
    () => (medicines || []).filter(m => m.name.toLowerCase().includes(filter.toLowerCase())),
    [medicines, filter]
  );

  const toggle = async m => {
    try {
      await api.patch(`/admin/medicines/${m.medicine_id}`, { is_active: !m.is_active });
      toast.success(m.is_active ? `${m.name} removed from the catalogue` : `${m.name} is back in the catalogue`);
      reload();
    } catch (err) { toast.error(errMsg(err)); }
  };
  const done = msg => { setEditing(null); toast.success(msg); reload(); };

  return (
    <>
      <div className="toolbar">
        <input className="plain-input" type="search" placeholder="Filter medicines" value={filter} onChange={e => setFilter(e.target.value)} aria-label="Filter medicines" />
        <button className="btn btn-primary btn-sm grow-right" onClick={() => setEditing("new")} disabled={!categories.length}><Plus size={15} /> Add medicine</button>
      </div>
      {medicines === null ? <div className="skeleton" style={{ height: 160, borderRadius: 14 }} /> : shown.length ? (
        <div className="panel flush">
          <div className="data-table">
            <div className="data-row head medicines"><span>Medicine</span><span>Price</span><span>Stock (all pharmacies)</span><span>Status</span><span /></div>
            {shown.map(m => (
              <div className={`data-row medicines ${m.is_active ? "" : "is-off"}`} key={m.medicine_id}>
                <span className="cell-main">
                  <b>{m.name}{m.requires_prescription && <span className="rx-inline"><FileText size={12} /> Rx</span>}</b>
                  <small>{m.category_name}</small>
                </span>
                <span>{rupees(m.price)}</span>
                <span className={m.total_stock === 0 ? "warn-text" : ""}>{m.total_stock}</span>
                <span><ActiveBadge active={m.is_active} /></span>
                <span className="cell-actions">
                  <button className="icon-btn" onClick={() => setEditing(m)} aria-label={`Edit ${m.name}`}><Pencil size={16} /></button>
                  <button className="btn btn-quiet btn-sm" onClick={() => toggle(m)}>{m.is_active ? "Deactivate" : "Activate"}</button>
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : <EmptyState icon={Pill} title="No medicines match">Try a different name.</EmptyState>}

      {editing && (
        <Modal title={editing === "new" ? "Add a medicine" : `Edit ${editing.name}`} onClose={() => setEditing(null)}>
          <MedicineForm medicine={editing === "new" ? null : editing} categories={categories} onDone={done} onCancel={() => setEditing(null)} />
        </Modal>
      )}
    </>
  );
}
