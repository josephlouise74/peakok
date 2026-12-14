# PEAKOK Auth Flow Review — Modal & Desktop Layout Refactor

**Date:** 2026-12-14
**Status:** IMPLEMENTED + VERIFIED (see §6 and §7)
**Related:** `PEAKOK_AUTH_AND_SYNC_ARCHITECTURE.md` (approved auth/sync design), `IMPLEMENTATION_PROGRESS.md`

---

## 1. Current implementation map (as discovered)

| Piece                   | File                                       | Notes                                                                                                                                                                                                                       |
| ----------------------- | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Supabase browser client | `utils/supabase/client.ts`                 | `createBrowserClient` from `@supabase/ssr@0.12`; session persisted in **cookies** (base64url, chunked). Env: `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.                                           |
| Auth helpers            | `src/game/auth.ts`                         | `isSupabaseConfigured()`, `getSupabase()` (created a **new client per call**), `signInWithGoogle()` (PKCE OAuth → `/auth/callback`), `signOut()`.                                                                           |
| Auth state hook         | `src/components/useAuthUser.ts`            | `getSession()` + `onAuthStateChange`; returns `{user, client, configured, loading}`. Used by `GameApp` **and** `AccountScreen` → two listeners/clients per page.                                                            |
| OAuth callback          | `app/auth/callback/page.tsx`               | Static page; exchanges `?code=` via `exchangeCodeForSession`, else checks existing session, then `location.replace("/")`. Shows inline error on failure.                                                                    |
| Account screen          | `src/components/AccountScreen.tsx`         | Guest/Google sign-in + sign-out UI; calls `useAuthUser()` itself.                                                                                                                                                           |
| Storage ownership       | `src/game/owner.ts`                        | `pekok-owner-id` marker; guest keys `pekok-save-v1`/`pekok-history-v1` vs account keys `pekok-user:<uid>:save:v1`/`pekok-history-v1`. `save.ts`/`history.ts` resolve keys through `currentSaveKey()`/`currentHistoryKey()`. |
| Sync                    | `src/game/historySync.ts`                  | `runSync` = pull cloud → upload pending (`syncedAt==null` queue) → `user_progress` revision-merge. Never throws.                                                                                                            |
| Store switching         | `app/components/GameApp.tsx`               | Effect on `user?.id`/`authLoading`: first sign-in merges guest save+history into account stores; sign-out reverts to guest stores.                                                                                          |
| Homepage                | `app/page.tsx` → `GameApp` → `LobbyScreen` | `.deck-grid` was `1fr` → `repeat(3,1fr)` at ≥640px (4th card orphaned); `.mode-card`s Flashcards/Progress are block-level siblings.                                                                                         |
| Dialog primitive        | `components/ui/dialog.tsx`                 | Base UI dialog wrapper exists but **unused**, and its shadcn tokens (`bg-popover`, `bg-primary`, …) are **not defined** in `globals.css` — it would render unstyled. Not reused.                                            |

### Gaps found

1. **No email auth anywhere.** Product doc approved "Google only, v1"; the new requirement adds email sign-in → implemented as Supabase **magic-link OTP** (`signInWithOtp`), which reuses the existing `/auth/callback` PKCE `?code=` exchange — no new provider, no passwords.
2. **Duplicate auth clients/listeners.** `getSupabase()` returned a fresh `SupabaseClient` per call; `useAuthUser` was mounted twice (GameApp + AccountScreen) → two `getSession` + two `onAuthStateChange`.
3. **Account-switch owner-guard bug.** The sign-in effect treated "owner ≠ uid" identically for first-sign-in and account-switch: signing in as a _different_ account auto-imported guest data, contrary to Decision G (explicit choice required). Guest keys are never touched, so no cross-account leak, but the import should be first-sign-in only.
4. **Stale sync writes.** `runSync`'s `onProgressMerged → setSave` and the debounced `scheduleCloudSync` did not re-validate the active user; a sync started for account A could resolve after switching to B and write A's merged save under B's storage key.
5. **No auth gate/UX.** Nothing indicated auth state on `/`; authenticated-only flash was possible (lobby renders before `getSession` resolves) and there was no sign-in prompt.
6. **Layout:** `.deck-grid` 3-col breakpoint orphaned the 4th deck; `.app-main` is the inner scroll container with default (bright) scrollbars; lobby height at desktop forced vertical scroll.

## 2. Options evaluated

|                | A. Login page                                               | B. Auth modal (mandatory feel)                         | C. Auth modal + guest continuation                    |
| -------------- | ----------------------------------------------------------- | ------------------------------------------------------ | ----------------------------------------------------- |
| UX             | Interrupts; contradicts "playing never requires an account" | Blocks gameplay until auth — violates product contract | Matches contract: prompt once, guest always available |
| Architecture   | New route, redirect logic, returnTo handling                | Small: overlay on existing `/`                         | Same as B + dismiss state                             |
| Data ownership | Unchanged                                                   | Unchanged                                              | Unchanged — guest stores stay live                    |
| Static export  | Needs extra route handling                                  | None                                                   | None                                                  |

**Decision: Option C** — the approved architecture (`PEAKOK_AUTH_AND_SYNC_ARCHITECTURE.md` §1: "Sign-in is always user-initiated, always skippable, never a gate") makes guest continuation mandatory. The modal is a _prompt_, not a gate: dismissible via "Continue as guest", Escape, or backdrop.

## 3. Email authentication decision

- **Method: Supabase magic-link OTP** via `supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: <origin>/auth/callback } })`.
- Why: it is a first-class Supabase Auth method (email provider is enabled by default), requires no passwords (architecture §6: "No passwords handled by PEAKOK"), and the emailed link lands on the existing `/auth/callback` with a PKCE `?code=` that the current page already exchanges. No new routes or providers.
- Flow: enter email → `signInWithOtp` → "check your email" state (resend / different email) → user clicks link → `/auth/callback?code=…` → session → redirect `/` → `onAuthStateChange` SIGNED_IN → store switch + sync → modal dismisses. No second in-app step.
- Errors: shown via `role="alert"`; generic copy, no account-existence hints (Supabase OTP responses don't enumerate anyway).
- **External config still required (not code):** Supabase Dashboard → Authentication → URL Configuration must allowlist `<origin>/auth/callback` (same entry Google OAuth needs); for production email deliverability configure custom SMTP (default sender is rate-limited). Not verifiable from the repo — documented as pending.
- Email+password and other methods were **not** implemented: no existing usage, passwords are explicitly out of scope, and OTP is the simplest secure fit.

## 4. Authentication state machine

```
            ┌──────────────┐
            │ initializing │  authLoading=true (getSession pending)
            └──────┬───────┘
        ┌──────────┴──────────┐
        ▼                     ▼
 unauthenticated         authenticated
 (user=null)            (user=User)
        │                     │
        ▼                     │ SIGNED_OUT / token failure
   ┌─────────┐                │
   │ modal   │──guest/Esc──► dismissed (session-only)
   │ prompt  │                │
   │ OTP sent│                │
   └─────────┘                │
        │ signInWithOAuth / OTP verify
        └──────────► authenticating ──► authenticated
