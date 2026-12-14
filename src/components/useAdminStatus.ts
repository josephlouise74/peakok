"use client";

import { useEffect, useState } from "react";
import type { SupabaseClient, User } from "@supabase/supabase-js";

/**
 * Resolves whether the signed-in user holds an admin_users assignment.
 * Returns null while loading, true/false once resolved. This is a UI hint
 * only — the admin-api Edge Function re-verifies on every request.
 */
export function useIsAdmin(user: User | null, client: SupabaseClient | null): boolean | null {
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const userId = user?.id ?? null;

  useEffect(() => {
    if (!client || !userId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setIsAdmin(userId ? null : false);
      return;
    }
    let alive = true;
    setIsAdmin(null);
    client
      .from("admin_users")
      .select("role")
      .eq("user_id", userId)
      .eq("role", "admin")
      .maybeSingle()
      .then(({ data, error }) => {
        if (alive) setIsAdmin(!error && data !== null);
      });
    return () => {
      alive = false;
    };
  }, [client, userId]);

  return isAdmin;
}
