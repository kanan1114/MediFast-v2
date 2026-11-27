import React, { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { errMsg } from "../api";

const DEMOS = [
  ["Student", "student@medifast.local"],
  ["Pharmacy", "pharmacy@medifast.local"],
  ["Delivery", "delivery@medifast.local"],
  ["Admin", "admin@medifast.local"]
];

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { login } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();

  const submit = async e => {
    e.preventDefault();
    setError(""); setBusy(true);
    try {
      const u = await login(email, password);
      nav(loc.state?.from || (u.role === "PHARMACY" ? "/pharmacy" : u.role === "DELIVERY" ? "/delivery" : u.role === "ADMIN" ? "/admin" : "/"), { replace: true });
    } catch (err) {
      setError(errMsg(err, "Login failed"));
    } finally { setBusy(false); }
  };

  return (
    <div className="auth-page">
      <form className="auth-card" onSubmit={submit}>
        <h1>Welcome back</h1>
        <p className="muted">Log in to order medicines and track deliveries.</p>
        <label className="field">Email<input type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" required /></label>
        <label className="field">Password<input type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" required /></label>
        {error && <div className="notice notice-bad" role="alert">{error}</div>}
        <button className="btn btn-primary btn-block" disabled={busy}>{busy ? "Logging in..." : "Log in"}</button>
        <p className="muted small center">New here? <Link to="/register" className="text-link">Create an account</Link></p>
        <div className="demo-box">
          <small>Demo accounts, password Password@123</small>
          <div className="chips">
            {DEMOS.map(([label, mail]) => (
              <button type="button" key={mail} className="chip" onClick={() => { setEmail(mail); setPassword("Password@123"); }}>{label}</button>
            ))}
          </div>
        </div>
      </form>
    </div>
  );
}
