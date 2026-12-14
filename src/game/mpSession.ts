import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { isSupabaseConfigured } from "./auth";

/**
 * Multiplayer identity client.
 *
 * - Signed-in users: the main app Supabase client is reused — their Google
 *   session JWT authorizes rooms-api calls and private Realtime channels, and
 *   match results are written to their account.
 * - Guests: a dedicated client with its own storage key signs in anonymously
 *   (`is_anonymous` auth.users row). It is fully isolated from the main
 *   client, so solo guest localStorage progress is never touched and the
 *   guest auth modal is unaffected.
 */

const MP_STORAGE_KEY = "pekok-mp-auth";

let anonClient: SupabaseClient | null = null;

function mpAnonClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
  if (!anonClient) {
    anonClient = createClient(url, key, {
      auth: {
        storageKey: MP_STORAGE_KEY,
        persistSession: true,
        autoRefreshToken: true,
      },
    });
  }
  return anonClient;
}

export interface MpIdentity {
  client: SupabaseClient;
  userId: string;
  isAnonymous: boolean;
}

/**
 * Resolve the client + identity to use for multiplayer.
 * `main` is the app's auth state (useAuthUser result).
 */
export async function getMpIdentity(main: {
  user: { id: string } | null;
  client: SupabaseClient | null;
}): Promise<MpIdentity | null> {
  if (!isSupabaseConfigured()) return null;

  if (main.user && main.client) {
    return { client: main.client, userId: main.user.id, isAnonymous: false };
  }

  const client = mpAnonClient();
  if (!client) return null;
  const { data } = await client.auth.getSession();
  if (!data.session) {
    const { data: signed, error } = await client.auth.signInAnonymously();
    if (error || !signed.user) return null;
    return { client, userId: signed.user.id, isAnonymous: true };
  }
  return {
    client,
    userId: data.session.user.id,
    isAnonymous: data.session.user.is_anonymous === true,
  };
}
