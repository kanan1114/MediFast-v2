import React from "react";
import { Link } from "react-router-dom";

export default function Footer() {
  return (
    <footer className="footer">
      <div className="container footer-inner">
        <div>
          <strong className="footer-brand">MediFast</strong>
          <p>Hyperlocal medicine delivery for the campus.</p>
        </div>
        <nav aria-label="Footer">
          <Link to="/search">Medicines</Link>
          <Link to="/pharmacies">Pharmacies</Link>
          <Link to="/map">Map</Link>
          <Link to="/prescription">Upload prescription</Link>
        </nav>
        <p className="footer-note">
          College project prototype. Online payments run in Razorpay test mode (no real money) and prescription checks are a demo.
          For a medical emergency, call your local emergency number.
        </p>
      </div>
    </footer>
  );
}
