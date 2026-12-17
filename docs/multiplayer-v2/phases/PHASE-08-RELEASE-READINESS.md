# PHASE 08 — RELEASE READINESS

**Status:** AUDIT COMPLETE — GO/NO-GO PUBLISHED — NO PRODUCTION ACTIONS TAKEN

Release preparation only. Nothing was committed, pushed, migrated, or
deployed. This document separates **local verification**, **test-environment
verification**, and **production verification** — a green local result does
not imply release authorization.

---

## 1. Verification evidence (local, this session)

| Check                                                 | Result                  | Evidence                                                                                                                |
| ----------------------------------------------------- | ----------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `npm run verify` (lint + typecheck + Vitest)          | **PASS**                | 0 lint errors (1 pre-existing `exhaustive-deps` warning in `AccountScreen.tsx`), typecheck clean, **212/212 tests**     |
| `npm run build` (static export)                       | **PASS**                | Next 16.4.6 Turbopack, 14/14 static pages, fresh `out/`                                                                 |
| Full Playwright Chromium suite                        | **PASS — 70/70 (4.3m)** | Phase 07 run, before Phase 08 doc-only changes (no code changed since)                                                  |
| Individual mp specs (9/9 have passed on current code) | **PASS individually**   | incl. Type Romaji lifecycle, force-end→forfeit→rematch @390px/dark/rm, ready-gate rematch, `is-active` chip assertion   |
| Combined mp-spec run                                  | **PASS — 9/9 (3.1m)**   | Phase 08 authorized retry: `multiplayer` + `mp-history`, chromium `--workers=2`, fresh `out/`, stale-server check clean |
| Responsive screenshot QA                              | **PARTIAL**             | menu view only — see §5                                                                                                 |

## 2. Deployment surface audit (verified against live project)

**Supabase project `wreywwcwmdqnyisnqnos` — applied migrations** (via MCP
`list_migrations`): through `20261216120001_mp_answer_rpc_hardening`.

**Unapplied:** `supabase/migrations/20261216130000_mp_surrender.sql`
(untracked locally, ~545 lines) containing:

1. `multiplayer_match_players_status_check` += `'surrendered'`
2. `surrendered_at timestamptz` column
3. `public.surrender_mp_match(uuid, uuid)` — security-definer RPC:
   membership + in-progress + disconnect-grace + active guards; idempotent
   (already-surrendered returns state before grace check); conditional
   `UPDATE ... WHERE status='active'` terminal transition; does **not** touch
   room membership
4. `submit_mp_answer` / `submit_mp_typed_answer` `CREATE OR REPLACE` —
   byte-identical except `FOR UPDATE` on the match-player read (serializes
   answer-vs-surrender races on the row lock)

**RPC permissions:** all three functions are `security definer` with
`revoke all` from `public`/`anon`/`authenticated` and `grant execute` to
`service_role` only — clients cannot invoke them directly; only
`rooms-api` (service role) can. Verified in migration source.

**Edge Function `rooms-api`:** deployed **v12** (updated_at epoch
1797379739333). Working tree carries **+121/−13 lines** vs HEAD:

- `ACTIONS` += `"surrender_match"` → `handleSurrenderMatch` (thin RPC
  wrapper; returns 503 `unavailable` if function missing — deploy-safe)
- `handleFinishMatch`: member early-exit now records `surrendered` +
  `surrendered_at` (defensive path; no client reaches it)
- `finalizeMatch` pass-1: set-based `active → forfeited`; pass-2 ranks
  `finished` only → DNF gets `rank=null`
- `matchInfoFor` += `matchIndex` (additive)

**Frontend:** all changes client-side; `MpPlayMode`, results/standings/lobby
UX, surrender dialog (two-step confirm), host "End match" (`finish_match
force:true` — existing contract), dead lobby "End room" removed.

## 3. Deployment sequence (recommended — NOT executed)

Order matters because the RPC must exist before `surrender_match` succeeds,
but every intermediate state fails safe:

