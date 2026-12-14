# PEAKOK Ecosystem Setup Report

Date: 2026-12-14 · Implemented on `main` (uncommitted working-tree changes)

## 1. Executive summary

PEAKOK now has a complete local verification loop (Vitest unit tests + Playwright E2E against the production static export), standardized npm scripts, Prettier with Tailwind class sorting, a GitHub Actions CI pipeline, Dependabot, six new MCP integrations configured for Devin, an updated `AGENTS.md`/`README.md`, and a project skill for game-logic conventions. All local verification passes: **117 unit tests, 105 E2E tests across 5 browser projects, lint, typecheck, and production build.**

Two items require manual action: Supabase project is paused and cannot be restored automatically (free-tier 2-project limit), and two MCP servers await credentials (21st API key, Google Search Console OAuth).

## 2. Initial state

- Next.js 16.4.6 static export, React 19.3, TS strict, Tailwind 4.3.5, Base UI, Supabase browser client, Playwright 1.65.2.
- `npm run lint` and `tsc --noEmit` passed at baseline.
- No unit test framework, no CI, no formatting config.
- Playwright ran `next dev` on port 3000 with desktop-only projects.
- Uncommitted user work present (Supabase demo, skills, AGENTS.md changes) — all preserved.

## 3. Implemented changes

### Testing infrastructure

- Vitest **5.1.2** installed (v3 was tried first; upgraded `@types/node` to ^24 to satisfy v5 peers and clear audit findings). `vitest.config.ts` with `@/*` alias, node environment.
- **117 unit tests** across 7 files covering `scoring`, `mastery`, `learnQueue`, `logic`, `save` (localStorage mocked), `flashcards` (pool resolution, accepted-answer sets, card building, recall checking), and `reducer` (navigation guards, quiz/survival/flashcard flows, commit/advance/timeout semantics).

### npm scripts

`test`, `test:watch`, `typecheck`, `verify` (lint+typecheck+test), `format`, `format:check`, `test:e2e`, `test:e2e:build`. All cross-platform (no shell-specific syntax).

### Formatting

- `.prettierrc` (semi, double quotes, trailing commas, printWidth 100) + `prettier-plugin-tailwindcss` + `.prettierignore`.
- **Deliberately not bulk-applied**: `prettier --check .` flags ~270 legacy files. Only newly created/modified files were formatted. `format:check` is informational — no CI gate. Full migration is a separate decision.

### Package hygiene

