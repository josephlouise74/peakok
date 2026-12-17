# UI_UX_DESIGN_SYSTEM — Multiplayer v2

## Current UI inventory (verified)

`MultiplayerScreen.tsx` — single component, view union
`home | create | join | lobby | match | results`:

- **home**: Create Room / Join Room / history entry points.
- **create / join**: settings form (`MpConfigFields`), code entry, room
  preview card, passcode field.
- **lobby**: member list (name, host badge, ready), settings summary, invite
  link/share, start (host), ready toggle, leave.
- **match**: question panel (MC options or romaji input), personal HUD
  (score/progress), `MpStandingsList` live board, feedback states, reconnect
  handling.
- **results**: `MpMatchResults` (`MpStandingsList`, `MpQuestionReview`),
  practice-mistakes entry (`practiceSetsFromDetail`), room actions.

Other surfaces: `MpHistoryScreen` (my matches / room archives / match
detail), `MpStatsScreen`, `MpMistakesScreen`, `MpPracticeDoneScreen`.

## Design constraints

- Preserve PEKOK visual language: existing Tailwind v4 tokens, cards, buttons
  (`btn-secondary tactile` etc.), badges, dark/light themes, reduced-motion.
- Gameplay hierarchy: question > answer interaction > feedback > progress >
  standings > room info. Japanese glyph readability is sacred — no tiny text,
  no decorative clutter over the prompt.
- Results hierarchy: personal outcome > performance > official standings >
  learning review > room/rematch actions.
- Accessibility: ≥44px targets, visible focus, non-color-only states,
  screen-reader announcements for verdicts, reduced-motion respect.
- Mobile-first: no horizontal overflow at 320px; stacked layouts; full-width
  primary actions.

## v2 UI work items (mapped to phases)

| Item | Phase |
|---|---|
| Match HUD consolidation (mode, deck, Q n/N, score, correct, time, connection) | 03 |
| Finished/waiting panel ("You're finished!" + live standings) | 03 |
| Surrendered spectator panel (read-only standings, preserved score) | 03 |
| Surrender confirm dialog | 03/02 |
| Connection/reconnect status indicators | 03 |
| 3-2-1-Go countdown polish | 03 |
| Results: personalized header, metric grid, standings + DNF sections, tabs/sections for performance/review/room | 04 |
| Share Result honoring DNF (no false rank) | 04 |
| Lobby/rematch readiness polish | 05 |
| Survival Challenge UI — spec only | 06 |

## Component strategy

`MultiplayerScreen.tsx` is ~1.9k lines. Phase 03/04 should extract focused
components (e.g. `MpMatchHud`, `MpLiveStandings`, `MpQuestionPanel`,
`MpSurrenderDialog`, `MpFinishedPanel`, `MpSurrenderedPanel`, results section
components) under `src/components/multiplayer/` — only where it reduces real
complexity; keep server interaction/state ownership in the screen (or a
focused hook), presentation components stay dumb.
