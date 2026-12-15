"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { getConsent, setConsent, subscribeConsent, type ConsentChoice } from "./consent";

const getServerConsent = (): ConsentChoice | null => null;

/**
 * Lightweight cookie/ad-consent banner (GDPR/UK-style opt-in). Shows until the
 * visitor picks Accept or Decline; the choice persists in localStorage and
 * gates the AdSense script and ad units. Styled with theme tokens, fixed to the
 * bottom so it never shifts game layout.
 */
export function AdConsent() {
  const choice = useSyncExternalStore(subscribeConsent, getConsent, getServerConsent);

  if (choice !== null) return null;

  const decide = (value: ConsentChoice) => setConsent(value);

  return (
    <div
      role="dialog"
      aria-label="Cookie and advertising consent"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-50 px-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
    >
      <div className="border-border bg-surface-raised pointer-events-auto mx-auto flex w-full max-w-2xl flex-col gap-3 rounded-xl border p-4 shadow-lg sm:flex-row sm:items-center sm:justify-between">
        <p className="text-muted text-sm">
          We use local storage for your progress and, with your consent, cookies for ads via Google
          AdSense. See our{" "}
          <Link href="/privacy" className="text-accent-text hover:underline">
            Privacy Policy
          </Link>
          .
        </p>
        <div className="flex shrink-0 gap-2">
          <button
            type="button"
            className="border-border text-foreground hover:bg-surface rounded-lg border px-4 py-2 text-sm font-medium"
            onClick={() => decide("denied")}
          >
            Decline
          </button>
          <button
            type="button"
            className="bg-accent-button text-accent-foreground rounded-lg px-4 py-2 text-sm font-medium hover:opacity-90"
            onClick={() => decide("granted")}
          >
            Accept
          </button>
        </div>
      </div>
    </div>
  );
}
