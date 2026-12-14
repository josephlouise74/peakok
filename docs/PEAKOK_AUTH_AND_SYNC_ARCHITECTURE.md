# PEAKOK Authentication & Sync Architecture

- **Purpose:** Optional Google sign-in, Guest Mode, local↔cloud sync, conflict resolution, and account isolation — all compatible with the static export.
- **Status:** APPROVED FOR IMPLEMENTATION — Decisions F/G/H applied 2026-12-14 (see `IMPLEMENTATION_READINESS_REVIEW.md`)
- **Research checked:** 2026-12-14. Sources: Supabase Google auth guide, Supabase connection docs, Supabase RLS docs.
- **Related:** `PEAKOK_GAME_HISTORY_SPECIFICATION.md`, `PEAKOK_DATABASE_AND_DRIZZLE_SCHEMA.md`, `PEAKOK_LEARNING_DASHBOARD_UX_SPEC.md`, `PEAKOK_IMPLEMENTATION_ROADMAP.md`

---

## 1. Product contract

> **Playing PEAKOK never requires an account.**

- Guest: full gameplay + local history/progress in `localStorage`. Zero network dependency for gameplay (Supabase env vars missing → app still works; already true today since only `/supabase-demo` uses Supabase).
- Account (Google only, v1): cloud backup of progress (`user_progress`) + sessions/feedback (`game_sessions`, `session_item_feedback`) + cross-device history.
- Sign-in is always user-initiated, always skippable, never a gate.

## 2. Auth flow (static-export compatible)

Supabase JS in the browser, PKCE flow via `@supabase/ssr` `createBrowserClient` (already installed, `utils/supabase/client.ts`).

```
Account screen ──► supabase.auth.signInWithOAuth({
                    provider: "google",
                    options: { redirectTo: `${origin}/auth/callback` }
                  })
        │
        ▼  (browser leaves to Google → Supabase callback)
/auth/callback (static page, client component)
        │  createBrowserClient detects ?code= → exchangeCodeForSession (PKCE)
        │  onAuthStateChange fires SIGNED_IN
        ▼
redirect to "/" (or stored sessionStorage returnTo)
        │
        ▼
Guest-migration + initial sync (see §4)
```

Implementation notes (verify against installed `@supabase/ssr@0.12.x`/`supabase-js@2.120` during Phase 5 — docs checked 2026-10/12 era; confirm exact code-exchange behavior of `createBrowserClient` on `?code=`):

- `redirectTo` must be whitelisted in Supabase Dashboard → Authentication → URL Configuration (Site URL + Redirect URLs). Add `https://pekok-nihongo.vercel.app/auth/callback` and `http://localhost:3000/auth/callback`.
- Google Cloud Console (manual, user action): OAuth consent screen (external, basic scopes only — `openid`, `email`, `profile`; NO Gmail/Drive scopes), Web OAuth client with authorized origin = site origin and redirect URI = `https://<ref>.supabase.co/auth/v1/callback` (the Supabase callback, shown on the Google provider dashboard page). Client ID+Secret go into Supabase Dashboard → Auth → Providers → Google. **Never** into the repo.
- Session persistence: `@supabase/ssr` browser client stores the session in cookies by default — works on static export since it's client-side JS. Alternative `storage: localStorage` is acceptable; pick one and be consistent (cookies preferred — standard SSR-client behavior, survives better).
- `supabase.auth.getUser()` for identity (never trust `getSession` claims alone for user id in security decisions — though for RLS the JWT is what matters; `user_id` sent on inserts must equal `auth.uid()` which RLS enforces regardless).
- `onAuthStateChange` listener drives: SIGNED_IN → migration+sync; SIGNED_OUT → revert to guest view (cloud data stays; local copy remains).
- Sign-out: `supabase.auth.signOut()` + clear in-memory auth state; local data untouched.

## 3. Data ownership model

