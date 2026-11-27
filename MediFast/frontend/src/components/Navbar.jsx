import React from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { ShoppingBag, LogOut, Home, Search, MapPinned, LayoutDashboard, UserRound, FileText } from "lucide-react";
import { useCart } from "../context/CartContext";
import { useAuth } from "../context/AuthContext";
import NotificationBell from "./NotificationBell";
import { disconnectRealtime } from "../realtime";

const Logo = () => (
  <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden="true">
    <g transform="rotate(-35 16 16)">
      <rect x="2" y="9" width="28" height="14" rx="7" fill="#fff" stroke="#0b6b57" strokeWidth="2" />
      <path d="M9 9h7v14H9a7 7 0 0 1 0-14z" fill="#0b6b57" />
      <circle cx="23" cy="16" r="1.5" fill="#f2a31b" />
    </g>
  </svg>
);

const dashPath = role => (role === "PHARMACY" ? "/pharmacy" : role === "DELIVERY" ? "/delivery" : role === "ADMIN" ? "/admin" : null);

export default function Navbar() {
  const { count } = useCart();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const dash = user && dashPath(user.role);
  const isStudent = !user || user.role === "STUDENT";

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <Link to="/" className="brand" aria-label="MediFast home"><Logo /><span>MediFast</span></Link>

          <nav className="topnav" aria-label="Main">
            <NavLink to="/" end>Home</NavLink>
            <NavLink to="/search">Medicines</NavLink>
            <NavLink to="/pharmacies">Pharmacies</NavLink>
            <NavLink to="/map">Map</NavLink>
            {isStudent && user && <NavLink to="/prescription">Prescriptions</NavLink>}
            {isStudent && user && <NavLink to="/orders">Orders</NavLink>}
            {dash && <NavLink to={dash}>Dashboard</NavLink>}
          </nav>

          <div className="topbar-actions">
            {isStudent && (
              <Link className="cart-btn" to="/cart" aria-label={`Cart, ${count} items`}>
                <ShoppingBag size={20} />{count > 0 && <b>{count}</b>}
              </Link>
            )}
            {user ? (
              <>
                <NotificationBell />
                <Link className="me-chip" to="/profile"><span className="avatar-sm">{user.name.charAt(0)}</span><span className="me-name">{user.name.split(" ")[0]}</span></Link>
                <button className="icon-btn" title="Log out" aria-label="Log out" onClick={() => { disconnectRealtime(); logout(); navigate("/"); }}><LogOut size={18} /></button>
              </>
            ) : (
              <Link className="btn btn-primary btn-sm" to="/login">Log in</Link>
            )}
          </div>
        </div>
      </header>

      <nav className="bottomnav" aria-label="Quick navigation">
        <NavLink to="/" end><Home size={21} /><span>Home</span></NavLink>
        <NavLink to="/search"><Search size={21} /><span>Medicines</span></NavLink>
        <NavLink to="/map"><MapPinned size={21} /><span>Map</span></NavLink>
        {isStudent ? (
          <NavLink to="/cart" className="bn-cart"><span className="bn-icon"><ShoppingBag size={21} />{count > 0 && <b>{count}</b>}</span><span>Cart</span></NavLink>
        ) : (
          <NavLink to={dash}><LayoutDashboard size={21} /><span>Dashboard</span></NavLink>
        )}
        {user && isStudent && <NavLink to="/prescription"><FileText size={21} /><span>Rx</span></NavLink>}
        <NavLink to={user ? "/profile" : "/login"}><UserRound size={21} /><span>{user ? "Account" : "Log in"}</span></NavLink>
      </nav>
    </>
  );
}
