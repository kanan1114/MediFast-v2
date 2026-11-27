import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { errMsg } from "../api";

export default function Register() {
  const [form, setForm] = useState({ name: "", email: "", phone: "", password: "", hostel: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { register } = useAuth();
  const nav = useNavigate();
  const change = e => setForm({ ...form, [e.target.name]: e.target.value });

  const submit = async e => {
    e.preventDefault();
    setError(""); setBusy(true);
    try { await register(form); nav("/"); }
    catch (err) { setError(errMsg(err, "Registration failed")); }
    finally { setBusy(false); }
  };

  return (
    <div className="auth-page">
      <form className="auth-card" onSubmit={submit}>
        <h1>Create your account</h1>
        <p className="muted">It takes under a minute.</p>
        <label className="field">Name<input name="name" value={form.name} onChange={change} autoComplete="name" required /></label>
        <label className="field">Email<input name="email" type="email" value={form.email} onChange={change} autoComplete="email" required /></label>
        <div className="field-pair">
          <label className="field">Phone<input name="phone" value={form.phone} onChange={change} inputMode="tel" /></label>
          <label className="field">Hostel<input name="hostel" value={form.hostel} onChange={change} placeholder="Hostel A, Room 204" /></label>
        </div>
        <label className="field">Password<input name="password" type="password" value={form.password} onChange={change} minLength={8} autoComplete="new-password" required />
          <small className="muted">At least 8 characters</small>
        </label>
        {error && <div className="notice notice-bad" role="alert">{error}</div>}
        <button className="btn btn-primary btn-block" disabled={busy}>{busy ? "Creating..." : "Create account"}</button>
        <p className="muted small center">Already have an account? <Link to="/login" className="text-link">Log in</Link></p>
      </form>
    </div>
  );
}
