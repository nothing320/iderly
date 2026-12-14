import React from "react";

export const DexBrandMark: React.FC<{ className?: string }> = ({ className = "w-7 h-7" }) => (
  <svg
    viewBox="0 0 32 32"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="ia-rim" x1="4" y1="3" x2="28" y2="29" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#F1F5F9" />
        <stop offset="50%" stopColor="#94A3B8" />
        <stop offset="100%" stopColor="#475569" />
      </linearGradient>
      <linearGradient id="ia-left" x1="6" y1="5" x2="16" y2="26" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#2563EB" />
        <stop offset="100%" stopColor="#0B429C" />
      </linearGradient>
      <linearGradient id="ia-right" x1="16" y1="5" x2="26" y2="26" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#0B429C" />
        <stop offset="100%" stopColor="#06265C" />
      </linearGradient>
    </defs>
    {/* Metallic shield rim */}
    <path
      d="M16 2.5L27 6.8V14.8C27 21.8 22.3 26.8 16 29.5C9.7 26.8 5 21.8 5 14.8V6.8L16 2.5Z"
      fill="url(#ia-rim)"
    />
    {/* Left cobalt facet */}
    <path
      d="M16 4.6L7.1 8.1V14.8C7.1 20.5 10.9 24.7 16 27.1V4.6Z"
      fill="url(#ia-left)"
    />
    {/* Right deep cobalt facet */}
    <path
      d="M16 4.6L24.9 8.1V14.8C24.9 20.5 21.1 24.7 16 27.1V4.6Z"
      fill="url(#ia-right)"
    />
    {/* Silver geometric armor chevron */}
    <path
      d="M10.8 11.4L16 9.3L21.2 11.4V15.1C21.2 18.6 18.9 21.4 16 23C13.1 21.4 10.8 18.6 10.8 15.1V11.4Z"
      stroke="#E2E8F0"
      strokeOpacity="0.88"
      strokeWidth="1.35"
      strokeLinejoin="round"
    />
    <path
      d="M16 9.3V23"
      stroke="#FFFFFF"
      strokeOpacity="0.65"
      strokeWidth="1.1"
    />
  </svg>
);

export const DexBrandLogo: React.FC<{ name: string }> = ({ name }) => (
  <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
    <DexBrandMark className="w-7 h-7 shrink-0" />
    <span className="text-[16px] font-semibold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
      {name}
    </span>
  </span>
);
