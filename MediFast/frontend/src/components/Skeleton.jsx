import React from "react";

export const Skeleton = ({ h = 16, w = "100%", r = 8 }) => (
  <div className="skeleton" style={{ height: h, width: w, borderRadius: r }} />
);

export const CardSkeletons = ({ n = 8 }) => (
  <div className="med-grid">
    {Array.from({ length: n }).map((_, i) => (
      <div className="med-card" key={i}>
        <Skeleton h={150} r={12} />
        <div style={{ padding: "14px 4px 4px", display: "grid", gap: 10 }}>
          <Skeleton h={12} w="40%" />
          <Skeleton h={18} w="80%" />
          <Skeleton h={34} />
        </div>
      </div>
    ))}
  </div>
);