| Data | Guest | Authed |
|---|---|---|
| `pekok-save-v1` (SaveData blob) | localStorage | **untouched** — account data lives under account-scoped keys (Decision G) |
| `pekok-user:<uid>:save:v1` | — | localStorage working copy + `user_progress.data` cloud mirror |
| `pekok-history-v1` (sessions+embedded feedback) | localStorage | **untouched** — guest history is never silently adopted |
| `pekok-user:<uid>:history:v1` | — | localStorage + `game_sessions`/`session_item_feedback` |
| Ownership markers | none | `pekok-owner-id` (= last migrated user id) + per-account keys |
| Auth identity | none | Supabase `auth.users` (Google) |
| Sync metadata | none | per-session `syncedAt`/`cloudSessionId`; `user_progress.revision` (server) + `client_updated_at` (diagnostic) |

**Account-scoped storage (Decision G):** guest keys `pekok-save-v1`/`pekok-history-v1` remain the guest stores forever. On sign-in, the account's own keys `pekok-user:<uid>:save:v1` / `pekok-user:<uid>:history:v1` become the live stores; guest data is imported ONLY through the explicit migration flow (§4), never by key aliasing. On logout the app returns to guest keys — cloud and account-local data are preserved, never deleted.

**Single-writer rule:** the active localStorage pair is always the live store the game reads/writes. Cloud is a replica. Sync is always local→cloud push (plus cloud→local pull on sign-in/other-device detection). No realtime requirement for v1 (poll on dashboard open + after each session if authed).

## 4. Guest → account migration & sync algorithm

Trigger points: (a) immediately after first SIGNED_IN on a device; (b) after each completed session while authed; (c) on dashboard open while authed (catch-up).

```
onSignedIn(user):
  1. Determine active stores: account keys pekok-user:<uid>:* become live;
     guest keys pekok-save-v1/pekok-history-v1 stay untouched.
  2. Owner guard (Decision G): read pekok-owner-id.
       - unset → first migration on this device: guest data MAY be imported
         (explicit user action or automatic first-sign-in import — UX decides;
         data is preserved either way).
       - == user.id → same account returning: resume normal sync.
       - != user.id → DIFFERENT account: do NOT auto-import guest data.
         Surface explicit choice on the account screen; preserve everything.
  3. pending = account-local sessions where syncedAt == null (plus save blob)
  4. if cloud user_progress missing → insert with revision=1
     if exists → CONFLICT PATH (§5, revision-based)
  5. upload pending sessions (oldest→newest):
       upsert game_sessions on (user_id, client_session_id)
         returning id → real cloud session id (works for new AND existing)
       upsert session_item_feedback rows on (session_id, client_feedback_id)
         with the resolved cloud session id + user_id
       ONLY after session+feedback confirmed → set syncedAt + cloudSessionId
  6. if cloud has sessions local lacks (other device) → paginated pull,
     union-merge by client_session_id into the account-local store
```

- **Ordering:** sessions before their feedback (composite FK requires the parent row to exist with matching `user_id`). Batch inserts (PostgREST bulk insert, ≤500 rows/call).
- **Idempotency:** `client_session_id` + `client_feedback_id` UUIDs + UNIQUE constraints + upsert `onConflict DoNothing`/`ignoreDuplicates` make every upload safe to retry.
- **Partial failure (Decision H):** a session is marked `syncedAt` ONLY after its row AND all feedback rows are confirmed. If the session row already exists remotely, still fetch its real `id` and upload any missing feedback — never skip feedback because the parent exists. Retries are always safe.
- **Offline:** the `syncedAt==null` flag IS the queue — no separate queue table. Retry on `online` event + dashboard open + next session end. Never block gameplay on sync.

## 5. Conflict resolution

