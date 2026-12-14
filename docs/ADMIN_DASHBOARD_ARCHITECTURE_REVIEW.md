# Admin Dashboard — Architecture Review

- **Date:** 2026-12-14
- **Status:** Discovery complete; implementation follows this document.

## 1. Current architecture (verified against the repo)

- Next.js 16 static export (`output: "export"`). No API routes, no SSR, no middleware. All screens are client components switched by a `screen` union in `AppState`/`appReducer` (`src/types.ts`, `src/game/reducer.ts`). There is no router involvement in app screens.
- Supabase browser client only: `utils/supabase/client.ts` (`@supabase/ssr` `createBrowserClient`), singleton via `getSupabase()` in `src/game/auth.ts`.
- Auth: Google OAuth + email OTP (PKCE) → `/auth/callback`. `useAuthUser()` (`src/components/useAuthUser.ts`) is the single auth source; `GameApp` owns the auth↔store switch, guest→account migration, and `runSync` scheduling.
- Storage ownership (Decision G): guest keys `pekok-save-v1`/`pekok-history-v1`; account keys `pekok-user:<uid>:*`; `pekok-owner-id` guard prevents cross-account adoption.

## 2. Database state (verified via Supabase MCP, 2026-12-14)

- Project `wreywwcwmdqnyisnqnos`, Postgres 17.12, ACTIVE_HEALTHY.
- **Production contains only `public.todos`.** Drizzle migrations `0000`/`0001` (game_sessions, session_item_feedback, user_progress + CHECKs/FKs/RLS) are generated but **NOT applied** — no `MIGRATION_DATABASE_URL` is configured locally and no `supabase/migrations/` history exists.
- `auth.users` has 2 users: admin `6cc30ee3-7dff-410d-8274-83831177a722` (google) and one other google user.
- No Edge Functions exist (`supabase/` contains only `config.toml`).

## 3. Session lifecycle (already implemented — no changes needed)

- `buildRoundSession` (speedrun/survival/flashcards) and `buildTyperSession` (typeRomaji) capture `startedAt` (from `roundStartedAt`/typer start — actual game start, preserved across the round), `endedAt`, `durationMs` (elapsed, includes any in-round time; paused survival questions still count wall-clock — documented), `status`, `endReason`.
- `started_at`/`ended_at` are `timestamptz`; sync writes ISO strings — timezone-safe.
- Abandoned sessions are recorded on `exitToLobby`/`restartRound` via `recordAbandonedIfActive`.
- Feedback kinds: `incorrect_answer`, `timeout`, `self_grade_again` — no fabricated mistakes. TypeRomaji records answered/unanswered sets only.
- Local→cloud sync: `historySync.ts` upserts on `(user_id, client_session_id)` and `(session_id, client_feedback_id)`; `syncedAt==null` is the retry queue; `user_progress` uses server `revision` optimistic concurrency.

## 4. Gaps vs. the admin requirements

| Requirement | Status |
|---|---|
| Admin identity/role | Missing — no `admin_users` table, no admin UI, no backend |
| Cross-user data access | Impossible under current RLS (owner-only) — needs privileged backend |
| Privileged backend | Missing — static export forbids API routes; Supabase Edge Function is the only compatible option |
| User list/search/sort/paginate | Missing |
| User profile/progress/history/session detail | Missing (client has per-user views only via local history) |
| Audit logging | Missing |
| Timestamp/duration capture | ✅ Already correct |
| Guest→account sync | ✅ Implemented per Decisions G/H/F |

## 5. Admin authorization design

- New table `admin_users(user_id uuid PK → auth.users(id) ON DELETE CASCADE, role text CHECK in ('admin'), created_at timestamptz)`. Seed `6cc30ee3-…` idempotently (`ON CONFLICT DO NOTHING`).
- RLS enabled. Only policy: `SELECT` own row (`auth.uid() = user_id`) so the client can resolve "am I admin" for navigation. No INSERT/UPDATE/DELETE policies for `authenticated` — writes happen only via service role (Edge Function / SQL).
- **No self-promotion path exists**: no policy lets a user write `admin_users`.

## 6. Backend design — Supabase Edge Function `admin-api`

Static export rules out Next.js API routes; the Edge Function is the only privileged backend compatible with the architecture. It runs Deno-side with the auto-provided `SUPABASE_SERVICE_ROLE_KEY` (never in the browser bundle).

