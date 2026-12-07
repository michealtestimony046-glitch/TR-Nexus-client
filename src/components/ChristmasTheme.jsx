import React from "react";
import { CHRISTMAS_PROMO } from "../christmas-promo-config.js";

export function ChristmasBrandMark() {
  const seasonal = CHRISTMAS_PROMO.christmasTheme;
  return (
    <span className={seasonal ? "brand-mark christmas-brand-mark" : "brand-mark"}>
      <img src="/logo.png" alt="T/R Agency" />
      {seasonal && (
        <svg className="christmas-santa-cap" viewBox="0 0 30 24" aria-hidden="true">
          <path d="M3 18C6 8 13 3 24 3c-3 4-3 8 1 12l-4 4H5z" fill="#c9363e" />
          <path d="M3 18c5-2 14-2 22 1l-2 4c-7-3-14-3-20-1z" fill="#fff4e4" />
          <circle cx="25" cy="4" r="3" fill="#fff4e4" />
        </svg>
      )}
    </span>
  );
}

export default function ChristmasTheme() {
  if (!CHRISTMAS_PROMO.christmasTheme) return null;

  const flakes = Array.from({ length: 18 }, (_, index) => ({
    left: `${(index * 47 + 9) % 100}%`,
    animationDelay: `${(index % 9) * -1.7}s`,
    animationDuration: `${12 + (index % 7) * 2}s`,
    fontSize: `${8 + (index % 4) * 2}px`,
  }));

  return (
    <>
      <style>{`
        .christmas-brand-mark{position:relative}
        .christmas-santa-cap{position:absolute;z-index:1;top:-9px;right:-5px;width:22px;height:18px;transform:rotate(15deg);filter:drop-shadow(0 2px 2px rgba(0,0,0,.28));pointer-events:none}
        .christmas-snow{position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:299;opacity:.15}
        .christmas-snow span{position:absolute;top:-24px;color:#e8f2ff;text-shadow:0 0 5px rgba(225,240,255,.25);animation:christmas-snow-fall linear infinite}
        @keyframes christmas-snow-fall{to{transform:translate3d(14px,110vh,0) rotate(240deg)}}
        @media(prefers-reduced-motion:reduce){.christmas-snow span{animation:none;top:9px}.christmas-snow{opacity:.045}}
      `}</style>
      <div className="christmas-snow" aria-hidden="true">
        {flakes.map((flake, index) => (
          <span key={index} style={flake}>❄</span>
        ))}
      </div>
    </>
  );
}
