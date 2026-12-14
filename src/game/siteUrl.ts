/**
 * Canonical application origin. Production builds should set
 * NEXT_PUBLIC_SITE_URL=https://pekok-nihongo.vercel.app so auth redirects
 * never depend on the deployment hostname (preview URLs, localhost,
 * custom domains). Falls back to the current origin for local dev and
 * unconfigured builds.
 */
export function getSiteUrl(): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  if (typeof window !== "undefined") return window.location.origin;
  return "http://localhost:3000";
}

/** Absolute URL of the Supabase auth callback page on the canonical origin. */
export function authCallbackUrl(): string {
  return `${getSiteUrl()}/auth/callback`;
}
