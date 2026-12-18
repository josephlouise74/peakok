export const CONSENT_KEY = "pekok-consent-v1";
export const NOTICE_DISMISSED_KEY = "pekok-notice-dismissed-v1";
export const CONSENT_EVENT = "pekok:consent-change";
export const NOTICE_EVENT = "pekok:notice-change";

export type ConsentChoice = "granted" | "denied";

export function getConsent(): ConsentChoice | null {
  if (typeof window === "undefined") return null;
  try {
    const value = window.localStorage.getItem(CONSENT_KEY);
    return value === "granted" || value === "denied" ? value : null;
  } catch {
    return null;
  }
}

export function setConsent(choice: ConsentChoice): void {
  try {
    window.localStorage.setItem(CONSENT_KEY, choice);
  } catch {
    // storage unavailable (private mode) — consent still applies for this session
  }
  window.dispatchEvent(new Event(CONSENT_EVENT));
}

export function isNoticeDismissed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(NOTICE_DISMISSED_KEY) === "true";
  } catch {
    return false;
  }
}

export function dismissNotice(): void {
  try {
    window.localStorage.setItem(NOTICE_DISMISSED_KEY, "true");
  } catch {
    // storage unavailable (private mode)
  }
  window.dispatchEvent(new Event(NOTICE_EVENT));
}

/** useSyncExternalStore subscription for consent changes (same-tab event + cross-tab storage). */
export function subscribeConsent(onStoreChange: () => void): () => void {
  window.addEventListener(CONSENT_EVENT, onStoreChange);
  window.addEventListener("storage", onStoreChange);
  return () => {
    window.removeEventListener(CONSENT_EVENT, onStoreChange);
    window.removeEventListener("storage", onStoreChange);
  };
}
