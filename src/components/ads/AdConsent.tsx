"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  DEFAULT_AD_PREFS,
  getAdPrefs,
  getConsent,
  setAdPrefs,
  setConsent,
  subscribeConsent,
  subscribeOpenSettings,
  type ConsentChoice,
} from "./consent";

const getServerConsent = (): ConsentChoice | null => null;
const subscribeNoop = () => () => {};
const getMounted = () => true;
const getServerMounted = () => false;

/**
 * Other modal dialogs (sign-in, typing table, …) mark the rest of the page
 * aria-hidden while open. The consent dialog must not render underneath them —
 * it would be unreachable for assistive tech and visually collide. It is shown
 * as soon as the blocking modal closes.
 */
function subscribeModalDialogs(onChange: () => void): () => void {
  if (typeof document === "undefined") return () => {};
  const observer = new MutationObserver(onChange);
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["role", "aria-modal"],
  });
  return () => observer.disconnect();
}

function getModalDialogOpen(): boolean {
  return (
    typeof document !== "undefined" &&
    document.querySelector('[role="dialog"][aria-modal="true"]:not([data-consent-dialog])') !==
      null
  );
}

const getServerModalDialogOpen = () => false;

/**
 * Advertising consent manager. On first visit (no stored decision) it shows
 * an explicit Accept / Reject / Manage preferences choice — consent is never
 * granted silently. A stored decision is always respected; the dialog can be
 * reopened any time via the Privacy page's "Advertising preferences" entry
 * point (pekok:open-privacy-settings) so users can change or withdraw consent.
 */
export function AdConsent() {
  const choice = useSyncExternalStore(subscribeConsent, getConsent, getServerConsent);
  const [view, setView] = useState<"choice" | "manage" | null>(null);
  const [reopened, setReopened] = useState(false);
  const [prefs, setPrefs] = useState(DEFAULT_AD_PREFS);
  const mounted = useSyncExternalStore(subscribeNoop, getMounted, getServerMounted);
  const blockedByModal = useSyncExternalStore(
    subscribeModalDialogs,
    getModalDialogOpen,
    getServerModalDialogOpen,
  );

  // Reopen the dialog when the privacy settings entry point asks for it.
  useEffect(() => {
    const open = () => {
      setPrefs(getAdPrefs());
      setView("choice");
      setReopened(true);
    };
    return subscribeOpenSettings(open);
  }, []);

  // First visit with no stored decision → ask. A stored granted/denied is
  // never overwritten; clearing storage returns the user to "unset" and the
  // choice is asked again (clearing is not consent).
  const shouldAsk = mounted && !blockedByModal && (choice === null || reopened);
  const currentView = view ?? "choice";

  const close = () => {
    setView(null);
    setReopened(false);
  };

  const accept = () => {
    setAdPrefs(DEFAULT_AD_PREFS);
    setConsent("granted");
    close();
  };

  const reject = () => {
    setConsent("denied");
    close();
  };

  const savePrefs = () => {
    // Ads of any kind require measurement cookies, so consent is only granted
    // when measurement is allowed; the personalized flag then selects the ad
    // mode (see adModeFor). Turning everything off rejects ads entirely.
    setAdPrefs(prefs);
    setConsent(prefs.measurement ? "granted" : "denied");
    close();
  };

  if (!shouldAsk) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Privacy and advertising choices"
      data-consent-dialog
      className="pointer-events-none fixed inset-0 z-[9999] flex items-end justify-center bg-black/40 p-4 sm:items-center"
    >
      <div className="border-border bg-surface-raised pointer-events-auto w-full max-w-lg rounded-xl border p-5 shadow-xl">
        {currentView === "manage" ? (
          <>
            <h2 className="text-lg font-semibold">Advertising preferences</h2>
            <p className="text-muted mt-2 text-sm">
              Choose what advertising cookies Google AdSense may use on this site. Turning off
              personalized ads serves non-personalized ads instead; turning off ad measurement
              disables ads entirely.
            </p>
            <div className="mt-4 space-y-3">
              <label className="flex items-start gap-3 text-sm">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={prefs.personalized}
                  onChange={(e) => setPrefs({ ...prefs, personalized: e.target.checked })}
                />
                <span>
                  <span className="font-medium">Personalized ads</span>
                  <span className="text-muted block">
                    Ads tailored to your interests based on your activity across sites. Off means
                    non-personalized, contextual ads.
                  </span>
                </span>
              </label>
              <label className="flex items-start gap-3 text-sm">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={prefs.measurement}
                  onChange={(e) => setPrefs({ ...prefs, measurement: e.target.checked })}
                />
                <span>
                  <span className="font-medium">Ad measurement</span>
                  <span className="text-muted block">
                    Cookies used to measure ad performance, cap ad frequency, and prevent fraud.
                    Required for ads to run — turning this off disables advertising.
                  </span>
                </span>
              </label>
            </div>
            <div className="mt-5 flex flex-wrap gap-2">
              <button
                type="button"
                className="bg-accent-button text-accent-foreground rounded-lg px-4 py-2 text-sm font-medium hover:opacity-90"
                onClick={savePrefs}
              >
                Save preferences
              </button>
              <button
                type="button"
                className="border-border rounded-lg border px-4 py-2 text-sm font-medium hover:opacity-80"
                onClick={() => setView("choice")}
              >
                Back
              </button>
            </div>
          </>
        ) : (
          <>
            <h2 className="text-lg font-semibold">Privacy &amp; advertising</h2>
            <p className="text-muted mt-2 text-sm">
              We use local storage for your progress and cookies for ads via Google AdSense.
              Accept to allow advertising cookies, reject to play ad-free, or manage
              preferences for finer control. See our{" "}
              <Link href="/privacy" className="text-accent-text hover:underline">
                Privacy Policy
              </Link>
              .
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <button
                type="button"
                className="bg-accent-button text-accent-foreground rounded-lg px-4 py-2 text-sm font-medium hover:opacity-90"
                onClick={accept}
              >
                Accept
              </button>
              <button
                type="button"
                className="border-border rounded-lg border px-4 py-2 text-sm font-medium hover:opacity-80"
                onClick={reject}
              >
                Reject
              </button>
              <button
                type="button"
                className="text-accent-text px-2 py-2 text-sm font-medium hover:underline"
                onClick={() => setView("manage")}
              >
                Manage preferences
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
