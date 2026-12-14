# PEAKOK Game History & Mistake Specification

- **Purpose:** Define what every real game mode must preserve for session history, mistake review, and future statistics.
- **Status:** APPROVED FOR IMPLEMENTATION (Decisions A–J applied 2026-12-14; see `IMPLEMENTATION_READINESS_REVIEW.md`)
- **Scope:** Data requirements only. No implementation.
- **Related documents:** `PEAKOK_GAME_MODE_INVENTORY.md`, `PEAKOK_DATABASE_AND_DRIZZLE_SCHEMA.md`, `PEAKOK_LEARNING_DASHBOARD_UX_SPEC.md`, `PEAKOK_IMPLEMENTATION_ROADMAP.md`

---

## 1. Design principles

1. **Capture at the source, once.** The reducer already produces `AnswerRecord` per committed answer and a round config snapshot. History recording should subscribe to round lifecycle (`freshRound` → `finishRound`), not re-derive data later.
2. **Two storage tiers.** Guests get a bounded local history (localStorage); signed-in users get the same records synced to Postgres. The *record shape must be identical* in both tiers so sync is a straight upload.
3. **Mistakes ≠ telemetry.** A mistake record captures a learning event (item, submitted answer, correct answer, context). JS errors/network failures are out of scope — do not build an event log.
4. **Question snapshots, not foreign keys.** Dataset entries can change; store enough of the question (`prompt`, `answerLabel`, `itemLabel`, `kind`, `originDeckId`, `revealKana`, card face data) inside the mistake record so history stays readable after dataset edits.
5. **Nothing is forced.** Fields that don't apply to a mode stay null. No synthetic "score" for flashcard self-grades beyond what the engine already computes.

## 2. Shared session envelope

Every recorded session (all modes) gets this envelope. Fields marked † are mode-conditional.

| Field | Type | Source today | Notes |
|---|---|---|---|
| `sessionId` | UUID (client-generated) | NEW — `crypto.randomUUID()` at `freshRound`/typer start | Idempotency key for sync |
| `deviceId` | UUID, persisted locally | NEW — stored beside save | Distinguishes devices pre-auth; not sent to cloud as identity, only for debugging |
| `startedAt` | epoch ms | `roundStartedAt` (round modes) / typer start | |
| `endedAt` | epoch ms | `finishRound` `now` / typer end | null while in progress |
| `durationMs` | number | `elapsedMs` at finish | |
| `status` | `"completed" \| "abandoned"` | derived | whether the session was recorded to its natural end; gameplay outcome lives in `endReason` (Decision C). `abandoned` = explicit exit mid-round |
| `endReason` | string \| null | derived per mode | e.g. `completed`, `target_reached`, `out_of_lives`, `pool_exhausted`, `timed_out`, `gave_up`, `explicit_exit` (Decision C) |
| `gameMode` | `"speedrun" \| "survival" \| "flashcards" \| "typeRomaji" \| "learn"` | `state.mode` / typer local state | `learn` optional (§1.6 of inventory) |
| `deckId` | `DeckId \| "mixed" \| null` | `state.deckId` / `flashcardConfig.deckId` | mixed flashcards → `"mixed"` |
| `variant` | string | derived from `roundConfig`/entry path | e.g. `deck`, `pack`, `customSet`, `weak`, `mySet`, `survival-pool:*`, `lobby-flashcards`, `deck-flashcards` — see per-mode tables |
| `config` | JSON snapshot | `roundConfig` + mode extras | RoundConfig already exists; extend with non-persisted bits (selectedPack index, survivalPrefs, flashcardConfig, includeDakuten, questionKind) |
| `score` | int | `state.score` | speedrun/survival/flashcards only; typer uses `score` = answered count |
| `answeredCount` | int | `state.answeredCount` | |
| `correctCount` | int | `state.correctCount` | |
| `incorrectCount` | derived | `answeredCount - correctCount` (timeout counts incorrect) | |
| `accuracy` | 0–1 | `correctCount / answeredCount` | null when answeredCount = 0 |
| `bestCombo` | int | `state.bestCombo` | MC modes + flashcards |
| `questionsTotal` | int | `state.questions.length` | dealt pool size |
| `questionsAnswered` | int | `answeredCount` | survival may end early |
| `livesRemaining` † | int | `state.lives` | survival only |
| `result` | JSON | mode-specific | per-mode §3 |

