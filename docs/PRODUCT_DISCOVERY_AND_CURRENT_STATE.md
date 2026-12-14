# PEKOK — Product Discovery & Current State

- **Date:** 2026-12-15
- **Status:** VERIFIED against source + production Supabase (read-only)
- **Purpose:** Single source of truth for what exists today before planning Admin/Player UX, My Profile, and Multiplayer.
- **Scope rule for this document:** every claim carries a label — **Verified** (source/schema/config), **Recommended**, **Alternative**, **Decision required**, **Deferred**, **Unknown**.

---

## 1. Application shape — Verified

PEKOK is a **single-route, reducer-driven SPA**. `app/page.tsx` renders `GameApp` (`app/components/GameApp.tsx`), which owns one `appReducer` state machine (`src/game/reducer.ts`, actions in `src/types.ts` `AppAction`). "Navigation" is the `screen` field of `AppState` — **no React Router, no per-screen URL**.

Current `Screen` union (`src/types.ts:7-28`):

```
lobby | deck | study | quiz | survival | typer | summary | packs | learn |
survivalSetup | customSet | flashcardSetup | flashcards | progress | history |
session | mistakes | account | admin | adminUser | adminSession
```

The older `PEAKOK_GAME_MODE_INVENTORY.md` lists only the first 13 values — it predates the dashboard/admin work. **Reconciliation note:** treat that doc's *mode mechanics* as still accurate, but its screen list and "Supabase surface" section (§2.3) as outdated. Current Supabase surface is documented below.

Stack (Verified, `package.json`): Next.js 16.4.6 (`output: "export"` static export), React 19.3, Tailwind v4, Base UI (`@base-ui/react`), `@supabase/ssr` 0.12.7 + `@supabase/supabase-js` 2.120, lucide-react icons, Vitest + Playwright. No router package, no realtime-specific package (supabase-js includes Realtime).

## 2. Game inventory — Verified (corrected)

Decks are content collections, not games (`src/data/decks.ts`):

| Deck | Entries | Modes offered |
|---|---|---|
| hiragana ひらがな | ~71 quiz-eligible | study, speedrun, survival, typeRomaji |
| katakana カタカナ | ~71 | study, speedrun, survival, typeRomaji |
| kanji-n5 漢字 N5 | full KANJI_N5 | study, speedrun, survival, typeRomaji + packs, custom sets, listening challenge |
| vocab-opposites 反意語 | 34 words | study, speedrun, survival (no typer) |

Playable experiences (Verified):

1. **Speedrun quiz** — fixed-count MC (`quiz` screen), speed+accuracy scoring.
2. **Survival** — lives/combo MC with setup screen (`survivalSetup` → `survival`).
3. **Type the Romaji** — timed grid, local `typerReducer` inside `TypeRomajiScreen`, emits a session record via `onSession` (`handleTyperSession` in GameApp).
4. **Flashcards** — flip self-grade or type-to-check (`flashcardSetup` → `flashcards`), supports `mixed` deck.
5. **Study** — browse/detail, not scored.
6. **Learn** — kanji card queue (`learn`), unscored.
7. **Kanji Packs / Custom Sets** — containers parameterizing quiz/survival/learn.
8. **Progress / History / Session detail / Mistakes / Account** — personal dashboard screens (new since the inventory doc).
9. **Admin / AdminUser / AdminSession** — admin dashboard screens.

Scoring/mastery rules live in `src/game/scoring.ts`, `src/game/mastery.ts` (per `peakok-game-logic` skill): speedrun = 100 + speed bonus (≤150); survival = 100 × combo multiplier (cap ×3); mastery levels 0–4, `MASTERED_LEVEL` 3, 7-day review window.

## 3. Authentication — Verified

- Providers: **Google OAuth + email magic-link OTP** (PKCE), both via `src/game/auth.ts`; callback page `app/auth/callback/page.tsx` polls `getSession()` (SDK auto-exchanges `?code=`).
- Session storage: cookies via `@supabase/ssr` `createBrowserClient` (`utils/supabase/client.ts`); singleton client via `getSupabase()`.
- `useAuthUser()` (`src/components/useAuthUser.ts`) is the single auth source: `getSession()` + `onAuthStateChange`; returns `{user, client, configured, loading}`.
- Canonical origin: `src/game/siteUrl.ts` — `NEXT_PUBLIC_SITE_URL` baked at build time.
- Guest play is fully supported; `AuthModal` is a dismissible prompt, never a gate (`authModalOpen = !authLoading && !user && !guestDismissed`).
- Sign-out reverts to guest stores; account data untouched.

## 4. Data ownership & sync — Verified

`src/game/owner.ts`: guest keys `pekok-save-v1` / `pekok-history-v1`; account keys `pekok-user:<uid>:save:v1` / `pekok-user:<uid>:history:v1`; `pekok-owner-id` guard prevents cross-account adoption.

