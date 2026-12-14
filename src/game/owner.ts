/**
 * Account-scoped storage (Decision G).
 *
 * Guest keys (`pekok-save-v1`, `pekok-history-v1`) are the guest stores
 * forever — they are never aliased or deleted. When a user signs in,
 * `pekok-owner-id` is set and the live stores become
 * `pekok-user:<uid>:save:v1` / `pekok-user:<uid>:history:v1`.
 * Guest data reaches the account only through the explicit migration
 * merge in historySync.ts.
 */

export const OWNER_KEY = "pekok-owner-id";
export const GUEST_SAVE_KEY = "pekok-save-v1";
export const GUEST_HISTORY_KEY = "pekok-history-v1";

export function getOwnerId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(OWNER_KEY);
  } catch {
    return null;
  }
}

export function setOwnerId(userId: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (userId) window.localStorage.setItem(OWNER_KEY, userId);
    else window.localStorage.removeItem(OWNER_KEY);
  } catch {
    // best-effort
  }
}

export function currentSaveKey(): string {
  const owner = getOwnerId();
  return owner ? `pekok-user:${owner}:save:v1` : GUEST_SAVE_KEY;
}

export function currentHistoryKey(): string {
  const owner = getOwnerId();
  return owner ? `pekok-user:${owner}:history:v1` : GUEST_HISTORY_KEY;
}
