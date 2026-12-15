export const CONSENT_KEY = "pekok-consent-v1";
export const CONSENT_EVENT = "pekok:consent-change";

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

/** useSyncExternalStore subscription for consent changes (same-tab event + cross-tab storage). */
export function subscribeConsent(onStoreChange: () => void): () => void {
  window.addEventListener(CONSENT_EVENT, onStoreChange);
  window.addEventListener("storage", onStoreChange);
  return () => {
    window.removeEventListener(CONSENT_EVENT, onStoreChange);
    window.removeEventListener("storage", onStoreChange);
  };
}
