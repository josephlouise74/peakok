# PEAKOK

A Japanese-learning game covering hiragana, katakana, kanji (N5), and vocabulary — with quiz, survival, speedrun, flashcard, learn-session, and typing modes. Progress and mastery are tracked locally and optionally synced through a Supabase-backed demo.

## Tech stack

- **Next.js 16** (static export, `output: "export"`) · **React 19** · **TypeScript** (strict)
- **Tailwind CSS 4** + shadcn-style components on **Base UI**
- **Supabase** browser client (public read demo at `/supabase-demo`)
- **Vitest** unit tests · **Playwright** E2E tests · **Prettier** formatting
- Deploys to **Vercel** as a static site

## Setup

```bash
npm install
cp .env.example .env.local   # or create .env.local manually — see below
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Environment variables

| Variable                               | Required             | Purpose                |
| -------------------------------------- | -------------------- | ---------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`             | for `/supabase-demo` | Supabase project URL   |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | for `/supabase-demo` | Public publishable key |

Both are `NEXT_PUBLIC_*` values shipped to the browser — never put secrets here. The core game works without them.

## Commands

| Command                           | Purpose                                                   |
| --------------------------------- | --------------------------------------------------------- |
| `npm run dev`                     | Dev server                                                |
| `npm run verify`                  | Lint + typecheck + unit tests — run before finishing work |
| `npm run test` / `test:watch`     | Vitest unit tests (`src/**/*.test.ts`)                    |
| `npm run typecheck`               | TypeScript check                                          |
| `npm run format` / `format:check` | Prettier (Tailwind class sorting)                         |
| `npm run build`                   | Production static export → `out/`                         |
| `npm run test:e2e`                | Playwright E2E against `out/` (build first!)              |
| `npm run test:e2e:build`          | Build + E2E in one step                                   |

E2E tests serve the static `out/` directory — they intentionally do **not** use `next dev`, so they verify the real production artifact.

## Project layout

- `src/game/` — framework-free game logic (reducer, mastery, scoring, flashcards, learn queue, save)
- `src/data/` — static datasets (kana, kanji N5, vocab, packs, custom sets)
- `src/components/`, `components/` — UI
- `app/` — routes (static export)
- `tests/` — Playwright specs
- `utils/supabase/` — browser Supabase client
- `supabase/` — Supabase CLI config
- `docs/` — workflow and ecosystem documentation

## Deployment

### Vercel

Import the repository into Vercel — it detects Next.js automatically and serves the static export. Set the two `NEXT_PUBLIC_*` variables above in the Vercel project settings if you use `/supabase-demo`.

Any static host that can serve the `out/` directory works (the site has no server-side code).

## Notes

- All progress, bests, and mastery live in `localStorage` (`pekok-save-v1`); corrupted saves fall back to defaults.
- Unit tests cover `src/game/` logic; E2E covers flashcards and vocab-opposites flows across desktop and mobile viewports.
- See `docs/DEVELOPMENT_WORKFLOW.md` for the AI-assisted development toolchain and `docs/ECOSYSTEM_SETUP_REPORT.md` for the tooling implementation report.