Request flow per call:

1. Gateway `verify_jwt` rejects missing/invalid JWTs.
2. Function reads `Authorization: Bearer` token → `auth.getUser(token)` → verified `user.id`.
3. Service-role client checks `admin_users` for `(user.id, 'admin')` → 403 otherwise.
4. Validates `action` against an allowlist + sanitizes params (UUIDs, page bounds, enums). No arbitrary table/SQL.
5. Performs read-only queries; writes only to `admin_audit_logs`.

Actions (single endpoint, discriminated `action` field):

| action | returns |
|---|---|
| `overview` | totals: users, sessions, feedback, practice time; recent signups; recent sessions |
| `list_users` | paginated user summaries (from `auth.admin.listUsers` + SQL aggregates) |
| `user_overview` | auth profile + aggregate stats + mode breakdown |
| `user_progress` | `user_progress.data` SaveData blob (client renders mastery vs. dataset) |
| `user_sessions` | paginated session rows (filters: mode, deck, status, date range; sort) |
| `session_detail` | one session row + its feedback rows |
| `user_feedback` | paginated feedback for a user (kind filter) |

Aggregation is done in SQL functions (`admin_user_stats`, `admin_user_mode_stats`, `admin_overview_stats`) marked `SECURITY INVOKER` with `EXECUTE` revoked from `public`/`anon`/`authenticated` and granted only to `service_role` — avoids N+1 and avoids exposing aggregates to users.

`auth.admin.listUsers` supplies email, `created_at`, `last_sign_in_at`, `app_metadata.providers`, `user_metadata` (name/avatar — used only as display fallbacks).

Audit: `admin_audit_logs(admin_user_id, action, target_user_id, session_id, result, created_at)` — RLS enabled, **no policies** (service-role only). Every action logs admin id + action + target + result; no tokens/PII beyond ids.

## 7. Frontend design

- `src/game/adminApi.ts` — typed client over `supabase.functions.invoke("admin-api")`. No service key, no direct cross-user queries.
- `useIsAdmin` hook — `SELECT` own `admin_users` row via browser client (RLS); returns `loading | true | false`. Resolved once in `GameApp`, passed to `TopBar` (menu item) and `AccountScreen` (Admin button). Admin screens self-gate and show an unauthorized state regardless.
- New screens in the existing `Screen` union: `"admin"` (overview + users table), `"adminUser"` (profile w/ tabs), `"adminSession"` (session detail). State fields `adminUserId`, `adminSessionId` (cloud row UUIDs) + actions `openAdminUser`, `openAdminSession`.
- Components under `src/components/admin/`: `AdminDashboard`, `AdminUsersTable`, `AdminUserProfile`, `AdminSessionDetail`, plus shared formatting in `src/components/adminFormat.ts` (reuses `formatMs`, `MODE_LABELS`, `END_REASON_LABELS`).
- Deck mastery is computed client-side from the returned `SaveData` blob using existing `src/data/*` definitions — the Edge Function stays dataset-free.
- Fetching: per-view `useEffect` with abort/stale-guard (`alive` flag), debounced search (300 ms), server-side pagination (25/page, 50 option), loading/empty/error states.

## 8. Risks & mitigations

| Risk | Mitigation |
|---|---|
| Service-role key leak | Only referenced inside `supabase/functions/`; `NEXT_PUBLIC_*` untouched; grep-verify build output |
| Admin URL accessed by non-admin | Edge function re-verifies JWT + `admin_users` on every call; UI gate is cosmetic only |
| `auth.users` not exposed via PostgREST | `auth.admin.listUsers` inside the function only |
| Aggregate leakage via SQL functions | `REVOKE EXECUTE` from public/anon/authenticated; service_role only |
| Stale cross-user data in UI | Keyed fetch effects + abort guards; user switch clears selection state |
| Prod migrations pending approval | Additive-only migration; applied via approved channel; documented below |

## 9. Required schema changes (Drizzle + custom SQL)

- `admin_users`, `admin_audit_logs` tables (Drizzle schema + generated migration).
- Custom migration: FKs to `auth.users`, RLS policies, admin seed, aggregate SQL functions, supporting indexes (`game_sessions(user_id, started_at desc, id desc)`, `session_item_feedback(user_id, feedback_kind, occurred_at desc)`).