- `shadcn` moved dependencies → devDependencies (CLI tool, never imported).
- `@types/node` ^20 → ^24 (matches Node 24 runtime; required by Vitest 5).
- `nodemailer` present in dependencies (pre-existing user change — left untouched).
- `"type": "module"` added (project is ESM; silences Vite config warning).
- `npm audit`: **0 vulnerabilities** (was 3 incl. 2 critical via Vitest 3's tinypool/@vitest/mocker — resolved by Vitest 5).

### Playwright

- Now serves `out/` via `serve` (new devDep) instead of `next dev`.
- Projects: Desktop Chrome, Desktop Firefox, Desktop Safari, **Pixel 5**, **iPhone 12**.
- `globalTimeout` 15 min; CI retries/workers preserved; GitHub + HTML reporters.
- Fixed a stale test: `.flashcard-edge-label-*` selectors were removed in commit `32a8b6d` but the spec wasn't updated — now asserts the real gradeable UI (enabled grade buttons).
- Installed missing Firefox/WebKit browser binaries locally.

### CI/CD

- `.github/workflows/ci.yml`: checkout → Node 24 + npm cache → `npm ci` → `npm audit --audit-level=high` (report-only, `|| true`) → lint → typecheck → vitest → `next build` → `playwright install --with-deps` → `playwright test` → upload `playwright-report/` on failure. Least-privilege `contents: read`, concurrency cancel-in-progress, single build (no double-build).
- `.github/dependabot.yml`: weekly npm (dev vs prod minor/patch groups, PR limit 5) + github-actions (limit 3).
- **Manual step required:** add repository _variables_ `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (public browser keys — variables, not secrets). Build succeeds without them; only `/supabase-demo` is affected.

### MCP configuration (Devin)

Project config `.devin/mcp_config.json` (committed, secret-free); personal `.devin/mcp_config.local.json` (gitignored).

| Server          | Scope   | Transport                                                  | Status                                                                                                                                                                                                                                                                                                                           |
| --------------- | ------- | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| github          | project | HTTP `api.githubcopilot.com/mcp/`                          | Configured; endpoint returns 401 → run `devin mcp login github` (OAuth)                                                                                                                                                                                                                                                          |
| inspo           | project | HTTP `inspomcp.dev/api/mcp`                                | Configured; endpoint verified live (initialize → 200)                                                                                                                                                                                                                                                                            |
| chrome-devtools | project | stdio `npx chrome-devtools-mcp@latest`                     | Configured; `--help` verified; uses isolated Chrome profile by default                                                                                                                                                                                                                                                           |
| shadcn          | project | stdio `npx shadcn@latest mcp`                              | Configured                                                                                                                                                                                                                                                                                                                       |
| 21st            | local   | HTTP `21st.dev/api/mcp` + `x-api-key: ${env:API_KEY_21ST}` | Pending: set `API_KEY_21ST` env var (endpoint verified 401 without key). Fallback: paste literal key into gitignored local config                                                                                                                                                                                                |
| gsc             | local   | stdio `uvx mcp-search-console`                             | **Disabled** pending OAuth: place Google `client_secrets.json` at `C:\Users\Joseph Louise\.config\gsc\client_secrets.json`, then remove `"disabled": true`. Read-only mode; `GSC_ALLOW_WRITE`/`GSC_ALLOW_DESTRUCTIVE` NOT set. Package verified: `mcp-search-console` 0.6.0 on PyPI → github.com/AminForou/mcp-gsc, Python ≥3.11 |
| Roblox_Studio   | project | —                                                          | Disabled for this workspace only (user-level config untouched)                                                                                                                                                                                                                                                                   |

Existing servers preserved: Context7, Supabase, Vercel, Playwright, Codegraph, Browse, Figma, Postman (user-level `%APPDATA%\devin\mcp_config.json`).

Note: a pre-existing **disabled** user-level `github-mcp-server` entry remains; the new project `github` entry is the active one.

### Skills & agent instructions

- Preserved all 7 project skills in `.agents/skills/`; no duplicates installed.
- `npx @21st-dev/cli install-skill` installed the official `21st` skill (user level, `~/.claude/skills/21st`).
- New project skill `.agents/skills/peakok-game-logic/SKILL.md` — reducer/mastery/scoring/flashcards/save conventions + testing rules.
- `AGENTS.md` updated (Next.js rules block preserved verbatim): commands table, testing conventions, MCP responsibility map, Supabase safety, formatting policy, completion rule (`npm run verify`, plus `test:e2e:build` for UI/gameplay).
- `README.md` rewritten: correct PEAKOK description, real commands, env-var docs, `.env.example` added (with `.gitignore` exception).
- `docs/DEVELOPMENT_WORKFLOW.md` created.
- `eslint.config.mjs` now ignores test/build artifact dirs (was crashing on `test-results/` mid-run).

## 4. Verification results

| Check                                | Result                                      |
| ------------------------------------ | ------------------------------------------- |
| `npm run lint`                       | PASS (0 errors, 0 warnings)                 |
| `npm run typecheck` (`tsc --noEmit`) | PASS                                        |
| `npm run test` (Vitest)              | PASS — 117/117 tests, 7 files               |
| `npm run verify`                     | PASS                                        |
| `npm run build`                      | PASS — static export, 12 routes             |
| `npx playwright test` (vs `out/`)    | PASS — 105/105 tests, 5 projects (~1.7 min) |
| `npm audit --audit-level=high`       | 0 vulnerabilities                           |
| MCP JSON syntax                      | Valid                                       |
| Inspo MCP endpoint                   | HTTP 200 on initialize                      |
| GitHub / 21st MCP endpoints          | HTTP 401 (auth required — expected)         |

E2E was executed twice during bring-up: first run exposed missing Firefox/WebKit binaries (installed) and the stale edge-label selector (fixed); final run fully green. One Firefox test (`old saves…`) flaked once under 6-worker parallelism and passed in isolation — CI uses `workers: 1` + `retries: 2`, which absorbs this.

## 5. Supabase audit — BLOCKED

- Project `wreywwcwmdqnyisnqnos` status: **INACTIVE** (free-tier auto-pause).
- `restore_project` failed: account already has 2 active free projects (plan limit).
- Live RLS/policy/advisor inspection could not run. Local evidence (`SUPABASE_SETUP.md`): single `todos` table, RLS enabled, one policy `public can read todos` for `anon` SELECT — appears intentional for `/supabase-demo`.
- **Manual action:** pause/delete/upgrade another project, restore this one in the Supabase dashboard, then re-run the read-only audit (RLS policies, grants, `get_advisors security`).

## 6. Security findings

- No secrets committed: `.devin/mcp_config.local.json` is git-excluded; `.env*` ignored except `.env.example` (placeholders only). The publishable Supabase key in `.env.local` is a public browser key by design.
- `npm audit`: clean after Vitest 5 upgrade.
- GSC MCP configured read-only; write/destructive env flags explicitly not set.
- CI uses `contents: read`, no secrets required (Supabase vars are public).
- chrome-devtools-mcp launches with an isolated browser profile (no personal session exposure).

## 7. Remaining manual actions

1. **Supabase:** free an active-project slot → restore `wreywwcwmdqnyisnqnos` → optionally re-run security audit.
2. **GitHub MCP:** run `devin mcp login github` (OAuth in browser) on first use.
3. **21st MCP:** set env var `API_KEY_21ST` (or paste key into `.devin/mcp_config.local.json`, gitignored).
4. **GSC MCP:** create Google OAuth client, download `client_secrets.json` to `C:\Users\Joseph Louise\.config\gsc\`, verify the Search Console property, then remove `"disabled": true` from the `gsc` entry.
5. **CI variables:** add `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` as repo Variables for full-fidelity builds.
6. **Formatting migration (optional):** run `npm run format` repo-wide in a dedicated commit when convenient.
7. Commit/push when ready — nothing was committed or pushed by this work.

## 8. Known limitations

- MCP "configured" ≠ "connected": OAuth-gated servers (github, 21st, gsc) will show auth-required until the user completes login. Inspo endpoint verified; stdio servers verified to launch (`--help`), full MCP handshake happens when Devin loads them.
- `format:check` fails repo-wide by design until the deferred migration.
- Playwright E2E requires `out/` to exist (`npm run build` or `test:e2e:build`).
- `orderRecallPool` reshuffles after sorting — weakest-first ordering is effectively randomized in current implementation (pre-existing behavior, now covered by tests asserting permutation/size semantics rather than order).

## 9. Rollback

All changes are local and reversible:

```bash
git diff            # modified tracked files
git status          # untracked additions listed above
```

- Remove `.github/`, `.devin/mcp_config.json`, `.prettierrc`, `.prettierignore`, `vitest.config.ts`, `src/game/*.test.ts`, `docs/DEVELOPMENT_WORKFLOW.md`, `.agents/skills/peakok-game-logic/`, `.env.example` to revert tooling.
- `git checkout -- AGENTS.md README.md eslint.config.mjs package.json package-lock.json playwright.config.ts tests/vocab-opposites.spec.ts skills-lock.json .gitignore` restores modified files.
- `npm uninstall vitest prettier prettier-plugin-tailwindcss serve @types/node-change` — or simply `git checkout package.json package-lock.json && npm ci`.
- MCP: delete `.devin/mcp_config*.json`; user-level `%APPDATA%\devin\mcp_config.json` was not modified by this work.
