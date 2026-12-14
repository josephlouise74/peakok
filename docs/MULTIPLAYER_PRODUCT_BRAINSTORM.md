# Multiplayer Product Brainstorm

- **Date:** 2026-12-15
- **Status:** BRAINSTORM — future feature, no implementation authorized
- **Depends on:** `PRODUCT_DISCOVERY_AND_CURRENT_STATE.md`
- **Labels:** Verified / Recommended / Alternative / Decision required / Deferred / Unknown

---

## 1. Product direction — options evaluated

| Direction | Fit with PEOKOK | Verdict |
|---|---|---|
| Private friends room | High — matches "play with friends" ask, small scale, passcode model | **Recommended MVP** |
| Competitive head-to-head quiz | High — speedrun/survival scoring maps naturally to races | **Recommended MVP game format** |
| Cooperative learning | Medium — interesting but needs new shared-state mechanics (team lives, shared pool) | Alternative / v1.1 |
| Group quiz (classroom) | Medium — teacher-hosted model needs roster/assignment features we don't have | Deferred |
| Head-to-head survival | Medium — elimination sync is complex (players finish at different times) | Alternative |
| Classroom use | Low for MVP — needs educator accounts, rosters, reporting | Deferred |

**Recommended MVP:** private friends rooms + competitive quiz race. Rationale: reuses the existing scored engine, smallest realtime surface (question stream + answers + scores), works for 2–8 players, and preserves the "never requires an account" contract via guest display names.

## 2. Room creation flow — Recommended

```
Lobby/Deck ──► Multiplayer entry (new mode card or deck-level entry)
      │
      ├─ Create Room ──► form: room name*, passcode (optional),
      │                  max players (2–8), game mode, deck, question count
      │                  → server returns room code + invite link
      │
      └─ Join Room ────► enter code (or open ?room=CODE link)
                         → passcode prompt if required
                         → waiting lobby
```

**Room fields — Recommended set (only what the engine supports):**

| Field | Source of truth | Notes |
|---|---|---|
| Room name | user input, ≤40 chars | display only |
| Passcode | optional, 4–8 chars | hashed server-side; **never in URL** |
| Max players | 2–8, default 4 | Verified reasonable for free-tier Realtime |
| Game mode | one MVP mode (see §5) | engine-supported only |
| Deck | one of the 4 existing `DeckId`s | reuse `DECKS`/`getDeckEntries` |
| Question count | fixed per mode or small set (10/20/all) | reuse existing count constants |
| Timer | per-question or per-match, from existing mode rules | do not invent new timers |

**Explicitly excluded from room config:** mastery-based pools, custom sets, survival lives/ramp — these are single-player personalization features; multiplayer MVP uses a shared fixed pool per match.

## 3. Invitation link — Recommended

**Format:** `https://pekok-nihongo.vercel.app/?room=<CODE>`

- Static-export safe: `/` is the only app route; the SPA reads `?room=` on load (same pattern class as `/auth/callback` handling `?code=`). **Verified compatible** — no dynamic route or SSR needed.
- `getSiteUrl()` (`src/game/siteUrl.ts`) already provides the canonical origin — reuse it to build links.
- **Never include the passcode in the URL.** Code identifies the room; passcode is entered separately. This keeps invite links safe to paste anywhere.
- Link states to handle: valid room → join flow; invalid/expired/full/protected → explicit error screens (see lifecycle doc).
- Expiry: room codes expire when the room closes or after idle timeout (duration — **Decision required**, recommended default 2 h waiting / room closes at match end + host leaves).

## 4. Guest vs authenticated participation — Recommendation

| Model | Pros | Cons | Verdict |
|---|---|---|---|
| Authenticated-only | Simple identity, history sync free | Violates "playing never requires an account"; friction for friends | Rejected for MVP |
| Guest multiplayer | Zero friction, matches product contract | No persistent identity; abuse surface; history can't sync per-user | **Recommended for MVP rooms** |
| Hybrid | Guests play with a session display name; signed-in users get stable identity + cloud history | Two identity paths to design | **Recommended** — this *is* the hybrid model |

