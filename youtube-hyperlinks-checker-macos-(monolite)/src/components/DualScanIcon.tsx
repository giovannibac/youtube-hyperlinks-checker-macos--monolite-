import React from "react";

export function DualScanIcon({ className = "" }: { className?: string }) {
  return (
    <svg 
      viewBox="0 0 24 24" 
      className={className} 
      fill="none" 
      id="dual-scan-icon-svg"
    >
      <text
        x="50%"
        y="50%"
        dominantBaseline="central"
        textAnchor="middle"
        fontFamily='-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif'
        fontWeight="800"
        fontSize="13.5px"
        letterSpacing="-0.5px"
        fill="currentColor"
      >
        VH
      </text>
    </svg>
  );
}
