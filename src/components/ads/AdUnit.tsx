"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { ADSENSE_CLIENT_ID } from "./AdSenseScript";
import { getConsent, subscribeConsent } from "./consent";

type AdFormat = "auto" | "fluid" | "rectangle" | "vertical" | "horizontal";

interface AdUnitProps {
  /** AdSense ad unit slot ID (data-ad-slot). Required — nothing renders without it. */
  slot: string;
  /** AdSense format. Defaults to "auto". */
  format?: AdFormat;
  /** Minimum reserved height in px to reduce layout shift before the ad fills. */
  minHeight?: number;
  className?: string;
}

declare global {
  interface Window {
    adsbygoogle?: unknown[];
  }
}

const getServerConsent = () => null;

/**
 * Reusable AdSense ad unit. Renders nothing until the visitor has granted ad
 * consent, and only when an explicit `slot` ID is provided — place it in
 * dedicated content areas, never beside quiz answers, nav controls, or inside
 * interactive game surfaces (AdSense policy: no ads encouraging accidental
 * clicks).
 */
export function AdUnit({ slot, format = "auto", minHeight = 250, className }: AdUnitProps) {
  const choice = useSyncExternalStore(subscribeConsent, getConsent, getServerConsent);
  const pushedRef = useRef(false);
  const granted = choice === "granted";

  useEffect(() => {
    if (!granted || pushedRef.current) return;
    pushedRef.current = true;
    try {
      window.adsbygoogle = window.adsbygoogle || [];
      window.adsbygoogle.push({});
    } catch {
      // adsbygoogle not loaded yet or blocked — the slot simply stays empty
    }
  }, [granted]);

  if (!granted) return null;

  return (
    <div className={className} style={{ minHeight }}>
      <ins
        className="adsbygoogle"
        style={{ display: "block" }}
        data-ad-client={ADSENSE_CLIENT_ID}
        data-ad-slot={slot}
        data-ad-format={format}
        data-full-width-responsive="true"
      />
    </div>
  );
}
