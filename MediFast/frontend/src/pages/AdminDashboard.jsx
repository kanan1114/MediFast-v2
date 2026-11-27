import React from "react";
import { useSearchParams } from "react-router-dom";
import { LayoutDashboard, Users, Store, Pill } from "lucide-react";
import Overview from "./admin/Overview";
import UsersTab from "./admin/UsersTab";
import PharmaciesTab from "./admin/PharmaciesTab";
import MedicinesTab from "./admin/MedicinesTab";

const TABS = [
  ["overview", "Overview", LayoutDashboard, Overview],
  ["users", "Users", Users, UsersTab],
  ["pharmacies", "Pharmacies", Store, PharmaciesTab],
  ["medicines", "Medicines", Pill, MedicinesTab]
];

export default function AdminDashboard() {
  // The tab lives in the URL (?tab=users) so a refresh or shared link opens the same tab.
  const [params, setParams] = useSearchParams();
  const current = TABS.find(t => t[0] === params.get("tab")) || TABS[0];
  const Tab = current[3];

  return (
    <div className="container page">
      <div className="page-head"><h1>Admin</h1><p>Run MediFast: people, pharmacies and the medicine catalogue.</p></div>
      <div className="tabs" role="tablist">
        {TABS.map(([key, label, Icon]) => (
          <button key={key} role="tab" aria-selected={current[0] === key} className={current[0] === key ? "is-on" : ""}
            onClick={() => setParams(key === "overview" ? {} : { tab: key })}>
            <Icon size={16} /> {label}
          </button>
        ))}
      </div>
      <Tab />
    </div>
  );
}
