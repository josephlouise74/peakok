# PEAKOK Learning Dashboard — UX Specification

- **Purpose:** Dashboard information architecture, navigation decision, screen specifications, and mobile-first design direction. Design only — no UI implemented.
- **Status:** APPROVED — adopted as the UX baseline 2026-12-14 (see `IMPLEMENTATION_READINESS_REVIEW.md`)
- **Depends on:** `PEAKOK_GAME_MODE_INVENTORY.md`, `PEAKOK_GAME_HISTORY_SPECIFICATION.md`
- **Related:** `PEAKOK_IMPLEMENTATION_ROADMAP.md`, `PEAKOK_QA_AND_ACCEPTANCE_PLAN.md`

---

## 1. Constraints inherited from the real app

- **Single-route SPA.** All "screens" are `AppState.screen` values inside `GameApp` (`app/components/GameApp.tsx`). There is no router; `TopBar` provides back-navigation per screen (`backAction`, `TopBar.tsx:15`).
- **Play-first product rule.** Dashboard must never gate gameplay. Guests get the full experience locally.
- **Existing chrome:** `TopBar` (back button, deck badge, round HUD, `⋯` menu with sound/theme/learn-links) + `.app-main` content column. Design language: warm paper background (`#f7f6f2` light / `#171717` dark), deck accent tokens (`--deck-hiragana` etc.), `font-kana` (Noto Sans JP) for glyphs, `tactile` buttons, `segmented` controls, `mode-card`/`deck-card` grids, `mastery__bar` progress bars, `chip` filters, `missed__list` styling.
- **Mobile-first**, `viewportFit: cover`, `interactiveWidget: resizes-content`, 44px+ touch targets already the norm (`typer-nav-btn`, `icon-button`).
- **Breakpoints in use:** compact <640px (`COMPACT_QUERY` in TypeRomajiScreen/FlashcardScreen), wide `.app-main--wide` for typer.

## 2. Navigation placement — options evaluated

| Option | Description | Taps to dashboard | Interruption | Scalability | Verdict |
|---|---|---|---|---|---|
| **A. TopBar `⋯` menu item "Progress"** | Add menu item alongside Sound/References/Theme | 2 (menu → item) | None — menu already exists on every screen | Menu grows; fine for ≤6 items | **RECOMMENDED** |
| B. Lobby card | New card in `LobbyScreen` deck grid area (like the Flashcards card) | 1 | Adds a card above/below decks; lobby is the "play" surface — a progress card competes with play entries | Poor — lobby should stay play-focused | Rejected for primary entry; acceptable as secondary |
| C. Dedicated bottom tab bar | Persistent nav (Play / Progress / Account) | 1 | Adds permanent chrome to every gameplay screen; conflicts with round HUD TopBar | Good long-term, wrong for this app's aesthetic | Rejected |
| D. Separate Next.js routes (`/progress`, `/history`) | Real URLs, deep-linkable | 1 | Full page reload unmounts `GameApp` → in-memory round state lost if mid-game; also splits the design system across two shells | Good for auth callback only | Rejected for dashboard; **kept for `/auth/callback`** |

**Decision: Option A** — a "Progress" item in the existing `TopBarMenu`, plus a subtle entry point on the lobby (text link under the deck grid, not a competing card). Dashboard screens are new `Screen` values so they inherit TopBar, theme, sound, and save-sync plumbing for free. Deep-linking is sacrificed — acceptable because the app has no URLs for games either (consistent mental model).

Auth callback is the one exception: OAuth redirect needs a real route → `/auth/callback` static page that exchanges the code and routes back to `/` (see AUTH doc).

## 3. Information architecture

```
TopBar ⋯ menu ──► "Progress" ──► screen: "progress" (hub)
                                    │
                    ┌───────────────┼────────────────┐
                    ▼               ▼                ▼
              screen:"history"  screen:"mistakes"  screen:"account"
                    │               │                │
                    ▼               ▼                ▼
              screen:"session"   (aggregated       sign-in/out,
              (per-session         item review)      guest↔account,
               detail)                              data status
```

New `Screen` values (proposed): `"progress" | "history" | "session" | "mistakes" | "account"`. All read from the history store + `SaveData`; none mutate game state. `backAction` gains cases: session/mistakes/history → progress → lobby.

### 3.1 Progress hub (`screen: "progress"`)

Purpose: answer "how am I doing?" at a glance; route to detail.

Sections (top→bottom, mobile single column):

1. **Header** — "Your progress" + account chip (Guest / email avatar).
2. **Stat strip** — 3–4 key numbers as large-type stats, not cards-in-cards:
   - Study time this week (Σ durationMs, last 7d)
   - Sessions this week
   - Overall accuracy (correct/answered across sessions)
   - Day streak (consecutive days with ≥1 completed session)
   Each stat is a `summary__stat`-style block; tapping could filter history (v1.1).
