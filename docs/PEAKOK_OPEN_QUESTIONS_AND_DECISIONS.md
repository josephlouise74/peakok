# PEAKOK Open Questions & Decisions Needed

- **Purpose:** Only items that CANNOT be resolved by repository inspection or official docs. Everything answerable from code is already answered in the other docs.
- **Status:** §A product decisions RESOLVED 2026-12-14 (master-prompt Decisions A–J — see `IMPLEMENTATION_READINESS_REVIEW.md`). §B external items still BLOCKED on user input.
- **Last reviewed:** 2026-12-14

---

## A. Product decisions — RESOLVED 2026-12-14

1. **Flashcard scoring semantics.** RESOLVED: keep existing engine scoring unchanged (history records it; UI labels flip-mode recall ratio as self-assessment, not objective accuracy — Decision J). Revisit only if QA shows confusion.
2. **Abandoned sessions.** RESOLVED: record `status:"abandoned"` via dispatch interception before `clearRoundFields` (Decision D).
3. **Learn sessions.** RESOLVED: deferred to v1.1 (Decision I).
4. **Typer wrong-attempt telemetry.** RESOLVED: not in v1 — unanswered entries recorded, wrong keystrokes stay untracked (Decision B).
5. **Save-blob merge.** RESOLVED: server `revision` + deterministic merge + retry; `client_updated_at` diagnostic only (Decision F).
6. **History retention.** RESOLVED: guest ~200 sessions; cloud unbounded for v1 (Decision — revisit if size becomes an issue).
7. **Account deletion.** RESOLVED: v1.1; cascade already handles data.
8. **Dashboard entry points.** RESOLVED: TopBar ⋯ "Progress" + lobby text link (UX spec §2).
9. **`/supabase-demo` fate.** RESOLVED: keep unchanged (untouched by this feature).
10. **`nodemailer` dependency** — still unused as far as inspection shows; leave alone, do not remove without asking.

## B. External/manual dependencies 🔒

11. **Google Cloud OAuth setup** — user must create OAuth consent screen + Web client, provide redirect URIs, and enter Client ID/Secret into Supabase Dashboard → Auth → Providers → Google. Agent cannot do this. Needed before Phase 5 acceptance.

12. **Supabase redirect URL allowlist** — user adds `https://pekok-nihongo.vercel.app/auth/callback` + localhost variant in Dashboard → Authentication → URL Configuration.

13. **Database password for `.env`** — user supplies; never committed. Needed for Phase 2/3 (`MIGRATION_DATABASE_URL` session pooler :5432).

14. **Free-tier project limits** — project is ACTIVE now but auto-pauses on inactivity; may pause again during long implementation gaps. Restore = dashboard action (2-active-project limit previously blocked restore — verify a slot is free if it pauses).

15. **CI env vars** — `NEXT_PUBLIC_SUPABASE_URL`/`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` as repo Variables (per ECOSYSTEM_SETUP_REPORT) — needed for CI builds that exercise auth code.

16. **drizzle-kit/drizzle-orm version pin** — stable 0.45.x/0.31.x recommended over v1.0 RC. Confirm acceptable, or prefer RC.

## C. Verification items for implementation phase (not blockers)

17. **`createBrowserClient` PKCE code exchange on `?code=`** — confirm exact behavior in installed `@supabase/ssr@0.12.7` during Phase 5; fallback = manual `exchangeCodeForSession` in `/auth/callback`.

18. **Cookie vs localStorage session storage** for supabase-js on static export — decide at Phase 5 (recommend cookies, verify mobile Safari).

19. **drizzle-kit `entities.roles.provider:"supabase"`** — evaluate for RLS-aware diffs; not required v1.

20. **Playwright E2E count discrepancy** — report claims 105 tests; current tree has 2 spec files (~459 lines). Re-run `npm run test:e2e` to get the real baseline before writing new specs.

21. ~~FK to `auth.users`~~ — RESOLVED: raw-SQL custom migration; Drizzle columns unreferenced (Decision E).

22. ~~Custom-set identity across devices~~ — RESOLVED: see §D.

23. **NEW — `orderRecallPool` bug** — CONFIRMED 2026-12-14: weakest-first sort is undone by reshuffling in the selection loop (`flashcards.ts:314-330`). Separate gameplay bug; fix + regression test outside this feature.

24. **NEW — composite FK requires `UNIQUE(id, user_id)` on `game_sessions`** — added to schema (Decision E).

## D. Already resolved (do not re-ask)

- Game inventory → VERIFIED in `PEAKOK_GAME_MODE_INVENTORY.md`.
- Supabase project status → ACTIVE_HEALTHY (MCP, 2026-12-14).
- Migration authority → Drizzle canonical (no existing migration history).
- Drizzle in browser → forbidden by static export (documented boundary).
- `todos` table → untouched, unmanaged by Drizzle.
- Custom-set IDs → RESOLVED 2026-12-14: `newCustomSetId()` in `src/data/customSets.ts` uses `crypto.randomUUID()` (fallback timestamp+random) — stable and unique across devices, safe to use as `customSetId` in cloud `config`.
- Typer engine → VERIFIED: `TypeRomajiScreen` owns a local `typerReducer`; no AppState answers — instrumentation must emit from that component.
- `Screen` union → VERIFIED: 13 values in `src/types.ts`; dashboard screens are additive union members.