## 3. Per-mode requirements

### 3.1 Speedrun quiz (`mode: "speedrun"`, screen `quiz`)

Round fields already sufficient: `score`, `answeredCount`, `correctCount`, `bestCombo`, `elapsedMs`, `answers[]`, `mistakes[]`.

Additional required captures:

| Field | Why |
|---|---|
| `config.poolIds` (or a compact pool descriptor) | Distinguish full-deck vs pack vs custom vs weak rounds. `poolIds` arrays can be large (all-unlocked ≈ 80+ kanji) — store **pool descriptor** (`{kind:"pack",packIndex}` / `{kind:"customSet",setId}` / `{kind:"weak"}` / `{kind:"all"}` / `{kind:"ids",count}` + hash or the id list when small) rather than raw arrays |
| `config.questionKind` | meaning/reading/mixed affects interpretation |
| `config.choiceCount` | 4 vs 6 |
| `includeDakuten` | kana deck pool variant |
| `challenge` (kanji) | meaning/reading/listening |
| `listenKind` | listening sub-choice |
| `selectedPack` | which pack was targeted (currently only implicit in poolIds) |

Result JSON: `{ kind:"quiz", questionCount, poolDescriptor, questionKind, choiceCount, challenge, listenKind, includeDakuten }`.

### 3.2 Survival (`mode: "survival"`, screen `survival`)

Everything in §3.1 plus:

| Field | Why |
|---|---|
| `livesRemaining` | end state |
| `endReason` | `"survived" (correctCount>=15)` / `"outOfLives" (lives<=0)` / `"poolExhausted"` — derivable, store explicitly |
| `survivalPrefs` snapshot | pool choice, ramp on/off, questionType, lives setting, choices, timer — all in `state.survivalPrefs`/`roundConfig` |
| `rampDeals` | optional: final `rampSize` vs `questions.length` |
| Per-mistake `chosen === "Time's up!"` flag | distinguishes timer expiry from wrong pick — already in `AnswerRecord.chosen` |

Result JSON: `{ kind:"survival", endReason, targetCorrect:15, livesConfigured, ramp:{start,step,every}\|null, timerMs, poolDescriptor, questionKind }`.

### 3.3 Type the Romaji (`mode: "typeRomaji"`, screen `typer`)

**Currently zero persistence — requires new instrumentation** (the only mode needing reducer-level work; its state is a local `typerReducer` inside `TypeRomajiScreen`).

| Field | Source |
|---|---|
| `score` | `scoreForAnswers` = answered count |
| `answeredCount`/`correctCount` | same value (only correct answers register) |
| `incorrectCount` | **always 0 by design** — wrong input is rejected, not recorded. Document as limitation; optionally add "attempted-but-wrong" telemetry later |
| `durationMs`/`timeUsedSeconds` | `totalSeconds - secondsLeft` |
| `result.endReason` | `completed` / `timedOut` / `gaveUp` |
| `result.unansweredIds` | entries not answered at end — the "missed" set for this mode |
| `result.answeredIds` | entries answered (order = completion order is NOT preserved today; `answers` is a map — acceptable) |
| `config` | `{deckId, includeDakuten, totalSeconds}` |

Per-entry detail available without engine changes: answered id set + canonical romaji. Per-entry *wrong attempts* would need a new `typerReducer` action — flag as optional Phase-B enhancement, not required for v1 history.

### 3.4 Flashcards (`mode: "flashcards"`, screen `flashcards`)

| Field | Why |
|---|---|
| Full `FlashcardConfig` snapshot | deckId (incl. `mixed`), poolFilter, customSetId, questionKind, challengeMode (flip/type), sessionSize, autoSpeak — currently session-scoped, cleared on exit |
| `challengeMode` promoted to result | flip (self-grade, subjective) vs type (objective check) must be distinguishable — self-graded "Again" is weaker signal than failed type check |
| Per-answer `kind` | `recallTextKind` already records whether a typed kanji answer was meaning or reading |
| `originDeckId` per answer | already on `AnswerRecord` for mixed sessions |
| Deck composition for mixed | count of cards per origin deck (derivable from answers) |

