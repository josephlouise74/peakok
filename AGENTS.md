<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Project context

- Next.js 16 static export (`output: "export"` in `next.config.ts`) — no API routes, SSR, or middleware. Deploys to Vercel as a static site.
- Game logic lives in `src/game/`, types in `src/types.ts`, data in `src/data/`; UI in `app/` and `components/` + `src/components/`.
- Supabase integration for database operations. Uses browser client only (`utils/supabase/client.ts`) due to static export limitation. Server-side helpers are not used. Demo at `/supabase-demo`.
- Database: Supabase project `wreywwcwmdqnyisnqnos`. Tables: `todos` (public read for `/supabase-demo`), `game_sessions`, `session_item_feedback`, `user_progress` (user-owned via RLS), `admin_users`, `admin_audit_logs` (admin-only via RLS + `public.is_admin()`), plus `admin_*` aggregate SQL functions. Admin reads go through the `admin-api` Edge Function (`supabase/functions/admin-api/`, service role, per-request admin check). The project is on the free tier and auto-pauses when inactive — restore it in the Supabase dashboard before DB work.
- Verify changes with `npm run lint`, `npm run typecheck`, `npm run test`, and `npm run test:e2e` (see Commands below).

## Commands

| Command                           | Purpose                                                                         |
| --------------------------------- | ------------------------------------------------------------------------------- |
| `npm run dev`                     | Next.js dev server (Turbopack)                                                  |
| `npm run verify`                  | ESLint + `tsc --noEmit` + Vitest — run before considering work done             |
| `npm run test` / `test:watch`     | Vitest unit tests (once / watch)                                                |
| `npm run typecheck`               | TypeScript validation                                                           |
| `npm run format` / `format:check` | Prettier write / check (Tailwind class sorting enabled)                         |
| `npm run build`                   | Static export to `out/`                                                         |
| `npm run test:e2e`                | Playwright against the **built** `out/` via `serve` — run `npm run build` first |
| `npm run test:e2e:build`          | Build + E2E in one step (preferred for UI/gameplay changes)                     |

**Completion rule:** before completing a meaningful code change run `npm run verify`. For UI and gameplay changes also run `npm run test:e2e:build`. Do not claim work is finished without the appropriate verification.

## Testing conventions

- **Unit tests (Vitest):** `src/**/*.test.ts`, node environment, no DOM. Game logic in `src/game/` is pure and framework-free — test it directly. Mock `window.localStorage` only in `save.test.ts`-style tests.
- **E2E tests (Playwright):** `tests/*.spec.ts`. They run against the production static export (`out/`) served on port 3000 — never `next dev`. Projects: Desktop Chrome/Firefox/Safari + Pixel 5 + iPhone 12.
- Keep game logic independent of React. Do not refactor production code just to make testing easier.

## Static export restrictions (mandatory)

- `output: "export"` — no API routes, no SSR, no middleware, no server-side Supabase. Browser client only (`utils/supabase/client.ts`).
- Supabase env vars are `NEXT_PUBLIC_*` and baked in at build time; CI reads them from repository variables.

## MCP servers (see `.devin/mcp_config.json` / `.devin/mcp_config.local.json`)

| Server                    | Use for                                                                                                           |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Context7                  | Current library/framework docs                                                                                    |
| Codegraph / graphify      | Symbol lookup, call paths, architecture questions                                                                 |
| Supabase                  | DB inspection, migrations, advisors (project may be paused — restore first)                                       |
| Vercel                    | Deployment status, build logs, env vars                                                                           |
| Playwright MCP / `browse` | Live UI verification and QA                                                                                       |
| Chrome DevTools           | Console, network, performance debugging of the running app                                                        |
| GitHub                    | Repo, issues, PRs, Actions (OAuth via `devin mcp login github`)                                                   |
| Inspo                     | Real-world design references (visual research only — adapt, don't copy)                                           |
| shadcn / 21st             | Registry component discovery — inspect source/deps before adding; project uses Base UI + Tailwind v4, avoid Radix |
| Google Search Console     | Read-only SEO data — configured but disabled until OAuth credentials exist                                        |

Project skills live in `.agents/skills/` (supabase, shadcn, tailwind-design-system, vercel-react-best-practices, frontend-design, web-design-engineer, supabase-postgres-best-practices). User-level skills in `~/.config/devin/skills/` and `~/.claude/skills/` (incl. `21st`, `graphify`).

## Supabase safety

- Read-only inspection by default. Never run migrations, change RLS policies, or modify production data without explicit user authorization.
- The `todos` table has intentional public read access for the `/supabase-demo` page — do not tighten policies without confirming the demo still works.

## Formatting

Prettier + `prettier-plugin-tailwindcss` are configured (`.prettierrc`). A full-repo format migration has NOT been applied — `npm run format:check` currently reports many legacy files. Format files you touch; do not bulk-format unrelated code in feature PRs.

## Tooling guide — which tool to reach for

- **codegraph** (`.codegraph/` index exists): symbol definitions, call paths, "where is X used" questions. Use `codegraph explore` or the codegraph MCP tools first for code lookup.
- **graphify** (`graphify-out/` exists): architecture and cross-file relationship questions. Run `graphify query "<question>"` before grepping for broad "how does X work" questions.
- **Context7 MCP**: up-to-date library/framework docs (Next.js 16, React 19, Tailwind v4, shadcn). Prefer over memory for API details.
- **Supabase MCP**: database operations, migrations, table management, and project inspection. Project ID: `wreywwcwmdqnyisnqnos`.
- **Playwright MCP**: browser automation for UI verification, screenshots, and QA of the running app (`npm run dev`).
- **Vercel MCP**: deployment status, build logs, env vars, and project inspection for the Vercel-hosted site.
