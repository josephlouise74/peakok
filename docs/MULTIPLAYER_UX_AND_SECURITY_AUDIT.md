# Multiplayer UX & Security Audit

Date: 2026-12-15 · Scope: refinement/hardening pass over Multiplayer v1 (commit `85bcff4` + follow-ups).

## 1. Screen inventory (actual code)

All views live in `src/components/multiplayer/MultiplayerScreen.tsx` (~1,220 lines), one component with a `view` state machine: `home | create | join | lobby | match | results`, plus two early-return states (`!isSupabaseConfiguredFlag()`, `identityError`).

| View | Contents | Notes |
|---|---|---|
| home | eyebrow "Multiplayer", h1 "Play with friends", lede, Create/Join `mode-card`s, Back to lobby | previously only reachable via TopBar ⋯ menu |
| create | room name, passcode, display name, deck, max players (2–8), questions (10/20) | `.mp-form` 34rem centered |
| join | 8-char code input (auto-uppercase, charset `[A-Z2-9]`), auto-preview via `AutoPreview`, preview card, name + passcode fields | invite deep-link `?room=CODE` auto-fills |
| lobby | member list, ready toggle, copy/share invite, host Start match / End room, Leave, invite URL, realtime status | private channel `client.channel(roomId, {private:true})` |
| match | HUD (Q x/y, score, correct, elapsed), prompt+hint, 2-col options (1-col ≤30rem), feedback, live standings | 10 s `room_state` poll + broadcast events |
| results | ranked list (rank, name, score, correct/answered), Leave room, Back to lobby | driven by `match_end` broadcast or completed `room_state` |

Backend: `supabase/functions/rooms-api/index.ts` (~1,290 lines) — actions `create_room, preview_room, join_room, room_state, leave_room, set_ready, heartbeat, update_settings, start_match, submit_answer, finish_match, end_match, match_state`. Tables: `multiplayer_rooms/players/matches/match_players/match_answers`, `rate_limits`, `user_profiles`. Private Realtime via `realtime.messages` RLS.

## 2. Navigation audit

- **Before this pass:** Multiplayer was reachable ONLY through the TopBar three-dot menu ("Multiplayer", Swords icon). The lobby/homepage had no entry point — a discoverability defect.
- **After:** homepage `.mode-card.tactile.lobby-multiplayer` ("Play with friends") sits between Flashcards and Progress (see `MULTIPLAYER_HOME_ENTRY_AND_VISIBILITY.md`). TopBar entry retained — two entries, same destination, consistent with how Flashcards/Progress also appear in both places.

## 3. UI inconsistencies found & fixed

| Issue | Fix |
|---|---|
| "Back to lobby" / form action rows used `.summary__actions` (34rem, **left-aligned**) while `.mp-actions`/`.mp-form` are centered → buttons visibly shifted left | new `.mp-footer` (centered, same 34rem width); all six usages in MultiplayerScreen switched |
| Create/Join cards had no affordance hint | `.mode-card__chevron` (absolute, muted) on both cards only — other `mode-card` usages untouched |
| Long invite URL could overflow narrow screens | `.mp-lobby .lobby-hint code { word-break: break-all }` |
| Question prompt could overflow at 320 px (2.5rem fixed) | `clamp(1.75rem, 7vw, 2.5rem)` + `overflow-wrap: anywhere` |
| Raw member statuses ("joined", "active") shown to players | `memberStatusLabel()`: waiting / ready / in match / done / away |
| No elapsed-time readout during a race | HUD timer `m:ss`, driven by a 1 s tick gated on `view==="match"`, corrected by `serverTime` offset from `room_state` polls (no client-clock drift) |
| Passcode/code inputs lacked mobile-friendly attrs | `autoComplete="off"`, `spellCheck={false}`, `autoCapitalize="characters"` on the room-code field |

Already-correct patterns kept: 34rem constrained containers, `.mode-card`/`.mp-field` 44px+ targets, `role="alert"` errors, `role="status"` answer feedback, Escape/back handling, reduced-motion-safe CSS (no new animations).

## 4. API contracts (verified against deployed function)

- Auth: `Authorization: Bearer <user JWT>`; guests use Supabase anonymous sign-in (`is_anonymous=true`), enabled in `config.toml` and verified live.
- `room_state` returns `{room, member, members[], match|null, serverTime}` every 10 s — also the heartbeat (`last_seen_at` refresh).
- `match_state`/`room_state.match` return sanitized `questions` (see §5).
- Invite URL format preserved: `https://pekok-nihongo.vercel.app/?room=<CODE>` — no passcode or token in URL.
- Errors are `{error: code, message}` with HTTP status; client maps via `MpApiError`.

## 5. Scoring authority — what changed

