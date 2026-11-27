import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../components/Toast";
import { errMsg } from "../api";

const ROLE = { STUDENT: "Student", PHARMACY: "Pharmacy staff", DELIVERY: "Delivery partner", ADMIN: "Admin" };

export default function Profile() {
  const { user, updateProfile, changePassword } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState({ name: user.name, phone: user.phone || "", hostel: user.hostel || "" });
  const [saving, setSaving] = useState(false);
  const change = e => setForm({ ...form, [e.target.name]: e.target.value });
  const dirty = form.name !== user.name || form.phone !== (user.phone || "") || form.hostel !== (user.hostel || "");

  const save = async e => {
    e.preventDefault();
    setSaving(true);
    try { await updateProfile(form); toast.success("Profile saved"); }
    catch (err) { toast.error(errMsg(err)); }
    finally { setSaving(false); }
  };

  const [pw, setPw] = useState({ currentPassword: "", newPassword: "", confirm: "" });
  const [pwError, setPwError] = useState("");
  const [pwSaving, setPwSaving] = useState(false);
  const changePw = async e => {
    e.preventDefault();
    setPwError("");
    if (pw.newPassword !== pw.confirm) return setPwError("The new passwords don't match.");
    setPwSaving(true);
    try {
      await changePassword({ currentPassword: pw.currentPassword, newPassword: pw.newPassword });
      setPw({ currentPassword: "", newPassword: "", confirm: "" });
      toast.success("Password changed. You've been signed out on other devices.");
    } catch (err) { setPwError(errMsg(err)); }
    finally { setPwSaving(false); }
  };
  const pwField = name => ({ type: "password", value: pw[name], onChange: e => setPw({ ...pw, [name]: e.target.value }), required: true });

  return (
    <div className="container page narrow">
      <div className="profile-head">
        <span className="avatar-lg">{user.name.charAt(0)}</span>
        <div><h1>{user.name}</h1><p className="muted">{user.email}, {ROLE[user.role]}</p></div>
      </div>
      <form className="panel" onSubmit={save}>
        <h2>Your details</h2>
        <label className="field">Name<input name="name" value={form.name} onChange={change} required /></label>
        <label className="field">Phone<input name="phone" value={form.phone} onChange={change} inputMode="tel" /></label>
        {user.role === "STUDENT" && <label className="field">Default delivery address<input name="hostel" value={form.hostel} onChange={change} placeholder="Hostel A, Room 204" /></label>}
        <button className="btn btn-primary" disabled={!dirty || saving}>{saving ? "Saving..." : "Save changes"}</button>
      </form>
      <form className="panel" onSubmit={changePw}>
        <h2>Change password</h2>
        <label className="field">Current password<input {...pwField("currentPassword")} autoComplete="current-password" /></label>
        <div className="field-pair">
          <label className="field">New password<input {...pwField("newPassword")} minLength={8} autoComplete="new-password" /></label>
          <label className="field">Repeat new password<input {...pwField("confirm")} minLength={8} autoComplete="new-password" /></label>
        </div>
        {pwError && <div className="notice notice-bad" role="alert">{pwError}</div>}
        <button className="btn btn-quiet" disabled={pwSaving}>{pwSaving ? "Changing..." : "Change password"}</button>
      </form>
      {user.role === "STUDENT" && (
        <div className="btn-row left"><Link className="btn btn-quiet" to="/orders">Your orders</Link><Link className="btn btn-quiet" to="/prescription">Your prescriptions</Link></div>
      )}
    </div>
  );
}