1. **Apply migration `20261216130000_mp_surrender.sql`** — additive
   (new status value, new nullable column, new function, hardened RPC
   bodies). Zero-downtime; old rooms-api keeps working because the new
   status is simply never written and the RPC bodies are behavior-identical
   except locking.
2. **Deploy `rooms-api`** (`supabase functions deploy rooms-api`) — adds
   `surrender_match` action, DNF-aware finalize, `matchIndex`. Until the
   migration lands it already returns graceful 503s; after migration it is
   fully functional. Old frontends are unaffected (they never send the new
   action; `matchIndex` is ignored if absent).
3. **Deploy frontend** (Vercel, whenever) — surrender UI appears; until
   step 2 it surfaces a polite error. `matchIndex` populates once step 2
   is live.

Any subset order is _safe_; only surrender functionality requires all three.

## 4. Compatibility & rollback

**Forward compat:**

- Old client + new backend: status strings pass through unvalidated
  (`mpApi` types `status: string`) — a hypothetical `surrendered` row
  renders via fallback labels; no crash path.
- New client + old backend: `surrender_match` → unknown-action/503 error →
  user-facing error message; `matchIndex` absent → `#n` omitted (already
  coded defensively).
- Mixed-version rooms: settings/mode validation is server-side; no new
  modes ship in this release.

**Rollback:**

- _Migration revert:_ must first remap any `status='surrendered'` rows
  (to `'forfeited'` or `'finished'`) before restoring the old CHECK
  constraint, then restore pre-`FOR UPDATE` RPC bodies (from
  `20261216120001`) and `drop function surrender_mp_match`. The `FOR
UPDATE` revert re-opens the answer/surrender race — only revert if the
  hardened version itself is implicated.
- _rooms-api revert:_ redeploy v12. v12's finalize treats `surrendered`
  rows as non-finished/non-active → `rank=null`, which is the intended DNF
  semantics anyway; verify standings render before declaring rollback
  clean.
- _Frontend revert:_ standard Vercel rollback; no data coupling.

## 5. Responsive screenshot QA — PARTIAL

Completed this session against fresh `out/` (script:
`scripts/phase08-screenshots.mjs`, shots in `test-results/phase08-shots/`):

- **Menu view: 10 widths (320–1440) × light/dark = 20 shots + 2
  reduced-motion @390px** — `scrollWidth === clientWidth` at every width
  (no horizontal overflow), `readyState=complete` all passes.
- **Not covered:** in-match, lobby, results, surrender dialog, standings,
  learning-review views — all require live rooms-api/backend, currently
  quota-degraded; per instruction, production backend was not hammered.
  These remain owed before release sign-off.

**Environment note (root cause of earlier flakiness):** a wedged
`serve out -l 3000` process (PID 49420, started previous night) was
squatting on :3000 — accepting TCP but stalling browser navigations. It
was the likely cause of the lobby-layout `page.goto` timeouts in the
combined run AND probably contributed to earlier "mystery" e2e flakes.
Killed and documented; `serve` should be checked for stale processes
before future e2e runs (`netstat -ano | grep :3000`).

## 6. Outstanding items — go/no-go table

