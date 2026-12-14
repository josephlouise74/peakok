"use client";

import { useEffect, useState } from "react";
import { Cloud, CloudOff, LogOut, RefreshCw, ShieldCheck, UserRound } from "lucide-react";
import type { User } from "@supabase/supabase-js";
import type { AppAction, AppState, SaveData } from "../types";
import { signInWithGoogle, signOut } from "./useAuthUser";
import { loadHistory } from "../game/history";
import { computeStats, computeStreak } from "../game/history";
import { formatDateOnly, formatDateTimeFull } from "./adminFormat";
import { loadSyncMeta, type SyncStatus } from "../game/syncStatus";
import { getSupabase, isSupabaseConfigured } from "../game/auth";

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
  sync?: SyncStatus | null;
  onRetrySync?: () => void;
}

function displayName(user: User): string {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const name = meta.full_name ?? meta.name;
  if (typeof name === "string" && name.trim()) return name.trim();
  return user.email ?? "Signed in";
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return parts
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

function providerLabel(user: User): string {
  const providers = (user.app_metadata as { providers?: unknown } | undefined)?.providers;
  if (Array.isArray(providers) && providers.length > 0) {
    return providers
      .map((p) => String(p).charAt(0).toUpperCase() + String(p).slice(1))
      .join(", ");
  }
  return "Account";
}

function syncLabel(sync: SyncStatus): string {
  switch (sync.state) {
    case "syncing":
      return "Syncing…";
    case "error":
      return "Sync unavailable — will retry automatically";
    case "pending":
      return sync.pending > 0
        ? `Sync pending — ${sync.pending} item${sync.pending === 1 ? "" : "s"} waiting`
        : "Sync pending";
    case "synced":
      return sync.lastSyncAt !== null
        ? `Synced · last ${formatDateTimeFull(sync.lastSyncAt)}`
        : "Synced";
    default:
      return "Sync pending";
  }
}

function SyncIcon({ state }: { state: SyncStatus["state"] }) {
  if (state === "syncing") return <RefreshCw size={16} aria-hidden="true" />;
  if (state === "error") return <CloudOff size={16} aria-hidden="true" />;
  return <Cloud size={16} aria-hidden="true" />;
}

export function AccountScreen({ dispatch, auth, isAdmin, sync, onRetrySync }: AccountScreenProps) {
  const { user, configured, loading } = auth;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mpName, setMpName] = useState("");
  const [mpNameSaved, setMpNameSaved] = useState<string | null>(null);
  const [mpNameBusy, setMpNameBusy] = useState(false);
  const sessions = loadHistory();
  const stats = computeStats(sessions);
  const streak = computeStreak(sessions);

  const meta = (user?.user_metadata ?? {}) as Record<string, unknown>;
  const avatarUrl = typeof meta.avatar_url === "string" ? meta.avatar_url : null;
  const name = user ? displayName(user) : "Guest";
  // lastSyncAt is persisted per user; in-memory state starts empty each load
  const effectiveSync =
    user && sync
      ? { ...sync, lastSyncAt: sync.lastSyncAt ?? loadSyncMeta(user.id) }
      : sync;

  // multiplayer display name lives in user_profiles (owner RLS)
  useEffect(() => {
    if (!user || !isSupabaseConfigured()) return;
    const client = getSupabase();
    if (!client) return;
    let alive = true;
    void client
      .from("user_profiles")
      .select("display_name")
      .eq("user_id", user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (!alive) return;
        const saved = typeof data?.display_name === "string" ? data.display_name : "";
        setMpNameSaved(saved || null);
        setMpName(saved);
      });
    return () => {
      alive = false;
    };
  }, [user?.id]);

  async function handleSaveMpName() {
    if (!user) return;
    const client = getSupabase();
    if (!client) return;
    setMpNameBusy(true);
    setError(null);
    const value = mpName.trim().slice(0, 40);
    const { error: upsertError } = await client.from("user_profiles").upsert({
      user_id: user.id,
      display_name: value,
      updated_at: new Date().toISOString(),
    });
    setMpNameBusy(false);
    if (upsertError) {
      setError("Could not save display name.");
      return;
    }
    setMpNameSaved(value || null);
  }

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
        <p className="eyebrow">My Profile</p>
        <h1>{user ? name : "Playing as guest"}</h1>
        <p className="lede">
          {user
            ? "Your progress syncs to the cloud."
            : "Progress is stored locally in this browser — no account needed to play."}
        </p>
      </section>

      <section className="account-card" aria-label="Profile details">
        <div className="account-card__row account-card__row--identity">
          {avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="account-avatar" src={avatarUrl} alt="" />
          ) : (
            <span className="account-avatar account-avatar--initials" aria-hidden="true">
              {initials(name)}
            </span>
          )}
          <span>{name}</span>
        </div>
        {user && (
          <>
            <div className="account-card__row">
              <UserRound size={18} aria-hidden="true" />
              <span>{user.email ?? user.id}</span>
            </div>
            <div className="account-card__row">
              <span>
                {providerLabel(user)}
                {user.created_at ? ` · joined ${formatDateOnly(user.created_at)}` : ""}
              </span>
            </div>
            {effectiveSync && (
              <div className="account-card__row">
                <SyncIcon state={effectiveSync.state} />
                <span>{syncLabel(effectiveSync)}</span>
                {(effectiveSync.state === "error" || effectiveSync.state === "pending") &&
                  onRetrySync && (
                    <button
                      type="button"
                      className="btn-ghost"
                      onClick={onRetrySync}
                      aria-label="Retry sync now"
                    >
                      <RefreshCw size={14} aria-hidden="true" /> Retry
                    </button>
                  )}
              </div>
            )}
            <div className="account-card__row account-card__row--identity">
              <UserRound size={18} aria-hidden="true" />
              <label className="mp-field mp-field--inline">
                <span>Multiplayer name</span>
                <input
                  value={mpName}
                  onChange={(e) => setMpName(e.target.value)}
                  maxLength={40}
                  placeholder={name}
                />
              </label>
              <button
                type="button"
                className="btn-secondary tactile"
                disabled={mpNameBusy || mpName.trim() === (mpNameSaved ?? "")}
                onClick={handleSaveMpName}
              >
                {mpNameBusy ? "Saving…" : "Save"}
              </button>
            </div>
          </>
        )}
        {!user && (
          <div className="account-card__row">
            <CloudOff size={16} aria-hidden="true" />
            <span>Cloud sync — local only until you sign in</span>
          </div>
        )}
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
