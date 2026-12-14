import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "../../utils/supabase/client";
import { authCallbackUrl, getSiteUrl } from "./siteUrl";

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );
}

// Single shared browser client — every caller (GameApp, AuthModal,
// /auth/callback) must observe the same auth state and session storage.
let clientInstance: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (!clientInstance) {
    try {
      clientInstance = createClient();
    } catch {
      clientInstance = null;
    }
  }
  return clientInstance;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmail(email: string): boolean {
  return EMAIL_PATTERN.test(email.trim());
}

export async function signInWithGoogle(
  redirectPath = "/auth/callback",
): Promise<{ error?: string }> {
  const client = getSupabase();
  if (!client) return { error: "Sign-in is not configured on this build." };
  // redirectPath is internal-only (leading "/"); resolve it against the
  // canonical site origin so production never bounces to a preview/localhost.
  const safePath = redirectPath.startsWith("/") && !redirectPath.startsWith("//")
    ? redirectPath
    : "/auth/callback";
  const { error } = await client.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${getSiteUrl()}${safePath}` },
  });
  return { error: error?.message };
}

/** Magic-link email sign-in. Sends a link to /auth/callback which exchanges
 *  the PKCE ?code= for a session — the same path Google OAuth uses. */
export async function signInWithEmailOtp(email: string): Promise<{ error?: string }> {
  const client = getSupabase();
  if (!client) return { error: "Sign-in is not configured on this build." };
  const normalized = email.trim().toLowerCase();
  if (!isValidEmail(normalized)) return { error: "Enter a valid email address." };
  const { error } = await client.auth.signInWithOtp({
    email: normalized,
    options: {
      emailRedirectTo: authCallbackUrl(),
      shouldCreateUser: true,
    },
  });
  return { error: error?.message };
}

export async function signOut(): Promise<void> {
  await getSupabase()?.auth.signOut();
}