Result JSON: `{ kind:"flashcards", config:{...FlashcardConfig}, cardsDealt, againCount(unique), typeModeAccuracy? }`.

Note: flashcard scoring currently reuses speedrun `pointsFor` — **product decision needed** whether to keep, zero, or relabel score for self-graded sessions (see Open Questions).

### 3.5 Learn session (`screen: "learn"`, optional)

If included: `{ kind:"learn", learnIds count or poolDescriptor, learnSource:"pack"|"custom", sessionSize, order, cardsReviewed, againCount }`. The LearnScreen tracks `index`/`queue` locally; "Again" re-queues so `cardsReviewed` ≠ queue length. Low priority — recommend **v1.1**, not launch-blocking.

### 3.6 Study mode

Not a session. Exclude from history. Its `studyIds` (missed-items) mechanism is reused by mistake review (§5).

## 4. Item feedback record (was "mistake record")

One row per **negative learning event** (Decision A — these are NOT all objectively wrong answers). Collected from `state.mistakes`/`state.answers` for round modes; synthesized for typer as unanswered-at-end if desired — recommend NOT counting unanswered as feedback.

`feedback_kind` discriminates the event:

| `feedback_kind` | Meaning | `chosen` | `correct_answer` |
|---|---|---|---|
| `incorrect_answer` | objectively wrong submitted answer (MC pick, failed type check) | submitted text | expected `answerLabel` |
| `timeout` | per-question timer expired | `null` | expected `answerLabel` |
| `self_grade_again` | flashcard flip-mode "Again" self-assessment | `null` (never fabricate a submitted answer) | expected `answerLabel` |

| Field | Type | Source |
|---|---|---|
| `feedbackId` | UUID | new, client-generated (idempotency) |
| `sessionId` | UUID → session | link |
| `feedbackKind` | enum above | derived: `chosen==="Time's up!"` → timeout; flashcard flip-mode `chosen==="Again"` → self_grade_again; else incorrect_answer |
| `itemId` | string | `AnswerRecord.itemId` |
| `itemLabel` | string | `AnswerRecord.itemLabel` |
| `questionKind` | `"meaning" \| "reading" \| null` | `AnswerRecord.kind` |
| `originDeckId` | DeckId | `AnswerRecord.originDeckId ?? state.deckId` |
| `questionIndex` | int | position in round (0-based) |
| `chosen` | string \| null | per table above |
| `correctAnswer` | string \| null | `AnswerRecord.correct` = `answerLabel` |
| `responseMs` | int \| null | `AnswerRecord.responseMs` |
| `occurredAt` | epoch ms | approximated from round start + cumulative response time |
| `snapshot` | JSON | `{prompt, promptHint, options?, answerIndex?, revealKana?, speak?, card?}` — enough to re-render the question later |

**Storage rule:** negative events only. Correct answers live implicitly in session counts; per-question review can be added later without changing this model. **UI rule:** the three kinds must render distinctly — a self-grade is never displayed as an objectively wrong answer (Decision J: self-grades never count toward objective accuracy).

## 5. Aggregation & review requirements

The dashboard needs these derivable views (compute client-side from sessions+mistakes for guests; SQL views/RPC or client aggregation for cloud — decide in DB doc):

| View | Definition |
|---|---|
| Recently missed items | mistakes grouped by `itemId`, last `occurredAt` desc, top N |
| Frequently missed items | mistakes count per `itemId` (all time or windowed) |
| Weak areas | per-deck / per-kanji-category / per-kana-row miss rates — requires `snapshot`/`originDeckId` + dataset category lookup |
| Study streak | consecutive days with ≥1 completed session |
| Total study time | Σ `durationMs` over completed sessions |
| Per-mode bests | already in `save.bests` — history adds trend, not replacement |

**Re-practice path (must be real):**
- MC decks: `startWeakRound` already builds a speedrun from weak ids — dashboard "Practice missed" can dispatch the same action with ids derived from mistake history (new action variant or reuse `studyIds`/`learnIds` plumbing).
- Kanji: `startCustomLearn` with explicit `ids` (already supported — `learnForceAll`) or custom-set quiz.
- Kana decks: `startWeakRound` uses `weakKanaIds` (mastery-based) — mistake-derived ids need a parallel path since `kanaWeakPool` is seenCorrect-based; verify coverage before promising the button.
- Typer: no re-practice of specific glyphs exists — the pool is whole-deck. Document limitation; future option = pool filter.
- Flashcards: pool filter `weak`/`unmastered` already exists — "Review missed" can launch flashcardSetup preset to weak pool (real action).

