# TESTING_AND_RELEASE — Multiplayer v2

## Commands (from AGENTS.md — verified)

| Command                  | Purpose                                            |
| ------------------------ | -------------------------------------------------- |
| `npm run verify`         | ESLint + `tsc --noEmit` + Vitest — run before done |
| `npm run test`           | Vitest unit tests (`src/**/*.test.ts`, node env)   |
| `npm run build`          | static export to `out/`                            |
| `npm run test:e2e`       | Playwright vs built `out/` on :3000 (build first)  |
| `npm run test:e2e:build` | build + e2e (preferred for UI/gameplay)            |

E2E conventions: projects Desktop Chrome/Firefox/Safari + Pixel 5 + iPhone 12;
for v2 release QA use **Chromium only, `--workers=2`**, never concurrent
Playwright runs; anonymous-auth rate limits apply — use existing fixtures in
`tests/helpers.ts`/`storage-state.ts`; no destructive tests on real data.

**Stale-server check (learned Phase 08):** a wedged `serve out -l 3000` left
running overnight caused `page.goto` timeouts that mimicked backend
throttling. Before e2e runs, verify :3000 is owned by the current run
(`netstat -ano | grep :3000`); `serve` silently binds the next free port
(e.g. 52788) when 3000 is taken, and Playwright's `reuseExistingServer`
will happily reuse the zombie.

## Test layers for v2

- **Unit (Vitest):** any new pure logic (status label maps, DNF sorting,
  surrender eligibility helpers if extracted to `src/game/`).
- **RPC/SQL:** surrender idempotency, race vs answer submission, finalize-once.
  If no local Supabase stack exists, document SQL evidence + rely on e2e
  against staging/prod read paths carefully — see Phase 07 doc.
- **E2E (Playwright):** `tests/multiplayer.spec.ts`, `mp-history.spec.ts`,
  `lobby-layout.spec.ts` must stay green; add surrender/finished/results
  coverage per Phase 07 matrix.

## Release rules (Phase 08)

- Sequential: `npm run verify` → `npm run build` → relevant unit tests →
  Chromium e2e `--workers=2` → responsive screenshot QA at 320/360/375/390/
  412/430/768/1024/1280/1440 px, light+dark, reduced-motion.
- **No production migrations, no Edge Function deploys, no frontend deploy,
  no commit/push** without separate explicit authorization.
- Deployment documentation (migration order, function redeploy, rollback) is a
  Phase 08 deliverable only.