**Recommended identity model:**
- Every player picks/gets a **display name** (guest: auto-generated like "Player-4821" or user-chosen, stored in room membership only; signed-in: `user_metadata` name or email prefix).
- Guest display names are **room-scoped and ephemeral** — never written to `auth.users`, never synced to `user_progress`.
- Signed-in players' match results sync to their `game_sessions` history (see §6).
- Reconnection: guests reconnect via room code + a per-join **player token** issued at join time (stored in sessionStorage); signed-in users could also match on `user_id`. **Decision required** on whether guest rejoin tokens persist beyond the tab session — recommended: sessionStorage only for MVP.

## 5. MVP game mode — Recommendation with matrix

Constraint: only engine-supported mechanics. The four scored modes evaluated for synchronous multiplayer:

| Mode | Shared questions | Scoring | Timer | Sync answers | Disconnect | Complexity | Verdict |
|---|---|---|---|---|---|---|---|
| **Speedrun** | Yes — same seeded question list | Deterministic (100 + speed bonus) | Per-question implicit (responseMs) | Independent — first-to-finish wins | Easy — player just stops | **Low** | **Recommended MVP** |
| Survival | Awkward — lives/elimination diverge per player | Combo multiplier | Per-question optional | Divergent state | Hard — different question indexes | High | Deferred |
| Type the Romaji | Possible — shared glyph pool | Count-based | Shared countdown | Independent typing | Medium | Medium | Alternative (v1.1) |
| Flashcards | Possible but self-grade is meaningless head-to-head; type-mode only | Speedrun points | None | Semi-independent | Medium | Medium | Deferred |

**Recommended MVP: Speedrun-style race.** All players receive the same seeded question sequence (seed = room/match id → deterministic `buildQuestions` ordering via existing weakest-first + seeded shuffle). Each player answers independently at their own pace; per-question correctness is deterministic given the shared pool. Winner = highest score at match end (or first to complete all questions — **Decision required**, recommended: score-based with completion tiebreak).

**Co-op alternative (documented, not chosen):** shared-lives survival — all players answer the same question stream, team loses on aggregate errors. More novel for a learning app but significantly more state sync. Keep as v1.1 candidate.

## 6. Match results & history — Recommended

- Each player's result becomes a `game_sessions` row with `game_mode` extended (e.g., `"multiplayer"` or `"speedrun_mp"` — **Decision required**; recommend new mode value + `variant: "multiplayer"` to keep solo stats clean) for **signed-in players only**.
- Guests get an end-of-match results screen; no cloud history (consistent with guest model).
- **Solo statistics must not be contaminated:** multiplayer sessions get a distinct `variant`/`game_mode` so `computeStats`, mastery denominators, and `bests` keys stay solo-only. Per `peakok-game-logic` conventions, mastery updates from multiplayer answers are a **Decision required** — recommended: count multiplayer answers toward mastery (it's real practice) but tag session records distinctly.
- Admin dashboard automatically sees multiplayer sessions through existing `game_sessions` queries once rows exist — `GAME_MODES` allowlist in `admin-api` (`["speedrun","survival","flashcards","typeRomaji","learn"]`) will need the new mode added. **Verified gap.**

## 7. Abuse & safety considerations — Recommended

- Room codes: unguessable (8+ chars, unambiguous alphabet), rate-limited joins.
- Passcodes: optional, hashed, attempt-limited.
- Display names: length-capped, plain text (no rich content/links rendered).
- No chat in MVP — **Deferred** (chat needs moderation; results screen can show names/scores only).
- Guests can create/join rooms → room creation rate limit per IP/session recommended.

## 8. What multiplayer must NOT break — invariants

- Guest solo play unchanged (Verified requirement from product contract).
- `src/game/` purity: multiplayer engine code stays framework-free where possible.
- Static export: no SSR, no API routes — Edge Functions + Realtime only.
- Existing `game_sessions` schema stays backward compatible (new mode is additive).
- Admin security model untouched.

## 9. Open product decisions (summary — full table in `PRODUCT_DECISIONS_AND_OPEN_QUESTIONS.md`)

1. Competitive vs cooperative MVP → **Recommended: competitive speedrun race**.
2. Guest participation → **Recommended: hybrid (guests with room-scoped names)**.
3. Max room size → **Recommended: 8** (Realtime/free-tier safe).
4. First mode → **Recommended: speedrun variant**.
5. Win condition → score vs first-to-finish → **Decision required**.
6. Multiplayer mastery credit → **Decision required**.
7. Chat → **Deferred**.