## 6. Lifecycle edge cases

| Event | Required behavior |
|---|---|
| Round completes | Record session + mistakes atomically (one localStorage write) |
| Survival lives-out / pool-exhausted | `status: "completed"` with distinct `endReason` (`out_of_lives` / `pool_exhausted` / `target_reached`) — a normal gameplay loss is still a completed attempt (Decision C). `abandoned` is reserved for explicit exit mid-round. |
| Mid-round exit (Esc, back button) | `exitToLobby`/`restartRound` intercepted in `GameApp`'s dispatch wrapper **before** `clearRoundFields` destroys state → record `status:"abandoned"`, `endReason:"explicit_exit"` with partial answers/feedback. `beforeunload`/`pagehide` is best-effort only, never the guarantee (Decision D). |
| Double-submit / restart | `restartRound` → `freshRound` bumps `roundId`; the previous round's summary stats already applied via `processedRound` guard. History recorder must key on `roundId` the same way to avoid double-writes |
| Storage full / private mode | `writeSave` already swallows errors — history writer must be equally best-effort and never break gameplay |
| Dataset version skew | Store `appVersion`/`datasetHash` on session for future migrations |

## 7. Local history store (guest tier)

- New key `pekok-history-v1` (separate from `pekok-save-v1` so the save blob stays small and `mergeSave` untouched).
- Shape: `{ version: 1, sessions: SessionRecord[] }` — **sessions embed `feedback[]`** (one write per session, natural cascade on delete, identical local/cloud mapping per Decision H).
- Scope (Decision G): guest data lives under `pekok-history-v1`; each authenticated account gets `pekok-user:<userId>:history:v1`. The guest key is never silently adopted by an account.
- Cap: keep last ~200 sessions (embedded feedback capped implicitly; hard ceiling ~5 000 feedback events across the store), FIFO trim — trimming a session removes its embedded feedback atomically; feedback is never orphaned.
- Same sanitization discipline as `mergeSave`: validate on load, never trust stored shapes.
- Sync metadata per session: `syncedAt` (epoch ms \| null) + `cloudSessionId` (uuid \| null) for guest→account migration idempotency; a session is only marked synced after the session AND all its feedback rows are confirmed in cloud.

## 8. What each mode contributes to dashboard statistics

| Mode | Score | Objective accuracy | Time | Best combo | Lives | End reason | Feedback |
|---|---|---|---|---|---|---|---|
| speedrun (all variants) | ✓ | ✓ | ✓ | ✓ | — | — | ✓ per-question |
| survival | ✓ | ✓ (of answered) | ✓ | ✓ | ✓ remaining | ✓ | ✓ per-question (+timeout kind) |
| typeRomaji | answered count | n/a (binary per entry) | ✓ timeUsed | — | — | ✓ | unanswered set only — never mistakes |
| flashcards flip | engine score* | recall ratio (self-grade, NOT objective accuracy) | ✓ | ✓ | — | — | ✓ `self_grade_again` kind |
| flashcards type | ✓ | ✓ objective | ✓ | ✓ | — | — | ✓ `incorrect_answer` kind |
| learn (v1.1) | — | — | ✓ | — | — | completed | — |

*flashcard score pending product decision (Open Questions §A.1). Aggregate accuracy across modes = `Σ correctCount / Σ answeredCount` over sessions that have objective answers — self-graded flip sessions contribute their engine counts only if product confirms (Decision J).

## 9. Explicit non-goals

- No event-sourcing / full action log.
- No cross-device guest sync (impossible without an account — by design).
- No leaderboards or social features.
- No server-side gameplay validation (client is trusted for own data under RLS; cheating only hurts the cheater's own stats — acceptable for a learning app, documented as a risk).
- No historical backfill: sessions before this feature simply don't exist. `save.bests`/`stats` remain the only pre-feature aggregates.
