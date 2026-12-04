<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Project context

- Next.js 16 static export (`output: "export"` in `next.config.ts`) — no API routes, SSR, or middleware. Deploys to Vercel as a static site.
- Game logic lives in `src/game/`, types in `src/types.ts`, data in `src/data/`; UI in `app/` and `components/` + `src/components/`.
- Verify changes with `npm run lint`, `npm run build`, and `npx playwright test` (tests in `tests/`).

## Tooling guide — which tool to reach for

- **codegraph** (`.codegraph/` index exists): symbol definitions, call paths, "where is X used" questions. Use `codegraph explore` or the codegraph MCP tools first for code lookup.
- **graphify** (`graphify-out/` exists): architecture and cross-file relationship questions. Run `graphify query "<question>"` before grepping for broad "how does X work" questions.
- **Context7 MCP**: up-to-date library/framework docs (Next.js 16, React 19, Tailwind v4, shadcn). Prefer over memory for API details.
- **Playwright MCP**: browser automation for UI verification, screenshots, and QA of the running app (`npm run dev`).
- **Vercel MCP**: deployment status, build logs, env vars, and project inspection for the Vercel-hosted site.