```

- `initializing`: `useAuthUser().loading` — GameApp renders a neutral loading shell; **no lobby, no modal, no authenticated UI** until resolved.
- `unauthenticated`: lobby + `AuthModal` (unless dismissed as guest this page-load).
- `authenticating`: modal-local busy state (email "Sending…", Google redirect pending). Session only becomes valid via provider callback — the UI never self-declares auth.
- `error`: modal-local error text; app remains usable as guest.
- Transitions are driven solely by `onAuthStateChange`/`getSession` on the single shared client.

## 5. Risk assessment & mitigations

| Risk                                      | Mitigation implemented                                                                                                                                                                                                                                         |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Multiple Supabase clients/listeners       | `getSupabase()` now returns a module-level singleton; `AccountScreen` receives auth via props instead of mounting `useAuthUser` again → one client, one listener set.                                                                                          |
| React Strict Mode double-mount            | Effects already clean up (`alive` flag + `unsubscribe`); singleton client makes remounts cheap and idempotent.                                                                                                                                                 |
| Stale `getSession` vs `onAuthStateChange` | `alive` guard on the promise; events are authoritative afterwards.                                                                                                                                                                                             |
| Sync resolving after account switch       | `onProgressMerged`/`scheduleCloudSync` re-check `authRef.current.user?.id` before `setSave`; sync timer re-validates user at fire time.                                                                                                                        |
| Account A → B switching                   | Owner guard split: `owner===null` → first-sign-in guest import; `owner!==uid` → plain store switch, **no** guest import (Decision G explicit-choice path deferred — guest data preserved, documented). Account-scoped keys prevent A's data rendering under B. |
| Guest→account merge                       | Unchanged approved path: merge guest save/history into account stores once, guest keys never deleted; `mergeSaveData`/`mergeCloudSessions` are idempotent union merges.                                                                                        |
| Sign-out                                  | `signOut()` → SIGNED_OUT → owner cleared, guest stores live, `guestDismissed` reset → modal reappears. Local/account data untouched.                                                                                                                           |
| OAuth callback replay                     | `?code=` exchange is single-use (PKCE); page redirects to `/` after success; error param → inline error + link home.                                                                                                                                           |
| Untrusted redirect params                 | `emailRedirectTo`/`redirectTo` are built from `window.location.origin` only — no user-controlled input.                                                                                                                                                        |
| Email enumeration                         | OTP flow + generic error copy.                                                                                                                                                                                                                                 |
| Offline/paused Supabase                   | `runSync` never throws; gameplay unaffected; modal still allows guest.                                                                                                                                                                                         |
| Keyboard shortcuts leaking through modal  | GameApp keydown handler early-returns while the modal is open.                                                                                                                                                                                                 |
| shadcn `Dialog` tokens undefined          | AuthModal uses `@base-ui/react/dialog` primitives directly with app CSS classes — no reliance on missing `popover`/`primary` tokens.                                                                                                                           |

## 6. Recommended implementation plan (executed)

- `src/game/auth.ts` — singleton client, `isValidEmail`, `signInWithEmailOtp`.
- `src/components/AuthModal.tsx` — new; Base UI dialog + app classes; email OTP form, Google button, guest continuation, sent/error states.
- `src/components/AccountScreen.tsx` — auth via props (no second `useAuthUser`).
- `app/components/GameApp.tsx` — loading shell while `authLoading`, modal visibility state, owner-guard fix, sync user-id guards, keyboard guard.
- `app/globals.css` — `.auth-*` styles, `.auth-loading`, subtle `.app-main` scrollbar, `.deck-grid` 2→4 cols, `.lobby-flashcards` width.
- Tests — `src/game/auth.test.ts` (validation), `tests/auth.spec.ts` (modal flows w/ mocked Supabase endpoints + forged session cookie), `tests/lobby-layout.spec.ts` (desktop grid/edges/overflow).
- No new providers, contexts, routes, or storage systems.

## 7. Defects found during E2E verification and fixed

| Defect                                                                      | Root cause                                                                                                                                                                                                           | Fix                                                                                                                                                     |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Modal rendered under the overlay; clicks intercepted; off-center            | Base UI renders `Backdrop` and `Popup` as **siblings** in the portal — `.auth-dialog` was `position: relative` with no z-index, so the z-80 overlay covered it and `place-items` centering never applied             | `.auth-dialog` is now `position: fixed; inset: 0; margin: auto; z-index: 90; height: fit-content` — self-centering, above the overlay                   |
| Forged-session E2E never authenticated                                      | `@supabase/ssr` derives the storage/cookie key from the project ref: `sb-<ref>-auth-token`, **not** `supabase.auth.token`                                                                                            | `tests/auth.spec.ts` computes `AUTH_COOKIE` from `SUPABASE_ORIGIN`                                                                                      |
| `/auth/callback` showed "PKCE code verifier not found" despite a valid flow | `createBrowserClient` sets `detectSessionInUrl: true`, so the SDK **auto-exchanges `?code=` during client init**; the page's manual `exchangeCodeForSession` raced it — the loser always fails (single-use verifier) | Callback page no longer exchanges manually; it polls `getSession()` (the source of truth) and redirects on session, erroring only after a 10 s deadline |
| Email tests hit the real Supabase project                                   | `signInWithOtp` calls `/auth/v1/otp?redirect_to=…` — the `**/auth/v1/otp` glob didn't match the query string                                                                                                         | Route patterns widened to `**/auth/v1/otp**`                                                                                                            |
| Invalid email showed no inline error                                        | Native `type="email"` + `required` constraint validation blocked the submit event before `isValidEmail` ran                                                                                                          | `noValidate` on the form; custom validation renders `role="alert"`                                                                                      |
| 1280×800 lobby overflowed `.app-main` by ~36 px                             | Lobby content slightly exceeded short desktop viewports                                                                                                                                                              | `@media (max-height: 840px)` compaction: tighter hero/screen padding, grid gap, card margins, and bottom padding                                        |

## 8. Verification results (2026-12-14)

- `npm run verify` (ESLint + `tsc --noEmit` + Vitest): **PASS** — 145 unit tests.
- `npm run build` (static export): **PASS**.
- `npx playwright test --project=chromium`: **46/46 PASS** (43 in the main run + 3 flaky `page.goto` timeouts that passed on isolated rerun — environment contention, not app defects). Run against the production `out/` artifact via `serve`.
- **Not verified live:** real Google OAuth consent flow and real Supabase email delivery — both require external provider configuration (see §3). E2E coverage uses mocked Supabase endpoints and a forged session cookie; it proves the app-side flow, not live provider auth.

## 9. Canonical site URL (added 2026-12-15)

`window.location.origin` was replaced by `src/game/siteUrl.ts`:

- `getSiteUrl()` returns `NEXT_PUBLIC_SITE_URL` (trailing slashes stripped)
  when configured, else `window.location.origin` (local dev / unconfigured
  builds), else `http://localhost:3000` outside the browser.
