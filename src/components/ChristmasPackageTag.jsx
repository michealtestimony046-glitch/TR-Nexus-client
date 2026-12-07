import React from "react";
import { CHRISTMAS_PROMO } from "../christmas-promo-config.js";
import { useChristmasPromoClock } from "./ChristmasPromoBanner.jsx";

export default function ChristmasPackageTag() {
  const { active } = useChristmasPromoClock();
  if (!active) return null;

  return (
    <span style={{
      display: "inline-flex",
      alignItems: "center",
      alignSelf: "flex-start",
      width: "fit-content",
      border: "1px solid rgba(246,217,138,.36)",
      borderRadius: 999,
      padding: "4px 9px",
      background: "rgba(246,217,138,.08)",
      color: "#f6d98a",
      fontSize: 10,
      fontWeight: 700,
      lineHeight: 1.3,
      letterSpacing: ".015em",
    }}>
      {CHRISTMAS_PROMO.percentOff}% off with {CHRISTMAS_PROMO.code}
    </span>
  );
}