3. **Needs review** — horizontally scrollable row of missed-item chips (itemLabel + deck color dot), sourced from mistake aggregation; tap → `mistakes` screen filtered, or directly launches review mode where supported.
4. **Recent sessions** — last 5 session cards (see §4.1); "See all" → `history`.
5. **Per-deck mastery** — reuse existing mastery % per deck (already computed for lobby cards) as compact rows with `mastery__bar`.
6. **Account card** — guest: "Sign in to sync across devices" CTA; authed: email + "Synced" state + manage.

Empty state (no sessions): friendly illustration-free empty state — "Play a round to start your history" + Play button → lobby. This is the *most common* state for new users; it must feel inviting, not broken.

### 3.2 History (`screen: "history"`)

Purpose: every session, filterable.

- Filter chips row (existing `.chip` pattern): `All` · per game mode (Speedrun, Survival, Flashcards, Type Romaji) · per deck (Hiragana, Katakana, Kanji, Opposites, Mixed) · "With mistakes" toggle.
- Session list: cards sorted `startedAt` desc, grouped by day ("Today", "Yesterday", date). Each card shows: mode icon + name, deck badge, relative time, headline metric (score / survived-lives / cards graded / answered count), accuracy, duration. Mistake count badge when >0.
- Pagination: simple "Load more" (local arrays are small; cloud uses `range()` pages of 20).
- Empty filtered state: "No survival sessions yet" + CTA to play.

### 3.3 Session detail (`screen: "session"`)

Purpose: reconstruct one session. Layout varies by `result.kind` (see §5) but shares:

- Header: back to history, mode+deck title, date/time, duration.
- Stat grid (reuse `summary__stats`): the mode's real metrics.
- Config recap line: e.g. "Kanji N5 · Pack 3 · Mixed · 6 choices · 10s timer" — human-readable, built from stored `config`.
- **Mistakes section** (the centerpiece): list of mistake records — glyph/word, "you answered X", "correct: Y", kind badge (meaning/reading), response time, timeout/self-grade flags. Each row has a speak button (existing `speakFor` pattern) and "Practice this" where a real path exists.
- For survival: end reason banner ("Survived!" / "Out of hearts at 11 correct" / "Pool exhausted").
- For typer: answered/unanswered grid summary (counts per deck section), end reason.
- For flashcards: challenge mode + pool filter recap; type-mode shows typed vs accepted.

### 3.4 Mistakes review (`screen: "mistakes"`)

Purpose: aggregated weak-item view across sessions.

- Two segments (segmented control): **Recent** (last 30 days, by recency) / **Frequent** (all-time count, min 2 misses to list).
- Item rows: glyph + reading/meaning (resolved from dataset via `itemId`+`originDeckId`; fall back to stored snapshot when dataset lookup fails), miss count, last missed date, per-deck color accent.
- Top action: "Practice weak items" → dispatches the appropriate real review flow per dominant deck (weak round / custom learn / flashcard weak pool). If items span decks, show per-deck group headers each with its own practice button — never one fake button.
- Empty state: "No mistakes yet — nice work" (only shown when sessions exist but zero mistakes; distinct from no-history state).

### 3.5 Account (`screen: "account"`)

Purpose: auth + sync status.

- Guest state: explanation card ("Play freely — sign in to back up progress and sync devices"), Google sign-in button (official Supabase `signInWithOAuth` flow, styled consistent with `btn-primary`), privacy note ("We only store your learning data").
- Authed state: avatar + email (from `supabase.auth.getUser()`), last-synced timestamp, session/mistake counts in cloud, "Sign out" (with confirm), link to delete-data info (v1.1).
- Sync status line: "Synced · 142 sessions" / "Sync pending — will retry" / "Offline — changes saved locally".

## 4. Component reuse map

| Existing component/pattern | Reused for |
|---|---|
| `TopBar` + `TopBarMenu` | entry point; add "Progress" item + account chip |
| `summary__stats`, `summary__stat` | stat blocks everywhere |
| `mastery__bar`, deck `colorToken` | per-deck rows, session card accents |
| `missed__list` rows | mistake lists in session detail & review |
| `chip` filters | history filters, mistakes segments |
| `mode-card`/`deck-card` | not reused in dashboard (keep dashboard visually distinct from play surfaces) |
| `speakFor` logic (SummaryScreen) | audio on history/mistake rows — extract to shared helper |
| `segmented` controls | mode filters, account actions |
| `Confetti` | NOT used in dashboard |

New components needed (all in `src/components/`): `ProgressScreen`, `HistoryScreen`, `SessionDetailScreen`, `MistakesScreen`, `AccountScreen`, plus small `SessionCard`, `StatBlock`, `MistakeRow` — all presentational, fed by a `useLearningHistory()` hook.

## 5. Per-mode session detail layouts

| Mode | Headline metric | Stat row | Special sections |
|---|---|---|---|
| speedrun | Score | accuracy, best combo, time, questions | pool/config recap; mistakes |
| survival | End reason + correct count | score, accuracy, best combo, time, lives left | ramp/timer recap; mistakes with timeout flags |
| flashcards | Cards graded (Got-it %) | score*, accuracy, time, cards | config recap (deck/pool/challenge/size); mistakes (Again vs failed-type distinguished) |
| typeRomaji | X/Y answered | time used, end reason, deck | unanswered glyph list; no mistakes section (see spec §3.3) |
| learn (if v1.1) | Cards reviewed | session size, order, source | — |