- `authCallbackUrl()` = `<site>/auth/callback` — used by both
  `signInWithEmailOtp` (`emailRedirectTo`) and `signInWithGoogle`
  (`redirectTo`, with the internal-path guard against `//` open redirects).
- `/auth/callback` redirects to `<site>/` after session confirmation.

**Required configuration**

- Vercel production env: `NEXT_PUBLIC_SITE_URL=https://pekok-nihongo.vercel.app`
  (baked in at build time; preview deployments should set their own or omit
  to fall back to the deployment origin).
- Supabase Dashboard → Authentication → URL Configuration:
  - Site URL: `https://pekok-nihongo.vercel.app`
  - Redirect allowlist: `https://pekok-nihongo.vercel.app/auth/callback`
- Google Cloud OAuth authorized redirect URI remains the **Supabase**
  callback `https://wreywwcwmdqnyisnqnos.supabase.co/auth/v1/callback` —
  never the Vercel app URL.

Not verified live: dashboard settings above must be confirmed in Supabase;
E2E continues to use mocked endpoints.

---

## 10. Production outage follow-up (2026-12-14)

The production modal showed "Sign-in is unavailable in this build" because the
deployed build predated the `NEXT_PUBLIC_SUPABASE_*` / `NEXT_PUBLIC_SITE_URL`
Vercel env vars — `NEXT_PUBLIC_*` values are inlined at build time, so env
changes require a redeploy. Env vars are now set for Production (publishable
key also covers Preview; URL/SITE_URL are Production-only). See
`PRODUCTION_AUTH_AND_SURVIVAL_UI_REVIEW.md` for the full write-up, the
Survival button CSS fixes, and remaining live-acceptance steps.