| Scenario | Rule |
|---|---|
| Guest has sessions, cloud empty | Upload all (migration, subject to owner guard). |
| Guest AND cloud both have data | **Union-merge sessions/feedback** (append-only events — no true conflict). For `user_progress`: **server `revision` + optimistic concurrency (Decision F)** — see below. |
| `user_progress` write conflict | Client sends `{data, data_version, base_revision, client_updated_at}`. Server accepts only if `base_revision == current revision`, then increments. On mismatch: fetch latest → run deterministic merge → retry with new revision. `client_updated_at` is diagnostic ONLY — device clocks are unreliable and never decide correctness. Merge policy: union `seenCorrect`/`customSets`/`customSelection`, per-item mastery = max level then merge counters, `bests`/`stats` = element-wise max/played-sum is NOT safe (double-counting) — v1 rule: **newer `client_updated_at` wins per top-level section, with `seenCorrect`/`customSets` unioned** (documented approximation); unresolved divergences are preserved client-side, never silently destroyed. |
| Same session retried | `client_session_id` unique → upsert no-op; feedback upsert idempotent. |
| Network fails mid-sync | `syncedAt` flags remain null → retried next trigger. |
| User logs out | App returns to guest keys; account keys + cloud untouched. Local guest data fully usable. |
| Different account signs in on same device | `pekok-owner-id` guard (Decision G): never auto-import ambiguous data; explicit user choice required; all unsynchronized data preserved. |
| Two devices, same account | Sessions union fine. `user_progress` converges via revision retries; loser keeps a preserved copy if merge can't reconcile. |
| Cloud row deleted / account deleted | Cascade removes all cloud rows; account-local copy remains on that device (re-importable under owner guard). |

## 6. Security requirements

- RLS on all three tables (see DB doc §5) — the ONLY enforcement; frontend checks are UX, not security.
- `user_id` on every insert must equal `auth.uid()`; RLS `with check` rejects mismatches.
- Publishable key only (`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`) — already the pattern; **never** add service-role key anywhere near the client or repo.
- Google OAuth: basic scopes only; no Gmail API; no storing Google tokens beyond Supabase's session.
- No passwords handled by PEAKOK at all.
- `snapshot` jsonb contains question text only — no PII.
- Rate/abuse: a malicious user can only write their own rows; junk data harms only themselves. Acceptable; revisit if storage abuse appears.
- Session fixation: rely on Supabase PKCE; don't implement custom token handling.

## 7. New/changed client modules (proposed layout)

```
utils/supabase/client.ts          (existing — reuse; maybe add getUser helper)
utils/supabase/auth.ts            (new) signInWithGoogle, signOut, getSessionUser, onAuthChange
src/game/history.ts               (new, pure) session/mistake record types + store (pekok-history-v1)
src/game/historySync.ts           (new, pure-ish) upload/pull/merge logic — injectable supabase client for tests
src/game/save.ts                  (extend) owner-id key, data_version
src/components/AccountScreen.tsx  (new)
src/components/auth-callback…     app/auth/callback/page.tsx (new static route)
```

Keep `src/game/` framework-free: history record builders take `AppState` snapshots → `SessionRecord`; unit-testable like the reducer.

## 8. Failure & edge matrix

| Case | Behavior |
|---|---|
| Supabase env vars missing | App runs as guest-only; account screen shows "unavailable" state (don't crash — `createClient` currently `!`-asserts env; wrap) |
| Project paused (free tier) | Auth + sync fail → local guest mode continues; show "sync unavailable" not an error wall |
| OAuth cancelled | Redirect returns without code → land on `/` as guest; no error UI needed (or subtle toast) |
| OAuth error (`error` param) | `/auth/callback` shows inline error + retry link |
| Token expired | supabase-js auto-refreshes; on persistent failure → guest mode + re-auth prompt on next account visit |
| localStorage unavailable (private mode) | Game works in-memory (already true); history disabled silently; account screen notes cloud-only option degraded |
| Quota exceeded on history write | Best-effort like `writeSave`; trim oldest sessions first |

## 9. What auth does NOT change

- No middleware, no route protection, no SSR — `/` stays public and fully playable logged-out.
- `/supabase-demo` unchanged (still public-read `todos`).
- Game reducer untouched by auth state — auth lives beside it (GameApp already composes `save` + `state`; add `auth` similarly).

## 10. Open questions — RESOLVED 2026-12-14

- `user_progress` merge: **revision + deterministic merge** (Decision F), not timestamp LWW. `client_updated_at` demoted to diagnostic.
- Pull cloud history into account-local store: **yes**, paginated union-merge (Decision H).
- Abandoned sessions: **recorded** as `status:"abandoned"` via dispatch interception (Decision D).
- Account deletion UX: v1.1 (cascade handles data; UI copy documents it).
- Remaining external items: Google OAuth credentials, redirect allowlist, `MIGRATION_DATABASE_URL`, production migration approval — see `PEAKOK_OPEN_QUESTIONS_AND_DECISIONS.md` §B.