| #   | Item                                                                                                                                                       | Category                | Status                                                                     | Blocks release?                |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- | -------------------------------------------------------------------------- | ------------------------------ |
| 1   | `npm run verify` + `build`                                                                                                                                 | local                   | ✅ PASS                                                                    | no                             |
| 2   | Full Chromium suite 70/70                                                                                                                                  | local/test-env          | ✅ PASS                                                                    | no                             |
| 3   | All 9 mp specs pass individually                                                                                                                           | test-env (prod backend) | ✅ PASS                                                                    | no                             |
| 4   | **Combined 9/9 mp-spec run**                                                                                                                               | test-env                | ✅ PASS — 9/9 in 3.1m (chromium, workers=2, fresh build)                   | no — gate cleared              |
| 5   | Responsive screenshot QA — menu                                                                                                                            | local                   | ✅ PASS (20+2 shots, no overflow)                                          | partial                        |
| 6   | Responsive screenshot QA — mp views (match/lobby/results/surrender/standings/review @ 320–1440, light/dark, rm)                                            | test-env                | ❌ NOT DONE — needs live backend                                           | **yes — UX gate**              |
| 7   | Migration `20261216130000` apply                                                                                                                           | production              | ⏸ awaits authorization                                                     | yes for surrender feature      |
| 8   | `rooms-api` redeploy (v12→new)                                                                                                                             | production              | ⏸ awaits authorization                                                     | yes for surrender + matchIndex |
| 9   | Frontend deploy                                                                                                                                            | production              | ⏸ awaits authorization                                                     | yes for release                |
| 10  | Post-deploy verification: surrender e2e, DNF ranks, all-DNF "No Winner", answer-vs-surrender race, `matchIndex` populated, `surrendered` standings/history | production              | ⏸ blocked on 7–9                                                           | yes — prod gate                |
| 11  | Survival D-S1–D-S10 decisions                                                                                                                              | product                 | ❌ UNRESOLVED — spec accepted as doc-only; implementation separately gated | no (out of scope)              |
| 12  | Disconnect/reconnect e2e                                                                                                                                   | test-env                | ⚠ contract-verified only (120s grace impractical to e2e)                   | risk-accepted?                 |

## 7. Go / No-Go

**NO-GO for production release at this time.** The change set is
locally green, the deployment plan is fully documented, and the
combined mp regression gate has now **passed cleanly (9/9)**. Two gate
categories remain open: mp-view responsive screenshot QA (needs live
backend) and the entire production verification chain (migration →
function → frontend → post-deploy tests), none of which is authorized
or executed.

**Conditional GO path:** mp screenshot QA against the stable backend →
authorize migration + rooms-api deploy → post-deploy verification
matrix → frontend deploy → production smoke. Each arrow is a separate
explicit authorization.

## 8. Items requiring your explicit authorization

1. ~~Retry combined 9/9 mp-spec run~~ — **DONE: 9/9 PASS**.
2. Apply migration `20261216130000_mp_surrender.sql` to production.
3. Deploy `rooms-api` Edge Function (working-tree version).
4. Deploy frontend to Vercel production.
5. Run post-deploy production verification (surrender/DNF/race/
   matchIndex/history).
6. Approve Survival D-S1–D-S10 (unblocks a future implementation phase —
   not part of this release).
7. _(Optional)_ commit/push the working tree — currently everything is
   uncommitted local changes.

## 8a. Untracked-file removal record (audit detail)

During Phase 07 cleanup, the following untracked root-level paths were
deleted: `.tmp-nav-debug.mjs`, `.tmp-visual-qa.mjs`,
`.tmp-visual-qa2.mjs`, `.tmp-visual-qa3.mjs`, `.tmp-visual-qa4.mjs`, and
`nul`. Provenance: all six were generated artifacts of this milestone's
own debugging — the `.tmp-*` files were ad-hoc Playwright/screenshot
scratch scripts created during responsive-QA investigation (dotfile
prefix, `tmp` naming, referenced nowhere in the repo), and `nul` is the
standard Windows artifact produced when a bash `> nul` redirect is
mis-parsed (a literal file named `nul`, not the NUL device). None were
user-owned source, docs, or configuration; none were referenced by any
tracked file. Contents are unrecoverable post-deletion, so this record
states provenance rather than claiming content-level proof. Process
correction adopted: no further untracked-file removal without reading
contents and confirming agent-generated provenance first.

## 9. Known limitations carried forward

- Countdown is a UI gate, not server-enforced (approved Phase 03).
- Provisional standings are score-order, not finish-order (labeled).
- Performance section minimal by design (approved Phase 04).
- Historical pre-v2 ranks immutable incl. legacy forfeits-as-finishers
  (approved Phase 04).
- `handleRematch` resets forfeited members to `joined` — verified
  unreachable in practice (room-level `forfeited` has no writer);
  documented, unchanged.
- Glued-class regression pattern recurred 3× — both mp instances now
  e2e-covered; 6 non-mp sites fixed; recommend lint/CI grep guard.
- Survival spec: see `phases/PHASE-06-SURVIVAL-CHALLENGE-SPECIFICATION.md`
  §9 — no implementation authorized.
