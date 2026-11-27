import React from "react";
import {
  Thermometer, Pill, Cross, Droplets, Sparkles, Apple, Flower2, ShieldPlus
} from "lucide-react";

// One tone per category. The product tiles are drawn as blister packs in that tone.
export const CATEGORY_STYLE = {
  "Fever & Cold": { icon: Thermometer, tone: "#d9582f", soft: "#fdeee7" },
  "Pain Relief": { icon: Pill, tone: "#2c64d8", soft: "#e8effd" },
  "First Aid": { icon: Cross, tone: "#c8303f", soft: "#fbe9eb" },
  "Digestion": { icon: Droplets, tone: "#23925a", soft: "#e4f5ec" },
  "Skin Care": { icon: Sparkles, tone: "#b7499d", soft: "#f8e9f4" },
  "Vitamins": { icon: Apple, tone: "#d18a08", soft: "#fdf1d6" },
  "Women's Health": { icon: Flower2, tone: "#7b52c7", soft: "#efe9fa" },
  "Essentials": { icon: ShieldPlus, tone: "#0f8686", soft: "#e0f3f3" }
};

export const categoryStyle = name =>
  CATEGORY_STYLE[name] || { icon: Pill, tone: "#0b6b57", soft: "#e3f2ed" };

function Capsule({ cx, cy, tone, popped, rot }) {
  return (
    <g>
      <circle cx={cx} cy={cy} r="12.5" fill="#fff" fillOpacity={popped ? 0.35 : 0.6} stroke="#b9c4bf" strokeWidth="1" />
      {popped ? (
        <circle cx={cx} cy={cy} r="7" fill="#dbe3df" />
      ) : (
        <g transform={`rotate(${rot} ${cx} ${cy})`}>
          <rect x={cx - 9} y={cy - 4.6} width="18" height="9.2" rx="4.6" fill="#fff" stroke={tone} strokeWidth="0.8" />
          <path d={`M${cx - 4.4} ${cy - 4.6}h-0.1a4.6 4.6 0 0 0 0 9.2h0.1z`} fill={tone} />
          <rect x={cx - 4.4} y={cy - 4.6} width="8.8" height="9.2" fill={tone} />
          <rect x={cx - 7.6} y={cy - 3.2} width="9" height="1.6" rx="0.8" fill="#fff" fillOpacity="0.35" />
        </g>
      )}
    </g>
  );
}

export default function ProductVisual({ medicine, size = "md" }) {
  const { icon: Icon, tone, soft } = categoryStyle(medicine.category_name);
  const id = Number(medicine.medicine_id) || 0;
  const popped = id % 3 === 0 ? 1 : 0;
  const rots = [-35, 35, -20, 50, -50, 20];
  const cells = [];
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 3; c++) {
      const n = r * 3 + c;
      cells.push(
        <Capsule key={n} cx={30 + c * 30} cy={32 + r * 30} tone={tone} rot={rots[(n + id) % 6]} popped={n === 5 && popped} />
      );
    }
  }
  return (
    <div className={`pv pv-${size}`} style={{ "--tone": tone, "--soft": soft }}>
      <svg viewBox="0 0 120 92" role="img" aria-label={`${medicine.name} pack`}>
        <rect x="6" y="6" width="108" height="80" rx="10" fill="#e9eeeb" stroke="#cfd8d3" />
        <rect x="6" y="6" width="108" height="80" rx="10" fill="url(#foil)" opacity="0.5" />
        <defs>
          <linearGradient id="foil" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#fff" />
            <stop offset="0.5" stopColor="#fff" stopOpacity="0" />
            <stop offset="1" stopColor="#fff" />
          </linearGradient>
        </defs>
        {cells}
      </svg>
      <span className="pv-chip"><Icon size={size === "lg" ? 20 : 15} /></span>
    </div>
  );
}
