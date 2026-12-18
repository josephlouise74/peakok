export const CONSENT_KEY = "pekok-consent-v1";
export const PREFS_KEY = "pekok-ads-prefs-v1";
export const CONSENT_EVENT = "pekok:consent-change";
export const OPEN_SETTINGS_EVENT = "pekok:open-privacy-settings";

export type ConsentChoice = "granted" | "denied";

export interface AdPrefs {
  /** serve personalized ads */
  personalized: boolean;
  /** allow ad measurement/analytics cookies */
  measurement: boolean;
}

export const DEFAULT_AD_PREFS: AdPrefs = { personalized: true, measurement: true };

export type AdMode = "none" | "non-personalized" | "personalized";

/**
 * Global ad-delivery kill switch. Advertising stays fully disabled until a
 * Google-certified CMP (Privacy & Messaging) is configured in the AdSense
 * dashboard AND this flag is explicitly enabled at build time. The custom
 * consent dialog alone is not a certified CMP and cannot authorize
 * personalized ads for EEA/UK/CH traffic. Default: off.
 */
export const ADS_DELIVERY_ENABLED = process.env.NEXT_PUBLIC_ADS_ENABLED === "true";

/**
 * Resolves the actual ad-serving mode for a consent state + preferences.
 *
 * - Any ad request needs measurement cookies (frequency capping, fraud
 *   prevention, aggregate reporting) — AdSense has no cookieless mode — so
 *   `measurement: false` means no ads at all.
 * - `personalized: false` maps to Google's documented non-personalized ads
 *   (`adsbygoogle.requestNonPersonalizedAds = 1`, sent as `npa=1`).
 * - `personalized: true` + `measurement: true` is the only personalized mode.
 */
export function adModeFor(consent: ConsentChoice | null, prefs: AdPrefs): AdMode {
  if (consent !== "granted" || !prefs.measurement) return "none";
  return prefs.personalized ? "personalized" : "non-personalized";
}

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

export function getAdPrefs(): AdPrefs {
  if (typeof window === "undefined") return DEFAULT_AD_PREFS;
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_AD_PREFS;
    const parsed = JSON.parse(raw) as Partial<AdPrefs>;
    return {
      personalized: parsed.personalized !== false,
      measurement: parsed.measurement !== false,
    };
  } catch {
    return DEFAULT_AD_PREFS;
  }
}

export function setAdPrefs(prefs: AdPrefs): void {
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // storage unavailable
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

/** Ask the mounted consent manager to reopen the preferences dialog
 *  (used by the Privacy page's Advertising preferences entry point). */
export function openPrivacySettings(): void {
  window.dispatchEvent(new Event(OPEN_SETTINGS_EVENT));
}

export function subscribeOpenSettings(onStoreChange: () => void): () => void {
  window.addEventListener(OPEN_SETTINGS_EVENT, onStoreChange);
  return () => window.removeEventListener(OPEN_SETTINGS_EVENT, onStoreChange);
}