*flashcard score pending product decision (spec §3.4).

## 6. Mobile-first screen specification

### 6.1 Global rules

- All dashboard screens: single-column ≤640px; two-column (main + sticky aside) ≥1024px for session detail (mistakes list beside stats on desktop, stacked on mobile).
- Touch targets ≥44px; history cards full-width tappable rows ≥56px.
- Safe-area: `env(safe-area-inset-*)` padding bottom on scroll containers (existing app already handles via viewport-fit).
- No hover-dependent UI; `:active` states only. No tooltips required for comprehension.
- Reduced motion: respect global `prefers-reduced-motion` clamp; no new animations beyond subtle fades.
- Contrast: reuse existing tokens; mistake "you answered" vs "correct" must differ by icon+text, not color alone.
- Virtual keyboard: only account screen has no inputs; sign-in is OAuth redirect (no form fields). N/A otherwise.
- Offline: history is local-first → dashboard works fully offline for guests; authed users see cached cloud data + "offline" banner on sync failure (never block reading history).

### 6.2 Per-screen spec

**Progress hub**
- Purpose: at-a-glance stats + routes inward.
- Primary action: none required (browsing); secondary CTAs into history/mistakes/account.
- Hierarchy: account chip → stat strip → needs-review chips → recent sessions → deck mastery → account card.
- Mobile: vertical stack, stat strip = 2×2 grid ≥360px, 4-across only ≥480px with abbreviated labels.
- Desktop: max-width ~720px centered (dashboard is a reading surface, not a data wall); optional right rail for account card ≥1024px.
- States: loading (skeleton stat blocks — local data loads sync so rare), empty (no sessions), offline-authed (banner).

**History**
- Purpose: find a past session.
- Primary action: tap session card → detail.
- Hierarchy: filter chips → day-grouped list.
- Mobile: chips horizontally scrollable (no wrap); cards show mode icon, title, meta line, metric right-aligned.
- Desktop: same single column, wider cards with two-line meta.
- States: empty (per-filter and global), loading-more spinner on "Load more".

**Session detail**
- Purpose: review one session incl. mistakes.
- Primary action: "Practice missed" (when mistakes exist AND a real path exists).
- Hierarchy: title/date → headline result → stat grid → config recap → mistakes list → actions.
- Mobile: stacked; mistakes rows compact (glyph | you→correct | badges).
- Desktop: two-column — stats+config left (sticky), mistakes right scrollable.
- States: session not found (deleted/cloud miss) → "This session isn't available" + back.

**Mistakes review**
- Purpose: cross-session weak items.
- Primary action: practice CTA per deck group.
- Hierarchy: segment (Recent/Frequent) → grouped item list → practice buttons.
- Mobile: single column groups; sticky bottom practice bar optional (v1.1).
- States: empty-with-history ("No mistakes yet"), empty-no-history (route to play).

**Account**
- Purpose: auth state + sync transparency.
- Primary action: Sign in with Google (guest) / Sign out (authed).
- States: guest, authed, signing-in (button spinner, OAuth redirect pending), sync-error (inline retry), offline.
- Note: OAuth leaves the app → return lands on `/auth/callback` → redirect to `/` — the dashboard reopens via TopBar (documented limitation: return lands on lobby, not dashboard; acceptable, or store `returnTo` in sessionStorage — recommend sessionStorage returnTo for polish).

## 7. Guest vs authenticated experience matrix

| Capability | Guest | Authed |
|---|---|---|
| Play all games | ✓ unchanged | ✓ |
| Local history/mistakes | ✓ (localStorage, ~200 sessions) | ✓ local + cloud |
| Dashboard | ✓ full, local data only | ✓ full, merged view (cloud authoritative; local unsynced shown with badge) |
| Cross-device | ✗ | ✓ |
| Data survives cache clear | ✗ (documented) | ✓ |
| Account deletion | n/a | v1.1 (document in account screen copy) |

## 8. Visual direction

- Dashboard reads as "study journal", not "admin panel": serif-free, warm neutrals, generous whitespace, deck-color accents only where they encode meaning (deck badges, per-deck rows).
- No charts in v1 — stat numbers + progress bars only. (A simple 7-day activity strip is the single allowed "chart": 7 dots/bars of sessions-per-day.)
- Japanese glyphs prominent (`font-kana`) in history/mistake rows — they ARE the content.
- Consistent with existing `screen`/`summary`/`study` visual language; reuse spacing/radius tokens from `globals.css`.

## 9. Open UX questions (carried to Open Questions doc)

- Flashcard score semantics (engine reuses speedrun points for self-grades).
- Whether abandoned sessions appear in history (spec recommends yes, `status:"abandoned"`, collapsed by default).
- Learn-session inclusion (recommended v1.1).
- Whether dashboard lives behind TopBar only or also gets a lobby text link (recommended: both).
