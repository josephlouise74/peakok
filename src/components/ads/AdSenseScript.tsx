"use client";

import { useEffect } from "react";
import { adModeFor, ADS_DELIVERY_ENABLED, CONSENT_EVENT, getAdPrefs, getConsent } from "./consent";

export const ADSENSE_CLIENT_ID =
  process.env.NEXT_PUBLIC_ADSENSE_CLIENT_ID ?? "ca-pub-2163045877780738";

const SCRIPT_ID = "adsbygoogle_js";

let scriptRequested = false;

function ensureAdSenseScript(): void {
  if (scriptRequested || document.getElementById(SCRIPT_ID)) return;
  scriptRequested = true;
  const script = document.createElement("script");
  script.id = SCRIPT_ID;
  script.async = true;
  script.crossOrigin = "anonymous";
  script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT_ID}`;
  document.head.appendChild(script);
}

/**
 * Loads adsbygoogle.js only after the visitor grants ad consent, so no ad
 * requests (or ad cookies) are made for users who decline or haven't chosen.
 * The `google-adsense-account` meta tag in the root layout stays unconditional
 * for AdSense site verification.
 */
function removeAdSenseScript(): void {
  // Best-effort revocation: drop the tag so no further loads are triggered.
  // Requests already made by a loaded adsbygoogle runtime cannot be undone.
  document.getElementById(SCRIPT_ID)?.remove();
  scriptRequested = false;
}

export function AdSenseScript() {
  useEffect(() => {
    const sync = () => {
      if (ADS_DELIVERY_ENABLED && adModeFor(getConsent(), getAdPrefs()) !== "none") {
        ensureAdSenseScript();
      } else {
        removeAdSenseScript();
      }
    };
    sync();
    window.addEventListener(CONSENT_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(CONSENT_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  return null;
}
