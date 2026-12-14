"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getSupabase } from "../../../src/game/auth";
import { getSiteUrl } from "../../../src/game/siteUrl";

/**
 * OAuth redirect target for Supabase Auth (PKCE `?code=` exchange).
 * Static-export safe: runs entirely in the browser, then returns to the app.
 */
export default function AuthCallbackPage() {
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function finish() {
      const client = getSupabase();
      if (!client) {
        setError("Sign-in is not configured on this build.");
        return;
      }
      const params = new URLSearchParams(window.location.search);
      const code = params.get("code");
      const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
      const hashError = hash.get("error_description") ?? params.get("error_description");

      if (hashError) {
        setError(hashError);
        return;
      }

      if (!code) {
        // implicit/hash flow or already-exchanged session
        const { data } = await client.auth.getSession();
        if (!data.session) {
          setError("Sign-in did not complete — no session was returned.");
          return;
        }
        window.location.replace(`${getSiteUrl()}/`);
        return;
      }

      // The browser client already exchanges ?code= itself via
      // detectSessionInUrl on init — a second manual exchangeCodeForSession
      // races it and fails with "PKCE code verifier not found" after the
      // winner consumes the single-use verifier. Poll for the resulting
      // session instead; it is the source of truth either way.
      const deadline = Date.now() + 10_000;
      while (Date.now() < deadline) {
        const { data } = await client.auth.getSession();
        if (data.session) {
          window.location.replace(`${getSiteUrl()}/`);
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
      setError("Sign-in did not complete — no session was returned.");
    }

    void finish();
  }, []);

  return (
    <main style={{ padding: "2rem", fontFamily: "system-ui, sans-serif" }}>
      {error ? (
        <>
          <h1>Sign-in failed</h1>
          <p>{error}</p>
          <p>
            <Link href="/">Back to the game</Link>
          </p>
        </>
      ) : (
        <p>Finishing sign-in…</p>
      )}
    </main>
  );
}
