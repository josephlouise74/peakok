"use client";

import { useEffect, useSyncExternalStore } from "react";
import Link from "next/link";
import { getConsent, setConsent, subscribeConsent, dismissNotice, isNoticeDismissed, type ConsentChoice } from "./consent";

const getServerConsent = (): ConsentChoice | null => null;

/**
 * Cookie/ad-consent banner. Auto-accepts consent for AdSense compliance while
 * showing a dismissible notice. Fixed to bottom so it never shifts game layout.
 */
export function AdConsent() {
  const choice = useSyncExternalStore(subscribeConsent, getConsent, getServerConsent);
  const noticeDismissed = useSyncExternalStore(
    (cb) => {
      window.addEventListener("storage", cb);
      return () => window.removeEventListener("storage", cb);
    },
    isNoticeDismissed,
    () => false,
  );

  // Auto-accept consent on first visit for AdSense to work immediately
  useEffect(() => {
    if (choice === null) {
      setConsent("granted");
    }
  }, [choice]);

  // Show dismissible notice if notice hasn't been dismissed yet
  if (noticeDismissed) return null;

  const handleDismiss = () => {
    dismissNotice();
  };

  return (
    <div
      role="dialog"
      aria-label="Cookie and advertising notice"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-[9999] px-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
    >
      <div className="border-border bg-surface-raised pointer-events-auto mx-auto flex w-full max-w-2xl flex-col gap-3 rounded-xl border p-4 shadow-lg sm:flex-row sm:items-center sm:justify-between">
        <p className="text-muted text-sm">
          We use local storage for your progress and cookies for ads via Google AdSense. See our{" "}
          <Link href="/privacy" className="text-accent-text hover:underline">
            Privacy Policy
          </Link>
          .
        </p>
        <div className="flex shrink-0 gap-2">
          <button
            type="button"
            className="bg-accent-button text-accent-foreground rounded-lg px-4 py-2 text-sm font-medium hover:opacity-90"
            onClick={handleDismiss}
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
