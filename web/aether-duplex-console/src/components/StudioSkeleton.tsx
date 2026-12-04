import React from "react";

interface StudioSkeletonProps {
  label: string;
  height?: number;
}

export const StudioSkeleton: React.FC<StudioSkeletonProps> = ({ label, height = 380 }) => {
  return (
    <div className="studio-skeleton" style={{ minHeight: `${height}px` }} role="status" aria-live="polite">
      <div className="skeleton-scanline" />
      <div className="skeleton-header-bar">
        <span className="skeleton-pill" />
        <span className="skeleton-pill skeleton-pill-sm" />
      </div>
      <div className="skeleton-grid">
        <div className="skeleton-card" />
        <div className="skeleton-card" />
        <div className="skeleton-card" />
      </div>
      <div className="skeleton-caption">{label}</div>
    </div>
  );
};

export default StudioSkeleton;
