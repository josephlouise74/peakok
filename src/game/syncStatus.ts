/**
 * Lightweight cloud-sync status for the My Profile screen.
 *
 * `runSync` is best-effort and never throws, so "synced" is only claimed
 * when a completed pass leaves zero unsynced sessions. `lastSyncAt` is a
 * diagnostic timestamp persisted per user — never used for correctness.
 */

export type SyncState = "idle" | "syncing" | "synced" | "pending" | "error";

export interface SyncStatus {
  state: SyncState;
  lastSyncAt: number | null;
  pending: number;
}

const metaKey = (userId: string) => `pekok-sync-meta:${userId}`;

export function loadSyncMeta(userId: string): number | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(metaKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { lastSyncAt?: unknown };
    return typeof parsed.lastSyncAt === "number" ? parsed.lastSyncAt : null;
  } catch {
    return null;
  }
}

export function saveSyncMeta(userId: string, lastSyncAt: number): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(metaKey(userId), JSON.stringify({ lastSyncAt }));
  } catch {
    // best-effort
  }
}
