"use client";

import { openPrivacySettings } from "./consent";

/** Entry point on the Privacy page that reopens the advertising consent
 *  dialog so visitors can review or withdraw their choice at any time. */
export function PrivacySettingsButton() {
  return (
    <button
      type="button"
      className="border-border text-accent-text mt-2 rounded-lg border px-4 py-2 text-sm font-medium hover:opacity-80"
      onClick={openPrivacySettings}
    >
      Advertising preferences
    </button>
  );
}
