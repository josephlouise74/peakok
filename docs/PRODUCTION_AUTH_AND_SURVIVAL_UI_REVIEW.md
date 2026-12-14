# Production Auth + Survival UI Review — 2026-12-14

**Status:** IMPLEMENTED + VERIFIED (automated). Live Google sign-in acceptance pending a human OAuth completion.
**Production:** https://pekok-nihongo.vercel.app/ · Supabase `wreywwcwmdqnyisnqnos` · Vercel `pekok-nihongo` (`prj_V36YPO5s3xAk9xwRcfwynSds9T9Q`)

---

## 1. Root cause — "Sign-in is unavailable in this build"

`AuthModal` renders that message when `isSupabaseConfigured()` is false
(`src/game/auth.ts`), which requires both `NEXT_PUBLIC_SUPABASE_URL` and
`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` **at build time** (they are inlined by
`output: "export"`).

The production deployment `dpl_CNx1sxYaRBSiXgrH4ayPnc4UqsR4` (commit `bfaa721`)
was built **before** the Vercel env vars existed. Vercel env vars added after a
deploy do not retroactively apply — a fresh production build is required.

Verified via Vercel MCP `filter_project_envs` (project `pekok-nihongo`):

| Variable                               | Targets              | Status |
| -------------------------------------- | -------------------- | ------ |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | production + preview | set    |
| `NEXT_PUBLIC_SUPABASE_URL`             | production           | set    |
| `NEXT_PUBLIC_SITE_URL`                 | production           | set    |

Note: `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SITE_URL` are **production
only** — preview deployments will still show the unavailable state. Add them to
Preview if preview auth testing is wanted.

**Fix:** no code change needed for the gate itself — the truthful
`configured=false` branch is correct behavior. The fix is a redeploy after the
env vars exist (done via push to `main`, which triggers a Vercel production
build).

Local verification (MCP Playwright against `out/` built with `.env.local`):
the modal shows **Continue with Google**, email OTP, and Continue as guest —
the configured state renders correctly.

## 2. Automatic admin recognition

No code change required — the mechanism shipped in `bfaa721` already does this:

- `admin_users` row for `user_id = 6cc30ee3-7dff-410d-8274-83831177a722`
  (`josephlouisedeleon22@gmail.com`, role `admin`) was seeded by migration
  `0003` and verified in the production DB.
- After Google sign-in, `useAuthUser` restores the session; `useIsAdmin`
  (`src/components/useAdminStatus.ts`) queries `admin_users` with the user's
  own JWT — RLS policy `admin_users_select_own` allows reading only your own
  row. Result drives the Admin entry in `TopBar`/`AccountScreen`.
- The `admin-api` Edge Function independently re-verifies the caller JWT +
  `admin_users` row server-side on every request and writes `admin_audit_logs`.
  UI state is a hint only — the backend is authoritative.
- Persistence: role lives in Postgres, not localStorage/React state → survives
  refresh, logout/login, other tabs/devices.
- No self-promotion path: `admin_users` has no INSERT/UPDATE policies for
  `authenticated`; only the service role (inside `admin-api`) can write.

## 3. Survival button text/color conflicts — root cause and fix

**Root cause (two defects):**

1. `.survival-setup__start` and `.flashcard-setup__start` are `.btn-primary`
   buttons that also carried `background: var(--background)` (added so the
   sticky CTA area looked like a page-colored strip). Because the rule has the
   same specificity as `.btn-primary` but appears later in `globals.css`, it
   overrode the accent background — leaving `--accent-foreground` text on a
   page-colored button → the "Start Survival" label was effectively invisible.
   **Fix:** removed the background overrides; the accent button is opaque so no
   scrim is needed.

2. `.btn-primary` used `--accent` (`#f97316` light / `#fb923c` dark) as its
   fill. White text on `#f97316` is ≈ **2.8:1** — below WCAG AA 4.5:1 for the
   1rem/800 button label in the light theme. **Fix:** new semantic token
   `--accent-button` — light `#c2410c` (white text ≈ 5.2:1), dark `#fb923c`
   (dark text ≈ 7.6:1, unchanged look). Applied to `.btn-primary`,
   `.admin-tab.is-active`, and `.custom-tile__check` (the other accent-fill
   surfaces carrying `--accent-foreground` content).

3. `.segmented__btn.is-active` used `color: var(--accent)` for its label —
   same AA failure on the tinted active background. **Fix:** `var(--accent-text)`
   (the token designed for accent-colored text on surfaces). Disabled opacity
   raised `0.45 → 0.6` on `.segmented__btn:disabled` and
   `.flashcard-actions button:disabled` for legibility.

Progress bars / borders keep `--accent` (non-text graphics; brand brightness
preserved). Remaining `color: var(--accent)` small-text usages (eyebrows,
links) are a known follow-up — not part of the demonstrated regression.

## 4. Tests

- New `tests/survival-ui.spec.ts` (5 tests, chromium): computed-style WCAG AA
  contrast assertions (≥4.5:1) for `.survival-setup__start`,
  `.flashcard-setup__start`, and every `.segmented__btn` on the survival setup
  screen; active segmented button must resolve to `--accent-text`; sticky CTA
  must be inside the viewport; mobile 390px coverage.
- `npm run verify` — PASS (lint + typecheck + 156 unit tests).
- `npm run build` — PASS (static export).
- `npx playwright test --project=chromium --workers=2` — see §5 results.
- MCP Playwright manual pass on `out/` @ localhost:3000: auth modal shows
  Google + email + guest (configured state); dark-mode survival setup shows
  "Start survival" as `rgb(28,25,23)` on `rgb(251,146,60)` and active
  segmented label `#fdba74`.

## 5. Live acceptance status

- **Done:** env vars verified in Vercel Production; root cause confirmed as
  stale build; code fixes verified locally; admin DB row verified previously.
- **Done — real account verification:** a real Google sign-in as
  `josephlouisedeleon22@gmail.com` was completed against the production
  Supabase project (auth user `provider=google`, `last_sign_in_at`
  2026-12-14 15:59 UTC). On a local build with the same env vars, the session
  restored, `pekok-owner-id` was set to the admin UUID, the Account screen
  showed "Admin dashboard", and the dashboard loaded live data: 2 registered
  users, 8 sessions, overview stats, user profile with all four tabs.
- **Done — E2E env fix:** `.env.local` `NEXT_PUBLIC_SITE_URL` was changed from
  the production URL to `http://localhost:3000`. `NEXT_PUBLIC_*` values are
  baked into `out/` at build time; a production SITE_URL in a local build made
  auth callbacks redirect to the live site (broke the mocked-OAuth E2E). The
  production value remains set in Vercel env vars, which is what production
  builds use.
- **Pending:** the production redeploy (triggered by pushing this fix)
  must finish, then confirm on https://pekok-nihongo.vercel.app/ that the
  modal shows Google Sign-In. The OAuth handshake itself was observed
  reaching `accounts.google.com` with the correct Supabase `redirect_uri`
  (`https://wreywwcwmdqnyisnqnos.supabase.co/auth/v1/callback`) and
  `redirect_to=https://pekok-nihongo.vercel.app/auth/callback`.

### Test results (final)

- `npm run verify` — PASS (lint + typecheck + 156 unit tests)
- `npm run build` — PASS
- `npx playwright test --project=chromium --workers=2` — **55/55 PASS**
- Note: an earlier full run showed one intermittent `history.spec.ts`
  "Session not found" flake under parallel load; the spec passed 4/4 isolated
  runs and the final full suite was green. Unrelated to these changes
  (CSS/docs/new spec only).
