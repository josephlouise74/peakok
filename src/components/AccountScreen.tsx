"use client";

import { useState } from "react";
import { LogOut, ShieldCheck, UserRound } from "lucide-react";
import type { User } from "@supabase/supabase-js";
import type { AppAction, AppState, SaveData } from "../types";
import { signInWithGoogle, signOut } from "./useAuthUser";
import { loadHistory } from "../game/history";
import { computeStats, computeStreak } from "../game/history";

export interface AccountAuth {
  user: User | null;
  configured: boolean;
  loading: boolean;
}

interface AccountScreenProps {
  state: AppState;
  dispatch: (action: AppAction) => void;
  save: SaveData;
  auth: AccountAuth;
  isAdmin?: boolean;
}

export function AccountScreen({ dispatch, auth, isAdmin }: AccountScreenProps) {
  const { user, configured, loading } = auth;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sessions = loadHistory();
  const stats = computeStats(sessions);
  const streak = computeStreak(sessions);

  async function handleSignIn() {
    setBusy(true);
    setError(null);
    const result = await signInWithGoogle();
    if (result.error) {
      setError(result.error);
      setBusy(false);
    }
    // on success the browser redirects to Google → /auth/callback
  }

  async function handleSignOut() {
    setBusy(true);
    await signOut();
    setBusy(false);
  }

  return (
    <main className="screen account-screen">
      <section className="lobby-hero">
        <p className="eyebrow">Account</p>
        <h1>{user ? (user.email ?? "Signed in") : "Playing as guest"}</h1>
        <p className="lede">
          {user
            ? "Your progress syncs to the cloud."
            : "Progress is stored locally in this browser — no account needed to play."}
        </p>
      </section>

      <section className="account-card" aria-label="Account details">
        <div className="account-card__row">
          <UserRound size={18} aria-hidden="true" />
          <span>{user ? (user.email ?? user.id) : "Guest"}</span>
        </div>
        <div className="account-card__row">
          <span>
            {stats.sessions} session{stats.sessions === 1 ? "" : "s"} · {streak}d streak
          </span>
        </div>
      </section>

      {error && (
        <p className="account-error" role="alert">
          {error}
        </p>
      )}

      <div className="summary__actions">
        {user ? (
          <button
            type="button"
            className="btn-secondary tactile"
            disabled={busy}
            onClick={handleSignOut}
          >
            <LogOut size={18} aria-hidden="true" /> Sign out
          </button>
        ) : (
          <button
            type="button"
            className="btn-primary tactile"
            disabled={busy || loading || !configured}
            onClick={handleSignIn}
          >
            {configured ? "Sign in with Google" : "Sign-in unavailable"}
          </button>
        )}
        {isAdmin && (
          <button
            type="button"
            className="btn-secondary tactile"
            onClick={() => dispatch({ type: "openAdmin" })}
          >
            <ShieldCheck size={18} aria-hidden="true" /> Admin dashboard
          </button>
        )}
        <button
          type="button"
          className="btn-secondary tactile"
          onClick={() => dispatch({ type: "exitToLobby" })}
        >
          Back to lobby
        </button>
      </div>

      {!user && (
        <p className="lobby-hint">
          Signing in is optional — cloud sync and backup arrive with your account.
        </p>
      )}
    </main>
  );
}
