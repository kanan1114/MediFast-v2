import React, { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Search as SearchIcon, X, PackageSearch } from "lucide-react";
import api from "../api";
import MedicineCard from "../components/MedicineCard";
import { CardSkeletons } from "../components/Skeleton";
import EmptyState from "../components/EmptyState";
import { CATEGORY_STYLE } from "../components/ProductVisual";

export default function Search() {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get("q") || "");
  const category = params.get("category") || "";
  const [otcOnly, setOtcOnly] = useState(false);
  const [sort, setSort] = useState("name");
  const [medicines, setMedicines] = useState(null);
  const [error, setError] = useState("");

  const setCategory = c => {
    const next = new URLSearchParams(params);
    c ? next.set("category", c) : next.delete("category");
    setParams(next, { replace: true });
  };

  // Search as you type, with a short pause so we don't call the API on every keystroke.
  useEffect(() => {
    const t = setTimeout(() => {
      setError("");
      api.get("/medicines", { params: { search: q.trim(), category } })
        .then(r => setMedicines(r.data.medicines))
        .catch(() => setError("Couldn't load medicines. Check that the backend is running."));
    }, 220);
    return () => clearTimeout(t);
  }, [q, category]);

  const list = useMemo(() => {
    let rows = medicines || [];
    if (otcOnly) rows = rows.filter(m => !m.requires_prescription);
    const price = m => Number(m.default_price ?? m.price);
    if (sort === "low") rows = [...rows].sort((a, b) => price(a) - price(b));
    if (sort === "high") rows = [...rows].sort((a, b) => price(b) - price(a));
    return rows;
  }, [medicines, otcOnly, sort]);

  return (
    <div className="container page">
      <div className="page-head">
        <h1>Medicines</h1>
        <p>Search the stock of every participating pharmacy.</p>
      </div>

      <div className="toolbar">
        <label className="search-field">
          <SearchIcon size={18} />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search by name or use, such as fever" aria-label="Search medicines" />
          {q && <button type="button" className="icon-btn" onClick={() => setQ("")} aria-label="Clear search"><X size={16} /></button>}
        </label>
        <select value={sort} onChange={e => setSort(e.target.value)} aria-label="Sort">
          <option value="name">Name A to Z</option>
          <option value="low">Price, low to high</option>
          <option value="high">Price, high to low</option>
        </select>
        <label className="check"><input type="checkbox" checked={otcOnly} onChange={e => setOtcOnly(e.target.checked)} /> No prescription needed</label>
      </div>

      <div className="chips" role="group" aria-label="Categories">
        <button className={`chip ${!category ? "is-on" : ""}`} onClick={() => setCategory("")}>All</button>
        {Object.keys(CATEGORY_STYLE).map(c => (
          <button key={c} className={`chip ${category === c ? "is-on" : ""}`} onClick={() => setCategory(c)}>{c}</button>
        ))}
      </div>

      {error ? <div className="notice notice-bad">{error}</div>
        : medicines === null ? <CardSkeletons n={8} />
        : list.length ? (
          <>
            <p className="result-count">{list.length} {list.length === 1 ? "medicine" : "medicines"}</p>
            <div className="med-grid">{list.map(m => <MedicineCard key={m.medicine_id} medicine={m} />)}</div>
          </>
        ) : (
          <EmptyState icon={PackageSearch} title="No medicines found" action={<button className="btn btn-quiet" onClick={() => { setQ(""); setCategory(""); setOtcOnly(false); }}>Clear filters</button>}>
            Try another name, or pick a different category.
          </EmptyState>
        )}
    </div>
  );
}