`GameApp.tsx` auth-transition effect (~lines 121–181):
- First sign-in on device (`previousOwner === null`) → merge guest save+history into account stores once; guest keys preserved.
- Different account (`previousOwner !== uid`) → plain store switch, **no** guest import.
- Sign-out → guest stores live again.

`src/game/historySync.ts` `runSync`: pull cloud → upload pending (`syncedAt == null` queue) → `user_progress` revision-merge. Debounced 1500 ms via `scheduleCloudSync`; retried on `online` event; never throws; re-validates `user.id` before applying merged saves (account-switch guard).

Local history: `src/game/history.ts` — sessions appended on round completion and abandonment (`recordAbandonedIfActive`, `buildRoundSession`); cloud tables `game_sessions` + `session_item_feedback` with idempotent upserts.

## 5. Admin infrastructure — Verified (exists and deployed)

| Piece | Evidence |
|---|---|
| `admin_users` table | `drizzle/schema.ts:92`; **prod row verified**: `user_id = 6cc30ee3-7dff-410d-8274-83831177a722`, `role = admin` (MCP `execute_sql`, 2026-12-15) |
| `admin_audit_logs` | `drizzle/schema.ts:100`; **prod has 3 rows**; **no RLS policies** → service-role only |
| `is_admin()` + RLS | migrations `0001`–`0003`; owner policies on `game_sessions`, `session_item_feedback`, `user_progress`; `admin_users` has `admin_users_select_own` (authenticated SELECT own row only) — all verified in `pg_policies` |
| `admin-api` Edge Function | `supabase/functions/admin-api/index.ts` — deployed v1, `verify_jwt: true`; per-request JWT verify + `admin_users` check; actions: `overview`, `list_users`, `user_overview`, `user_sessions`, `session_detail`, `user_feedback`; every call writes an audit row; service-role key server-side only |
| Typed client | `src/game/adminApi.ts` — `supabase.functions.invoke("admin-api")` wrappers |
| `useIsAdmin` | `src/components/useAdminStatus.ts` — reads own `admin_users` row via user JWT; returns `boolean \| null` (null = unresolved); **UI hint only** |
| Admin screens | `src/components/admin/` — `AdminDashboard` (overview + users tab), `AdminUsersTable` (search/provider/sort/pagination), `AdminUserProfile` (overview/progress/history/feedback tabs), `AdminUserProgress`, `AdminUserHistory`, `AdminUserFeedback`, `AdminSessionDetail` |
| Admin navigation | `Screen` values `admin`/`adminUser`/`adminSession`; actions `openAdmin`, `openAdminUser`, `openAdminSession`; `TopBar.backAction` maps `admin`→lobby, `adminUser`→admin, `adminSession`→adminUser/admin |
| Admin UI gating | `GameApp.tsx:641-682` — admin screens render only when `isAdmin === true && supabaseClient`; otherwise an explicit "Not available / Administrator access is required" gate. Menu item and AccountScreen button appear only when `isAdmin === true` |

**Admin entry points today (Verified):**
1. Three-dot menu (`TopBar.tsx:193-206`) — item labeled **"Admin"** with `ShieldCheck` icon, only when `isAdmin === true`.
2. `AccountScreen` (`AccountScreen.tsx:100-108`) — "Admin dashboard" button, same condition.

**Admin exit today (Verified):** TopBar back arrow — `admin` → `exitToLobby`; `adminUser` → `admin`; `adminSession` → `adminUser`/`admin`. Escape key handled in `GameApp` keydown (~lines 534-559). No dedicated "Back to Pekok" label — it uses the generic back arrow and "Back to lobby" on the unauthorized gate.

## 6. Menu & navigation UX today — Verified

`TopBar` (`src/components/TopBar.tsx`) renders on every screen except the auth-loading shell. Three-dot menu (`TopBarMenu`, lines 131-253) contains, in order:

1. `Sound on/off` (menuitemcheckbox)
2. `Progress` → navigate to `progress`
3. `Admin` (admins only) → `openAdmin`
4. Separator + `References` group: Hiragana chart, Katakana chart, JLPT N5 kanji list (`next/link` to `/learn/*` static pages)
5. Theme segmented control: Light / Dark / System

Menu behavior (Verified): outside-pointerdown and Escape close it; `aria-haspopup="menu"`, `role="menu"`; no scroll container, no group labels except "References"; no focus trap (Base UI dialog not used here — plain div).

**There is no "My Profile" or "Account" menu item.** The account screen (`account`) is reached only via Progress screen → Account button (`ProgressScreen.tsx:110`). The lobby has deck cards + Flashcards + Progress cards; no account/avatar entry in the header.

## 7. Production database — Verified (Supabase MCP, read-only, 2026-12-15)

Project `wreywwcwmdqnyisnqnos`, Postgres 17.12, `ACTIVE_HEALTHY`, region ap-southeast-1.