**Before (v1, deployed `85bcff4`):** `submit_answer` trusted `body.isCorrect` and `body.responseMs` from the client; points = `speedrunPoints(responseMs)` when `isCorrect`. A modified client could claim every answer correct at 0 ms → max score. The seed was also public, so the full answer key was locally reconstructible via `buildMpQuestions(deckId, seed, count)`.

**Now (this pass):**

1. `start_match` generates questions server-side via `mp-engine.js` (esbuild bundle of `src/game/mpQuestions.ts`) from a **secret `engineSeed`** stored only in `multiplayer_matches.seed` — never serialized (API returns `seed: null` whenever `questions` is present; `rooms.seed` now stores an unrelated `publicSeed`).
2. Canonical `answer_key` (`{i, label, accepted, options}` per question) stored in `multiplayer_matches.answer_key` (migration `0005`) — never sent to clients.
3. Sanitized `questions` payload (prompt, promptHint, speak, options, itemId, itemLabel, kind, listen, originDeckId — **no** `answerIndex`/`answerLabel`/`accepted`/`revealKana`/`freeTextAccepted`) stored in `multiplayer_matches.questions` (migration `0006`) and served via `start_match`, `room_state`, `match_state`.
4. `submit_answer` ignores client correctness entirely: derives `isCorrect = optionIndex === key[qi].i`, clamps scoring time to ≥250 ms, returns authoritative `{isCorrect, answerLabel, accepted}` for post-commit feedback.
5. Client renders server `questions` (`resolveMatchQuestions`); local seeded rebuild remains only as a fallback for pre-0006 legacy matches (which still expose their seed).

**Deployment note:** the currently-live function version is the *compatible* intermediate (serves `questions` but still returns `seed`). The seed-withholding change in `index.ts` MUST be deployed together with (or after) the site containing this client — deploying it earlier breaks the old prod client, which still rebuilds questions from `seed`. See `MULTIPLAYER_TESTING_AND_ANTI_CHEAT.md`.

## 6. Anti-cheat protections now in place

- Forged `isCorrect`/score/correct-count/elapsed → ignored; server recomputes.
- Answer key not exposed via API responses, Realtime payloads, or client-readable tables (`answer_key` column has no client grants; multiplayer tables are service-role-only).
- Generation seed secret → answer key not bulk-reconstructible from public data.
- Sequential enforcement (`questionIndex === answered_count`), unique `(match_player_id, question_index)` → no replay/duplicates; match-window and disconnect-grace checks; host-only `start_match`/`update_settings`/`finish_match(force)`.
- Passcode: salted SHA-256, 5-fail/10-min lockout, `join:`/`preview:` IP rate limits, `create:` per-user limit.
- Private Realtime channels: membership enforced by `realtime.messages` RLS — non-members cannot subscribe.

## 7. Suspected weaknesses / residual risks

- **Deck-lookup solver:** sanitized questions still contain `itemId`/prompt/options, and deck data ships in the client bundle. A determined user can map a question back to its deck item and compute the answer (a "solver"), then submit fast legitimate-looking answers. Mitigated partially by the 250 ms scoring floor; cannot be fully eliminated without per-question server reveal or hidden decks — documented as accepted MVP risk.
- **Automation:** scripted clients can play legitimately; no CAPTCHA. Rate limits bound abuse but can't distinguish bots from fast humans.
- **Clock:** `responseMs` is client-reported (floored at 250 ms); a modified client can under-report by a bounded amount — speed bonus (max +50) is the only stake.
- **Realtime is client-broadcast:** standings events are client-originated; the 10 s `room_state` poll re-asserts server truth, and `submit_answer` responses carry authoritative standings.
- **Guest history:** anonymous players get solo `game_sessions` rows only when the history policy allows; documented in testing doc.

## 8. Homepage CTA alternatives evaluated

- **A — full-width secondary card below Flashcards (CHOSEN):** shares `.mode-card` pattern, edges align with Flashcards/Progress, visually subordinate to deck cards, works at all widths, no new component.
- B — separate section below all solo options: more vertical space, weaker association with play actions, more layout code.
- C — compact horizontal button: cheapest but inconsistent with the established card rhythm and easier to miss.

See `MULTIPLAYER_HOME_ENTRY_AND_VISIBILITY.md` for visibility conditions.

## 9. Recommended plan status

| Phase | Status |
|---|---|
| 0 audit | done (this doc) |
| 1/2 UI+responsive polish | done — see §3; visual pass via Playwright in testing doc |
| 3 homepage CTA | done — Option A implemented |
| 4 server-authoritative answers | done — pending coordinated function deploy |
| 5 multi-client E2E | `tests/multiplayer.spec.ts` + API security matrix |
| 6 Playwright MCP visual | screenshots at 360/390/414/1280/1440, light+dark |
| 7 React/perf review | one match-state source, single channel, poll cleanup verified |
| 8 a11y | labels, focus-visible, 44px targets, role=alert/status, Escape |
| 9 verify/build/E2E | `npm run verify`, `npm run build`, chromium suite |
| 10 docs | this file + home-entry + testing/anti-cheat + progress |

