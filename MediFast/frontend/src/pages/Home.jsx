import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Search as SearchIcon, FileText, MapPinned, ShieldCheck, Clock3, Store, Truck } from "lucide-react";
import api from "../api";
import MedicineCard from "../components/MedicineCard";
import PharmacyCard from "../components/PharmacyCard";
import { CardSkeletons } from "../components/Skeleton";
import { CATEGORY_STYLE } from "../components/ProductVisual";

const TONES = ["#d9582f", "#2c64d8", "#23925a", "#d18a08", "#b7499d", "#7b52c7", "#0f8686", "#c8303f", "#2c64d8", "#d9582f", "#23925a", "#d18a08"];

function HeroPack() {
  const cells = [];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 4; c++) {
      const n = r * 4 + c;
      const popped = n === 6 || n === 9 || n === 10;
      const cx = 52 + c * 62;
      const cy = 56 + r * 62;
      cells.push(
        <g key={n} className={popped ? "hp-popped" : "hp-pill"} style={{ animationDelay: `${n * 60}ms` }}>
          <circle cx={cx} cy={cy} r="26" fill="#fff" fillOpacity={popped ? 0.3 : 0.7} stroke="#b9c4bf" />
          {popped ? <circle cx={cx} cy={cy} r="15" fill="#d7dfdb" /> : (
            <g transform={`rotate(${n % 2 ? 38 : -38} ${cx} ${cy})`}>
              <rect x={cx - 19} y={cy - 9.5} width="38" height="19" rx="9.5" fill="#fff" stroke={TONES[n]} strokeWidth="1.4" />
              <path d={`M${cx} ${cy - 9.5}h-9.5a9.5 9.5 0 0 0 0 19H${cx}z`} fill={TONES[n]} />
              <rect x={cx - 15} y={cy - 6.5} width="17" height="3" rx="1.5" fill="#fff" fillOpacity="0.4" />
            </g>
          )}
        </g>
      );
    }
  }
  return (
    <svg className="hero-pack" viewBox="0 0 300 218" role="img" aria-label="Blister pack of medicines">
      <rect x="4" y="4" width="292" height="210" rx="22" fill="#e6ece9" stroke="#c9d3ce" strokeWidth="1.5" />
      <rect x="4" y="4" width="292" height="210" rx="22" fill="url(#hpf)" opacity="0.55" />
      <defs>
        <linearGradient id="hpf" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff" /><stop offset="0.45" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#fff" />
        </linearGradient>
      </defs>
      {cells}
    </svg>
  );
}

export default function Home() {
  const [medicines, setMedicines] = useState(null);
  const [pharmacies, setPharmacies] = useState([]);
  const [q, setQ] = useState("");
  const navigate = useNavigate();

  useEffect(() => {
    Promise.all([api.get("/medicines"), api.get("/pharmacies")])
      .then(([m, p]) => { setMedicines(m.data.medicines); setPharmacies(p.data.pharmacies); })
      .catch(() => setMedicines([]));
  }, []);

  const open = pharmacies.filter(p => p.is_open);
  const fastest = open[0];
  const popular = (medicines || []).filter(m => !m.requires_prescription).slice(0, 8);

  const submit = e => {
    e.preventDefault();
    navigate(q.trim() ? `/search?q=${encodeURIComponent(q.trim())}` : "/search");
  };

  return (
    <div>
      <section className="hero">
        <div className="container hero-grid">
          <div className="hero-copy">
            <h1>Medicines from campus pharmacies, delivered to your hostel.</h1>
            <p>
              Search by name, pick the pharmacy that has it in stock, and follow your order until it reaches your door.
            </p>
            <form className="hero-search" onSubmit={submit} role="search">
              <SearchIcon size={20} />
              <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search medicines" aria-label="Search medicines" />
              <button className="btn btn-accent">Search</button>
            </form>
            <div className="hero-links">
              <Link to="/prescription"><FileText size={16} /> Upload a prescription</Link>
              <Link to="/map"><MapPinned size={16} /> Find a pharmacy</Link>
            </div>
          </div>

          <div className="hero-visual" aria-hidden={!fastest}>
            <HeroPack />
            {fastest && (
              <div className="eta-tag">
                <Clock3 size={18} />
                <div>
                  <strong>{fastest.eta_min}–{fastest.eta_max} min</strong>
                  <small>from {fastest.name}</small>
                </div>
                <span className="live-dot" title="Open now" />
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="container section">
        <div className="section-head"><h2>Shop by need</h2><Link to="/search" className="text-link">All medicines</Link></div>
        <div className="cat-grid">
          {Object.entries(CATEGORY_STYLE).map(([name, { icon: Icon, tone, soft }]) => (
            <Link className="cat-tile" key={name} to={`/search?category=${encodeURIComponent(name)}`} style={{ "--tone": tone, "--soft": soft }}>
              <span className="cat-icon"><Icon size={22} /></span>
              <strong>{name}</strong>
            </Link>
          ))}
        </div>
      </section>

      <section className="container section">
        <div className="section-head"><h2>Popular right now</h2><Link to="/search" className="text-link">Browse all</Link></div>
        {medicines === null ? <CardSkeletons n={4} /> : (
          <div className="med-grid">{popular.map(m => <MedicineCard key={m.medicine_id} medicine={m} />)}</div>
        )}
      </section>

      <section className="steps-band">
        <div className="container">
          <h2>How an order works</h2>
          <ol className="steps">
            <li><span className="step-ico"><Store size={22} /></span><h3>Pick a pharmacy</h3><p>Each medicine shows which pharmacies have it and how fast they deliver.</p></li>
            <li><span className="step-ico"><ShieldCheck size={22} /></span><h3>Add a prescription if needed</h3><p>Prescription medicines are released once a pharmacist has verified your upload.</p></li>
            <li><span className="step-ico"><Truck size={22} /></span><h3>Track it to your door</h3><p>Follow the order from the pharmacy counter to your hostel.</p></li>
          </ol>
        </div>
      </section>

      <section className="container section">
        <div className="section-head"><h2>Pharmacies near campus</h2><Link to="/map" className="text-link">Open map</Link></div>
        <div className="pharm-grid">{pharmacies.slice(0, 3).map(p => <PharmacyCard key={p.pharmacy_id} pharmacy={p} />)}</div>
      </section>
    </div>
  );
}
