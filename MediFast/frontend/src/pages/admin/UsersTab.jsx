import React, { useEffect, useState } from "react";
import { UserPlus, Pencil, Users } from "lucide-react";
import api, { errMsg } from "../../api";
import Modal from "../../components/Modal";
import EmptyState from "../../components/EmptyState";
import { useToast } from "../../components/Toast";
import { useAuth } from "../../context/AuthContext";
import { useList, useForm, ActiveBadge, FormFooter, changed } from "./shared";

export const ROLE_LABEL = { STUDENT: "Student", PHARMACY: "Pharmacy staff", DELIVERY: "Delivery partner", ADMIN: "Admin" };

function UserForm({ user, pharmacies, onDone, onCancel }) {
  const isNew = !user;
  const start = isNew
    ? { name: "", email: "", password: "", phone: "", role: "PHARMACY", pharmacy_id: pharmacies[0]?.pharmacy_id ?? "" }
    : { name: user.name, phone: user.phone || "", role: user.role, pharmacy_id: user.pharmacy_id ?? "" };

  const form = useForm(start, async v => {
    const body = { ...v, pharmacy_id: v.role === "PHARMACY" && v.pharmacy_id ? Number(v.pharmacy_id) : null };
    if (isNew) {
      if (!body.phone) delete body.phone;
      await api.post("/admin/users", body);
    } else {
      const diff = changed({ ...user, pharmacy_id: user.pharmacy_id ?? null }, body, ["pharmacy_id"]);
      if (Object.keys(diff).length) await api.patch(`/admin/users/${user.user_id}`, diff);
    }
    onDone(isNew ? "Account created" : "User updated");
  });

  return (
    <form onSubmit={form.onSubmit} className="stack">
      <label className="field">Name<input {...form.bind("name")} required /></label>
      {isNew && (
        <div className="field-pair">
          <label className="field">Email<input type="email" {...form.bind("email")} required /></label>
          <label className="field">Temporary password<input type="text" {...form.bind("password")} minLength={8} required /></label>
        </div>
      )}
      <div className="field-pair">
        <label className="field">Role
          <select {...form.bind("role")}>
            {Object.entries(ROLE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        <label className="field">Phone<input {...form.bind("phone")} inputMode="tel" /></label>
      </div>
      {form.values.role === "PHARMACY" && (
        <label className="field">Works at
          <select {...form.bind("pharmacy_id")} required>
            {pharmacies.map(p => <option key={p.pharmacy_id} value={p.pharmacy_id}>{p.name}</option>)}
          </select>
        </label>
      )}
      {isNew && <p className="muted small">Share the temporary password with them. They can change it from their profile.</p>}
      <FormFooter error={form.error} saving={form.saving} onCancel={onCancel} label={isNew ? "Create account" : "Save"} />
    </form>
  );
}

export default function UsersTab() {
  const toast = useToast();
  const { user: me } = useAuth();
  const [role, setRole] = useState("");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [users, reload] = useList("/admin/users", "users", { role: role || undefined, search: query || undefined });
  const [pharmacies, setPharmacies] = useState([]);
  const [editing, setEditing] = useState(null); // null, "new" or a user

  useEffect(() => { api.get("/admin/pharmacies").then(r => setPharmacies(r.data.pharmacies)).catch(() => {}); }, []);
  useEffect(() => { const id = setTimeout(() => setQuery(search.trim()), 300); return () => clearTimeout(id); }, [search]);

  const toggle = async u => {
    try {
      await api.patch(`/admin/users/${u.user_id}`, { is_active: !u.is_active });
      toast.success(u.is_active ? `${u.name} can no longer sign in` : `${u.name} is active again`);
      reload();
    } catch (err) { toast.error(errMsg(err)); }
  };
  const done = msg => { setEditing(null); toast.success(msg); reload(); };

  return (
    <>
      <div className="toolbar">
        <input className="plain-input" type="search" placeholder="Search name or email" value={search} onChange={e => setSearch(e.target.value)} aria-label="Search users" />
        <select value={role} onChange={e => setRole(e.target.value)} aria-label="Role">
          <option value="">All roles</option>
          {Object.entries(ROLE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <button className="btn btn-primary btn-sm grow-right" onClick={() => setEditing("new")}><UserPlus size={15} /> Add staff account</button>
      </div>

      {users === null ? <div className="skeleton" style={{ height: 160, borderRadius: 14 }} /> : users.length ? (
        <div className="panel flush">
          <div className="data-table">
            <div className="data-row head users"><span>Name</span><span>Role</span><span>Status</span><span /></div>
            {users.map(u => (
              <div className={`data-row users ${u.is_active ? "" : "is-off"}`} key={u.user_id}>
                <span className="cell-main"><b>{u.name}</b><small>{u.email}{u.phone ? ` · ${u.phone}` : ""}</small></span>
                <span>{ROLE_LABEL[u.role]}{u.pharmacy_name && <small>{u.pharmacy_name}</small>}</span>
                <span><ActiveBadge active={u.is_active} /></span>
                <span className="cell-actions">
                  <button className="icon-btn" onClick={() => setEditing(u)} aria-label={`Edit ${u.name}`}><Pencil size={16} /></button>
                  {u.user_id !== me.user_id && (
                    <button className="btn btn-quiet btn-sm" onClick={() => toggle(u)}>{u.is_active ? "Deactivate" : "Activate"}</button>
                  )}
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : <EmptyState icon={Users} title="No users match">Try a different search or role.</EmptyState>}

      {editing && (
        <Modal title={editing === "new" ? "New staff account" : `Edit ${editing.name}`} onClose={() => setEditing(null)}>
          <UserForm user={editing === "new" ? null : editing} pharmacies={pharmacies} onDone={done} onCancel={() => setEditing(null)} />
        </Modal>
      )}
    </>
  );
}
