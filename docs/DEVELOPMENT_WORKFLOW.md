# Development Workflow

How PEAKOK's toolchain fits together for day-to-day and AI-assisted development.

## Everyday commands

```bash
npm run dev              # local dev server (Turbopack)
npm run verify           # lint + typecheck + unit tests — the pre-finish gate
npm run test:e2e:build   # production build + full Playwright suite
npm run format           # Prettier write (run on files you touch)
```

`npm run test:e2e` assumes `out/` already exists — it serves the static export, it does not build. Use `test:e2e:build` unless you just built.

## Testing layers

| Layer | Tool                | Location           | Scope                                                                                         |
| ----- | ------------------- | ------------------ | --------------------------------------------------------------------------------------------- |
| Unit  | Vitest 5 (node env) | `src/**/*.test.ts` | `src/game/` logic — reducer, mastery, scoring, flashcards, learn queue, save, logic helpers   |
| E2E   | Playwright          | `tests/*.spec.ts`  | Real browser against `out/` on port 3000; Desktop Chrome/Firefox/Safari + Pixel 5 + iPhone 12 |

Rules of thumb:

- Game logic stays framework-free in `src/game/` — that's what makes it unit-testable.
- E2E specs may import datasets from `src/data/` for assertions.
- Don't add DOM testing libraries; Vitest runs in `node` environment.

## Formatting

Prettier with `prettier-plugin-tailwindcss` (class sorting). `.prettierrc` / `.prettierignore` at repo root.

**Migration status:** a full-repo format pass has deliberately NOT been run (~270 legacy files). Format only files you create or modify, and don't mix bulk-format churn into feature changes. `npm run format:check` is informational, not a CI gate.

## CI

`.github/workflows/ci.yml` runs on pushes/PRs to `main`:

`checkout → setup-node (24, npm cache) → npm ci → npm audit (report-only) → lint → typecheck → vitest → next build → playwright install → playwright test → upload report on failure`

The build step needs two **repository variables** (Settings → Secrets and variables → Actions → Variables):

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

They are public browser keys, so variables (not secrets) are appropriate. Without them the build still succeeds; only `/supabase-demo` is affected.

`.github/dependabot.yml` opens grouped weekly PRs for npm (dev vs prod minor/patch) and GitHub Actions.

## AI tooling map

### Skills (`.agents/skills/`, project)

Installed via `skills-lock.json`: `supabase`, `supabase-postgres-best-practices`, `shadcn`, `tailwind-design-system`, `vercel-react-best-practices`, `frontend-design`, `web-design-engineer`.

User-level skills also active: `21st`, `graphify`, `context7-mcp`, Cloudflare suite, GSD suite — see `AGENTS.md` for when each applies.

### MCP servers

Project config: `.devin/mcp_config.json` (committed, no secrets).
Personal overrides: `.devin/mcp_config.local.json` (gitignored — API keys, machine paths).
User-level: `%APPDATA%\devin\mcp_config.json` (Context7, Vercel, Supabase, Playwright, Figma, Postman, browse, etc.).

| Server          | Config scope | Auth                                          | Status                       |
| --------------- | ------------ | --------------------------------------------- | ---------------------------- |
| github          | project      | OAuth — `devin mcp login github` on first use | configured                   |
| inspo           | project      | none (public endpoint, verified HTTP 200)     | configured                   |
| chrome-devtools | project      | none — launches isolated Chrome profile       | configured                   |
| shadcn          | project      | none                                          | configured                   |
| 21st            | local        | `x-api-key` from `API_KEY_21ST` env var       | pending key                  |
| gsc             | local        | OAuth client secrets file                     | disabled pending credentials |
| Roblox_Studio   | project      | —                                             | disabled for this workspace  |

### Responsibility guide

- **Context7** → library/framework API facts. **Codegraph/graphify** → "where is X / how does Y work". **Supabase/Vercel/GitHub MCP** → live service state. **Playwright MCP / browse** → verify UI in a real browser. **Chrome DevTools MCP** → console/network/perf debugging. **Inspo** → visual design references. **shadcn/21st** → component discovery (inspect before adopting — Base UI + Tailwind v4, no Radix).

Don't invoke every integration per task — pick the one whose capability the task needs.

## Supabase notes

- Browser client only: `utils/supabase/client.ts`. Static export forbids server code.
- Project `wreywwcwmdqnyisnqnos` free tier auto-pauses; restore via dashboard/MCP before DB work. Restore may be blocked by the 2-active-free-project limit.
- `todos` table: public SELECT via RLS for the demo. Any policy change needs explicit approval.
