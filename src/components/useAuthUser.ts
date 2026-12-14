"use client";

import { useEffect, useMemo, useState } from "react";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { getSupabase, isSupabaseConfigured, signInWithGoogle, signOut } from "../game/auth";

export function useAuthUser(): {
  user: User | null;
  client: SupabaseClient | null;
  configured: boolean;
  loading: boolean;
} {
  const configured = isSupabaseConfigured();
  const client = useMemo(() => (configured ? getSupabase() : null), [configured]);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(() => client !== null);

  useEffect(() => {
    if (!client) return;
    let alive = true;
    client.auth.getSession().then(({ data }) => {
      if (alive) {
        setUser(data.session?.user ?? null);
        setLoading(false);
      }
    });
    const { data: sub } = client.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });
    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, [client]);

  return { user, client, configured, loading };
}

export { signInWithGoogle, signOut };