---

## 10. Configurable Multiplayer v1.1 addendum (2026-12-16 — released to production)

Scope: play modes (Speedrun Quiz / Type Romaji), kana categories incl. **Yōon**, gojuon **row selection**, custom N5 kanji, typed-answer review + Mistakes-to-Practice, RPC hardening. Deployed 2026-12-16 at commit `7ae250a`: migrations `0008`/`0009` applied, `rooms-api` v12 ACTIVE, site live on Vercel.

### What changed vs §5

- `answer_key` entries may now be `{t:"type", label, accepted:[...]}` for Type Romaji questions; MC entries unchanged `{i, label, options}`.
- `multiplayer_match_answers.answer_text` (migration `0008`) stores the sanitized typed submission (≤100 chars) for typed questions; `option_index` stays NULL.
- `submit_mp_typed_answer` RPC (0008, hardened by `0009`) validates romaji against the server-side accepted list; `submit_mp_answer` (0009) now **rejects** typed-key questions so the MC path can't bypass typed validation.
- Typed normalization server-side mirrors client `normalizeRecallText` (lowercase, non-alnum runs → one space, trimmed); stored text preserves the printable submission.

### Content configuration

- `settings.content` = `{kanaTypes?, kanaRows?, kanjiIds?}` validated by `validateRoomSettings` on create AND update_settings (host-only, pre-start only).
- Kana types: `basic | dakuten | handakuten | yoon` — Yōon backed by real catalog data (36 combos/script added to `src/data/{hiragana,katakana}.ts`).
- `kanaRows`: optional gojuon-row refinement (vowels, ka…wa) applied on top of `kanaTypes`; yōon entries inherit their base row (きゃ行 → `ka`).
- Kanji Type Romaji = **Any Valid Reading** mode: prompt "Type one valid reading of this kanji", every curated onyomi/kunyomi accepted (same rule as solo typer). Contextual per-kanji reading (Mode B) deferred — no per-kanji reading alignment exists in the vocab data.
- Mixed hiragana+katakana pool **deferred** — deck/mastery/builders are single-`DeckId`; combining would duplicate builders or merge catalogs unsafely.

### Typed review & practice

- Historical review (`match_detail`) returns `acceptedAnswers` + `typePrompt` for typed questions; picks carry the submitted romaji via `answer_text`.
- `my_mistakes` groups typed misses (`deckId|itemId|kind`, kind=null) with `typeAccepted`/`typeCanonical`/`chosenText`; practice rebuilds them as `freeTextAccepted` QuizQuestions through the existing solo typer reducer path (`submitRecallText` on `mpPractice` — a missing `answerFeedback` guard was fixed; MC mpPractice was previously unanswerable via UI clicks).
- Live match feedback shows the accepted-reading list when >1 reading is valid.

### Release compatibility (verified against current code)

| Step | Old site + new function | New site + old function |
|---|---|---|
| migrations 0008+0009 only | n/a (no function change) | n/a |
| rooms-api deployed (pre-site) | ✅ safe — absent `mode`/`content` = speedrun defaults; typed path dormant | ⚠️ window: new site not yet deployed, so no new-frontend traffic exists — safe in practice |
| site deployed last | — | ❗ must NOT happen before function: old function ignores `mode`/`content` → Type Romaji request silently becomes speedrun |

**Required order:** (1) apply `0008` then `0009` (both additive/`CREATE OR REPLACE`; `0009` supersedes `0008`'s typed RPC and hardens the MC RPC), (2) `supabase functions deploy rooms-api` (bundles regenerated `mp-engine.js` — contains yōon/row/kanaRows logic), (3) deploy site.

Rollback: site rollback alone is safe (old client + new function = speedrun defaults). Function rollback to the pre-0008 build breaks typed matches in progress (typed submissions would hit the MC RPC — post-0009 that returns `invalid_answer`; pre-0009 it would record wrong answers). Prefer fixing forward.

### Residual notes

- `answer_text` is caller-scoped: review/mistakes only ever return the caller's own `match_player_id` rows; `isSelf` flags unchanged.
- Deck-lookup solver risk (§7) extends to typed questions — accepted romaji is reconstructible from bundled deck data; bounded by the 250 ms scoring floor. Accepted MVP risk, unchanged.
- Pre-0008 databases: legacy TS path retries inserts without `answer_text`; `submit_mp_typed_answer` missing → PGRST202 fallback. Order migrations before function deploy to avoid the fallback path in prod.