| Table | RLS | Rows |
|---|---|---|
| `public.todos` | on (public read — intentional `/supabase-demo`) | 0 |
| `public.game_sessions` | on, owner policies (select/insert/update/delete) | 9 |
| `public.session_item_feedback` | on, owner policies | 3 |
| `public.user_progress` | on, `progress_owner_all` | 2 |
| `public.admin_audit_logs` | on, **no policies** (service-role only) | 3 |
| `public.admin_users` | on, `admin_users_select_own` only | 1 |

`auth.users` previously verified: 2 users — admin `6cc30ee3-…` (google, email verified) + one other Google user.

**Correction to older docs:** `ADMIN_DASHBOARD_ARCHITECTURE_REVIEW.md` §2 states "Production contains only `public.todos`" — that was true on 2026-12-14 *before* migrations 0000–0003 were applied; it is now **outdated**. `IMPLEMENTATION_PROGRESS.md` and this document reflect the applied state.

## 8. Realtime status — Verified

- **No Realtime usage exists** in the codebase (no `channel(`, `presence`, or `postgres_changes` references).
- supabase-js 2.120 includes `supabase.channel()` / `realtime` — no new dependency strictly required (Verified from package.json; API details deferred to `MULTIPLAYER_TECHNICAL_ARCHITECTURE.md`).
- Supabase Realtime capabilities (per Context7 `/supabase/realtime` docs, checked 2026-12-15): **Broadcast** (ephemeral messages, optional `ack`, optional self-echo, optional replay on private channels), **Presence** (shared state/keys), **Postgres Changes** (CDC subscriptions). **Private channels** require RLS authorization via `realtime.messages` policies and the project "Allow public access" setting disabled; broadcast/presence authorization is cached per connection and refreshed on JWT change.

## 9. Constraints that shape all future work — Verified

- `output: "export"`: no API routes, no SSR, no middleware. All privileged backend work must go through Supabase Edge Functions (existing `admin-api` is the precedent).
- Game logic in `src/game/` is pure/framework-free; new engine code (e.g., a future multiplayer reducer) should follow the same convention (per `peakok-game-logic` skill).
- `Screen` union + `AppAction` union are the extension points for new areas — additive members, no router needed.
- Static reference pages exist at `/learn/hiragana|katakana|kanji-n5`; a room invite URL must work within this constraint (query param on `/`, not a dynamic route — see multiplayer docs).
- Free-tier Supabase auto-pauses when inactive — relevant for Realtime availability.

## 10. Gaps relevant to this planning effort

| Gap | Status |
|---|---|
| Admin label in menu is "Admin", not "Admin Dashboard"; no explicit "Back to Pekok" action (generic back arrow → lobby) | Verified — UX improvement target |
| No My Profile / Account entry in three-dot menu; account reachable only via Progress → Account | Verified — UX improvement target |
| `isAdmin` is `null` while resolving; menu hides Admin item during resolution (correct), but there is no visual distinction between "not admin" and "still checking" | Verified |
| Admin screens have no in-dashboard "return to game" CTA — only TopBar back | Verified |
| No room/multiplayer code, tables, or UI exists | Verified — greenfield |
| `game_sessions.game_mode` CHECK may need extending for multiplayer variants | Unknown — check migration 0001 constraints before schema work |
| Flashcard scoring uses speedrun points for non-survival modes | Known quirk (Open Questions §A.1 resolved: keep, label appropriately) |
| `nodemailer` dependency unused | Known, leave alone |

## 11. Tools & skills available — Verified

- `.agents/skills/`: `peakok-game-logic`, `supabase`, `supabase-postgres-best-practices`, `frontend-design`, `tailwind-design-system`, `vercel-react-best-practices`, `web-design-engineer`, `shadcn`.
- `.devin/mcp_config*.json` + AGENTS.md table: Context7, Codegraph/graphify, Supabase MCP, Vercel MCP, Playwright MCP / `browse`, Chrome DevTools, GitHub, Inspo, shadcn/21st.
- Supabase MCP used read-only here (`get_project`, `list_tables`, `execute_sql` SELECTs). No writes performed.
- Not exercised this session: Playwright MCP visual pass (documented as a recommended pre-implementation step), Vercel MCP (deployment already verified in prior tasks per `IMPLEMENTATION_PROGRESS.md`).

## 12. Document reconciliation summary

| Document | Status |
|---|---|
| `PEAKOK_GAME_MODE_INVENTORY.md` | Mode mechanics accurate; screen list + Supabase surface outdated (pre-dashboard) |
| `ADMIN_DASHBOARD_ARCHITECTURE_REVIEW.md` | Design accurate; §2 "prod = todos only" superseded — migrations applied |
| `AUTH_FLOW_REVIEW.md` | Current through 2026-12-15 (canonical URL section) |
| `PEAKOK_OPEN_QUESTIONS_AND_DECISIONS.md` | §A resolved; §B external items partially done (env vars set per progress log); live OAuth acceptance still pending |
| `IMPLEMENTATION_PROGRESS.md` | Current; this planning task appends a new entry |
