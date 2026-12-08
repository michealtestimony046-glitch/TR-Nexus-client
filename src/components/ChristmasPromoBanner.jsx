import React, { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import {
  CHRISTMAS_PROMO,
  copyChristmasPromoCode,
  dismissChristmasPromo,
  formatChristmasCountdown,
  isChristmasPromoActive,
  isChristmasPromoDismissed,
  isChristmasPromoPage,
} from "../christmas-promo-config.js";

const promoClockSubscribers = new Set();
let promoClockTimer;

function subscribeToPromoClock(setNow) {
  promoClockSubscribers.add(setNow);
  if (!promoClockTimer && isChristmasPromoActive(Date.now())) {
    promoClockTimer = window.setInterval(() => {
      const currentTime = Date.now();
      promoClockSubscribers.forEach((subscriber) => subscriber(currentTime));
      if (!isChristmasPromoActive(currentTime)) {
        window.clearInterval(promoClockTimer);
        promoClockTimer = undefined;
      }
    }, 1000);
  }
  return () => {
    promoClockSubscribers.delete(setNow);
    if (promoClockSubscribers.size === 0) {
      window.clearInterval(promoClockTimer);
      promoClockTimer = undefined;
    }
  };
}

export function useChristmasPromoClock(shouldRun = true) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!shouldRun) return undefined;
    return subscribeToPromoClock(setNow);
  }, [shouldRun]);
  return { now, active: isChristmasPromoActive(now) };
}

export default function ChristmasPromoBanner() {
  const { pathname } = useLocation();
  const shouldShowOnPage = isChristmasPromoPage(pathname);
  const { now, active } = useChristmasPromoClock(shouldShowOnPage);
  const [dismissed, setDismissed] = useState(() => isChristmasPromoDismissed());
  const [copyLabel, setCopyLabel] = useState("Copy code");

  useEffect(() => {
    if (!shouldShowOnPage) return undefined;
    const timer = window.setInterval(() => setDismissed(isChristmasPromoDismissed()), 15_000);
    return () => window.clearInterval(timer);
  }, [shouldShowOnPage]);

  if (!active || !shouldShowOnPage || dismissed) return null;

  async function copyCode() {
    try {
      const copied = await copyChristmasPromoCode();
      setCopyLabel(copied ? "Copied" : "Copy unavailable");
    } catch {
      setCopyLabel("Copy failed");
    }
  }

  function dismiss() {
    dismissChristmasPromo(now);
    setDismissed(true);
  }

  return (
    <>
      <style>{`
        .christmas-promo-banner{position:relative;z-index:40;width:100%;padding:11px 18px;color:#f8fafc;background:linear-gradient(105deg,#12312c,#10251f 58%,#20301f);border-bottom:1px solid rgba(211,177,106,.38);box-shadow:0 4px 18px rgba(0,0,0,.18);font-family:Inter,system-ui,sans-serif}
        .christmas-promo-inner{max-width:1200px;margin:0 auto;display:flex;align-items:center;justify-content:center;gap:16px;min-height:30px}
        .christmas-promo-headline{font-size:14px;font-weight:750;letter-spacing:.005em;white-space:nowrap}
        .christmas-promo-detail{display:flex;align-items:center;justify-content:center;gap:10px;min-width:0;font-size:12px;white-space:nowrap}
        .christmas-promo-code{font-family:'JetBrains Mono',ui-monospace,monospace;font-weight:800;color:#f6d98a;letter-spacing:.07em}
        .christmas-promo-copy{border:1px solid rgba(246,217,138,.55);border-radius:5px;padding:4px 9px;background:rgba(246,217,138,.11);color:#ffe8aa;font:700 11px Inter,system-ui,sans-serif;white-space:nowrap}
        .christmas-promo-copy:hover{background:rgba(246,217,138,.22)}
        .christmas-promo-enter{color:rgba(248,250,252,.82)}
        .christmas-promo-countdown{font-family:'JetBrains Mono',ui-monospace,monospace;font-size:11px;color:#f6d98a}
        .christmas-promo-dismiss{border:0;background:transparent;color:rgba(248,250,252,.82);font-size:20px;line-height:1;padding:2px 4px}
        .christmas-promo-dismiss:hover{color:#fff}
        @media(max-width:760px){
          .christmas-promo-banner{padding:8px 12px}
          .christmas-promo-inner{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:5px 8px;min-height:0}
          .christmas-promo-headline{grid-column:1;font-size:12px;line-height:1.35;white-space:normal}
          .christmas-promo-detail{grid-column:1 / -1;grid-row:2;display:grid;grid-template-columns:max-content max-content minmax(0,1fr) max-content;align-items:center;justify-content:start;gap:5px;font-size:9px;line-height:1.3;white-space:nowrap;letter-spacing:0}
          .christmas-promo-code{font-size:9px;letter-spacing:.02em}
          .christmas-promo-copy{font-size:9px;padding:3px 5px}
          .christmas-promo-enter{font-size:9px}
          .christmas-promo-countdown{font-size:9px;letter-spacing:0}
          .christmas-promo-dismiss{grid-column:2;grid-row:1;font-size:18px;padding:0 3px}
        }
        @media(max-width:350px){.christmas-promo-banner{padding:7px 10px}.christmas-promo-headline{font-size:10.5px}.christmas-promo-detail{gap:1px;font-size:8.5px}.christmas-promo-code,.christmas-promo-copy,.christmas-promo-enter,.christmas-promo-countdown{font-size:8.5px}.christmas-promo-copy{padding:2px 3px}}
      `}</style>
      <aside className="christmas-promo-banner" role="region" aria-label="Christmas launch offer">
        <div className="christmas-promo-inner">
          <strong className="christmas-promo-headline">{CHRISTMAS_PROMO.headline}</strong>
          <div className="christmas-promo-detail">
            <span className="christmas-promo-code">{CHRISTMAS_PROMO.code}</span>
            <button type="button" className="christmas-promo-copy" onClick={copyCode}>{copyLabel}</button>
            <span className="christmas-promo-enter">Enter the code at checkout.</span>
            <span className="christmas-promo-countdown" aria-live="polite">{formatChristmasCountdown(now)}</span>
          </div>
          <button type="button" className="christmas-promo-dismiss" onClick={dismiss} aria-label="Dismiss Christmas offer">×</button>
        </div>
      </aside>
    </>
  );
}
