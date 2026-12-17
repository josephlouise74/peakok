# PHASE 06 — SURVIVAL CHALLENGE SPECIFICATION

**Status:** SPECIFICATION COMPLETE — IMPLEMENTATION DEFERRED (doc-only phase;
no gameplay code authorized or written)

This document specifies a future **Multiplayer Survival** mode. It is written
against the verified v2 architecture (Phases 00–05, 07) and the existing solo
Survival implementation. Nothing here is committed scope — items under
"Open decisions" require product sign-off before any implementation phase.

---

## 1. Gameplay concept

Elimination-style competitive Japanese learning inside the existing room /
match lifecycle. Every player starts with a configurable number of lives
(default proposal: **3**, matching solo `SURVIVAL_MAX_LIVES`). An incorrect
answer costs one life; at zero lives the player is **eliminated** — terminal
for the match, score and answers preserved, read-only spectator view while
survivors continue.

All players receive the **same fixed question sequence** generated
server-side at `start_match` (identical mechanism to Speedrun/Type Romaji).
Players answer independently at their own pace — no shared clock, no
elimination-order advantage beyond who runs out of lives first.

**Player objective:** survive the full sequence with lives remaining and
finish with the highest score. Last player standing is not an instant-win
condition (see §4) — the match always runs its full course for whoever is
still alive, preserving score-based ranking.

**Match lifecycle:** identical to v2 — room lobby → readiness → countdown →
active play → per-player terminal states → finalize → results → optional
rematch. Survival adds one new match-player status (`eliminated`) and one new
settings field (`lives`); it does not add room types, spectate rooms, or a
second lifecycle.

## 2. Rules (proposed — see §9 for what needs sign-off)

- **Lives:** host-configurable per room, integer 1–5, default 3. Stored in
  room settings, snapshotted per match. (Solo offers 1/3/5; MP proposes the
  full 1–5 range — open decision D-S6.)
- **Sequence:** fixed `questionCount` (existing 10/20 options) shared by all
  players. No endless dealing, no ramp — the solo ramp/difficulty-progression
  features are out of scope for v1 (open decision D-S7).
- **Wrong answer:** costs one life **and the question still advances** —
  identical to solo survival (`commitAnswerState` decrements lives and moves
  on) and to speedrun's advance-on-answer contract. No repeat-until-correct.
- **Timeout:** no per-question timer in v1. Solo's optional 10s/5s deadline is
  client-side only; MP has no server-side question deadline today, and adding
  one is a larger contract change (open decision D-S8, recommend defer).
- **Scoring:** reuse `survivalPoints(combo)` — 100 × min(3, 1 + 0.1·combo),
  combo = consecutive correct answers, resets on any miss. Rationale: it is
  survival's existing identity, deterministic, and computable server-side
  from a streak counter. Speedrun's time-decay scoring is _not_ used —
  survival rewards consistency, not speed (open decision D-S5, recommend
  adopt).
- **Combo tracking:** server-authoritative `combo_streak` column on
  `multiplayer_match_players`, incremented on correct / reset on miss inside
  the same locked RPC transaction that applies the answer. Never client-supplied.
- **Elimination:** `lives_remaining` reaches 0 → status `eliminated`,
  `eliminated_at` stamped, inside the answer RPC (atomic with the answer
  commit — same row-lock serialization as surrender).
- **Finishing:** answering all `questionCount` questions while alive →
  `finished` (existing semantics, unchanged).
- **Match end:** `finalizeMatch` triggers exactly as today — when every
  match-player row is terminal. Eliminated players are already terminal, so
  survivors simply keep playing until they finish or are eliminated. **No
  last-man-standing early end** in v1 (open decision D-S4, recommend defer —
  it would require a new finalize trigger and complicates ranking).
- **Rematch:** unchanged — `handleRematch` already resets members and creates
  a fresh match row; survival settings carry over like any other mode.

## 3. State machine

```mermaid
stateDiagram-v2
  [*] --> active : match start (lives = N, combo = 0)
  active --> active : correct (score+, combo+1)
  active --> active : incorrect (lives-1, combo=0, advance)
  active --> eliminated : lives_remaining = 0
  active --> finished : answered all questions while alive
  active --> surrendered : explicit surrender (Phase 02)
  active --> forfeited : disconnect grace / host force-end
  eliminated --> [*]
  finished --> [*]
  surrendered --> [*]
  forfeited --> [*]
```

`eliminated` is terminal like the others: the answer RPCs must reject
submissions from it (extend the existing terminal-status guard), the client
`answer()` guard must include it, and the UI renders the read-only
spectator state (same pattern as the surrendered panel).

## 4. Scoring, streaks, and ranking

| Outcome       | Rank eligible?   | Ordering                                                       |
| ------------- | ---------------- | -------------------------------------------------------------- |
| `finished`    | yes              | score desc → earlier `finished_at` → name (unchanged v2 rules) |
| `eliminated`  | **proposed yes** | always below finishers; score desc → `eliminated_at` → name    |
| `surrendered` | no (`rank=null`) | DNF list, unchanged                                            |
| `forfeited`   | no (`rank=null`) | DNF list, unchanged                                            |

Rationale for ranking eliminated players (open decision **D-S1** — the one
that most needs sign-off): elimination is _forced by gameplay_, not
voluntary abandonment, so treating it like surrender would mislabel a player
who survived 40 questions and ran out of lives on question 41. Recommended
rule: `finished` and `eliminated` both receive official ranks; eliminated
always sort below finishers regardless of score (a player who never finished
the sequence cannot outrank one who did). All-eliminated matches therefore
still produce a winner (top eliminated by score) — consistent with "the game
chose your fate," unlike all-surrendered which yields No Winner.

Alternative considered and _not_ recommended: `rank=null` for eliminated
(treats them as DNF). Rejected because survival's entire point is that
elimination order _is_ the competitive result; null ranks would make
standings/history unable to express "3rd place, eliminated on Q37."

Stats impact (`my_stats` wins/podiums derive from `rank`): eliminated players
with ranks would count toward wins/podiums — verify this is desirable before
adopting D-S1 as written (sub-decision: count only `finished` ranks toward
"wins," or all ranks — recommend counting all official ranks, since an
eliminated #1 in an all-eliminated match is a legitimate win).

## 5. Multiplayer synchronization & server authority

Everything competitive stays server-side, exactly as v2:

- **Question sequence:** `buildMpQuestions(deckId, engineSeed, questionCount,
content)` — the survival mode reuses the speedrun question builder
  verbatim (same MC payload, same sanitized `MpPublicQuestion` shape). No
  new engine branch needed for questions; only the _answer evaluation_
  branch differs.
- **Lives & combo:** `multiplayer_match_players` gains `lives_remaining
integer not null` and `combo_streak integer not null default 0`, plus
  `eliminated_at timestamptz`. Initialized at match-player insert from the
  match's `settings_snapshot.lives`.
- **Answer path:** `submit_mp_answer` / `submit_mp_typed_answer` gain a
  survival branch inside the existing `FOR UPDATE` row lock: on incorrect →
  `lives_remaining - 1`, `combo_streak = 0`; on correct →
  `score += survivalPoints(combo_streak)`, `combo_streak + 1`; if
  `lives_remaining` hits 0 → `status='eliminated'`, `eliminated_at=now()`.
  All in one transaction — no partial life/combo/score commits.
- **Out-of-order/replay/terminal guards:** unchanged; `eliminated` joins the
  terminal set.
- **Finalize:** pass-1 forfeit of `active` rows unchanged; pass-2 ranking
  extended per §4. `eliminated` rows are never touched by pass-1 (they're
  already terminal) — a stale finalize cannot resurrect them.
- **Broadcasts/polling:** standings payload carries `livesRemaining`,
  `comboStreak`, and the new status; existing `standings`/`match_end`
  broadcasts and the 30s/5s adaptive poll carry it with no protocol change.
- **Reconnect:** lives/combo/score live in the DB row — refresh, disconnect,
  and reconnect preserve them exactly. This is the key reason lives must be
  server-side, never client state.

## 6. Lifecycle interactions

- **Surrender:** unchanged (Phase 02). A surrendered player is distinct from
  an eliminated one — voluntary vs forced. Surrender during survival works
  identically; the RPC already handles terminal transition + finalize check.
- **Disconnect:** unchanged. Grace period (`DISCONNECT_GRACE_MS`) applies to
  room membership; past grace the match-player row goes `forfeited` at
  finalize — _not_ `eliminated` (elimination only ever comes from losing
  lives). A disconnected survival player keeps their lives while grace lasts.
- **Host end match:** unchanged (`finish_match force:true`); everyone still
  `active` → `forfeited`, finished/eliminated keep their recorded outcomes.
- **Rematch:** unchanged; `settings_snapshot.lives` is per-match, so changing
  lives between matches is safe and history stays isolated.
- **Room history / match detail:** survival matches appear like any other;
  `settings_snapshot.mode='survival'` + `lives` render in the overview.

## 7. Results, history, and learning review

- **Results header** (`matchOutcome`): survival-aware titles — e.g. `1st
Place` for the top finisher as today; consider `Eliminated #k` phrasing in
  the overview Placement row via `dnfReason`-style labeling
  (`dnfReason("eliminated") → "Eliminated"`). No new outcome enum required
  if ranks are assigned per §4.
- **Overview:** add `Lives` (configured) and, for eliminated players, lives
  remaining = 0 + `eliminated_at`-derived "survived through Qn" if cheap —
  optional; never fabricate (same rule as Phase 04 performance section).
- **Standings:** finishers list gains an "eliminated" badge or the DNF
  section gains an "Eliminated" reason group _if_ D-S1 resolves to
  rank=null; if eliminated are ranked, they simply appear in the finishers
  list with an `Eliminated` tag.
- **Learning review:** unchanged — `multiplayer_match_answers` already stores
  every pick; survival misses are just incorrect answers. Practice CTAs work
  as-is.
- **History:** `game_sessions` rows written by `finalizeMatch` need
  `config.lives` passthrough (already spreads `settings_snapshot`) and the
  `variant`/`game_mode` stays `multiplayer`; solo-style aggregation treats it
  like any mp match — verify `history.ts` doesn't mislabel mode (it keys off
  `game_mode`, not mp `settings.mode` — safe).
- **Stats:** see §4 sub-decision on whether eliminated ranks count as wins.

## 8. Edge cases, abuse, accessibility, mobile

- **Abuse:** lives/combo/score are server columns mutated only inside the
  locked RPC — a modified client cannot forge lives, un-eliminate, or
  double-credit (same guarantees as Phase 02 answer/surrender serialization).
  `responseMs` is still recorded but unused by survival scoring.
- **Edge cases:** player eliminated on the last question (still counts as
  answered — `answered_count` includes the fatal answer); all players
  eliminated before sequence end (match finalizes on last elimination —
  everyone terminal); one player finishes while others still alive (they
  keep playing alone — no early end, D-S4); surrender + elimination race
  (row lock serializes; first terminal transition wins, loser sees
  terminal-state rejection).
- **Accessibility:** lives rendered as text (`3 lives` / `♥♥♡` with
  `aria-label`) not color-only; elimination state announced via the existing
  `role="status"` feedback region; spectate panel reuses the surrendered
  read-only pattern (focusable standings, no dead inputs).
- **Mobile:** lives pips in the existing HUD row may crowd small screens —
  propose collapsing lives into the score cluster or a compact `♥3` glyph
  with the standings detail carrying exact counts. Countdown/feedback/
  standings-collapse patterns from Phase 03 apply unchanged.

## 9. Open decisions (NOT approved — need product sign-off)

| ID    | Question                                                          | Recommendation                                                                                                                        |
| ----- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| D-S1  | Do `eliminated` players receive official ranks (below finishers)? | **Yes** — elimination is a competitive outcome, not abandonment. Sub-decision: whether eliminated #1 counts as a "win" in `my_stats`. |
| D-S4  | Last-player-standing early match end?                             | **No for v1** — keeps finalize/ranking identical to v2; revisit if matches feel long.                                                 |
| D-S5  | Scoring: `survivalPoints(combo)` vs `speedrunPoints(responseMs)`? | **survivalPoints** — mode identity, already implemented, server-trivial.                                                              |
| D-S6  | Lives range: 1/3/5 (solo parity) vs 1–5?                          | 1–5 host-configurable; UI can preset 1/3/5.                                                                                           |
| D-S7  | Ramp/difficulty progression and endless dealing?                  | **No** — fixed sequence only; solo ramp has no MP analog.                                                                             |
| D-S8  | Per-question timer (solo's 10s/5s)?                               | **Defer** — needs server-side question deadlines; separate contract change.                                                           |
| D-S9  | Type Romaji survival variant (`typeRomaji`+lives)?                | **Defer** — typed RPC would need the same lives branch; ship MC survival first.                                                       |
| D-S10 | `questionCount` for survival: same 10/20 or larger pools (30/50)? | Start with existing counts; larger counts are a UI/validation change only.                                                            |

## 10. Data / API requirements

**Migration (new, unapplied until authorized):**

- `multiplayer_match_players_status_check` += `'eliminated'` (alongside
  Phase 02's `'surrendered'` — same migration can carry both if timed right,
  or a follow-up migration).
- Columns: `lives_remaining int not null`, `combo_streak int not null
default 0`, `eliminated_at timestamptz`.
- `CREATE OR REPLACE` both answer RPCs with the survival branch (bodies grow
  but keep the `FOR UPDATE` lock and terminal guards).

**`rooms-api`:**

- `MP_PLAY_MODES`/`isMpPlayMode`/`MP_MODE_LABELS` += `"survival"`.
- `validateRoomSettings`: accept `lives` (int 1–5, default 3) only when
  `mode==='survival'`; reject otherwise. `mpEffectiveCount` unchanged
  (survival uses the speedrun pool path).
- `start_match`: initialize `lives_remaining`/`combo_streak` per player from
  `settings_snapshot.lives`; question build uses the speedrun branch.
- `matchInfoFor`/standings/`match_state`: serialize `livesRemaining`,
  `comboStreak`, `eliminatedAt` (additive fields).
- `finalizeMatch` pass-2: ranking extension per D-S1.
- `handleMyStats`/history writers: verify rank semantics (D-S1 sub-decision).

**Client (`src/game`, `src/components/multiplayer`):**

- `mpQuestions.ts`: mode union + label + `mpDeckSupportsTypeRomaji`-style
  guard (survival supports all decks incl. vocab? — open micro-decision;
  recommend all decks since questions are deck-agnostic MC).
- `MpConfigFields`: mode option + lives selector (visible only in survival).
- `mpApi.ts` types: `MpMatchPlayer.livesRemaining/comboStreak/eliminatedAt`.
- `MultiplayerScreen`: HUD lives display, `eliminated` in answer-guard +
  terminal checks, spectate panel (share surrendered's), standings labels,
  countdown/results integration.
- `MpMatchResults`/`MpLiveStandings`/`MpHistoryScreen`: eliminated labels,
  lives in overview, history detail parity.

**Compatibility:** fully additive — old clients ignore unknown mode? No:
`isMpPlayMode` rejects unknown modes, so a stale client _cannot join_ a
survival room's match (fails safe at settings validation / question resolve).
Deploy order recommendation: backend first (mode accepted), then frontend —
same pattern as typeRomaji.

## 11. Estimated effort & risks

Medium. Question generation, lifecycle, results, history, and review are
~all reuse. The real work is: one migration (status + 3 columns + 2 RPC
rewrites), a scoring/lives branch in two RPCs, finalize ranking extension,
and HUD/spectate/results UI. Biggest risks:

1. **Finalize divergence** — survival's "eliminated is terminal but ranked"
   must not leak into speedrun/typeRomaji paths; keep the branch strictly
   mode-gated inside the RPCs.
2. **Combo/streak correctness** — streak must reset on miss _and_ on
   surrender-adjacent edge cases; test matrix needed (correct→miss→correct
   sequences, last-question elimination).
3. **Deploy ordering** — backend-before-frontend; mixed-version rooms must
   fail safe (they do, via mode validation).

## 12. Acceptance for this phase

- [x] Concept, lifecycle, rules, state machine, scoring/ranking, sync model,
      lifecycle interactions, results/history integration, edge cases,
      abuse/a11y/mobile, data/API requirements, compatibility.
- [x] Open decisions explicitly separated from recommendations (§9).
- [x] Honest feasibility: reuses ~80% of existing architecture; the new
      surface is one migration + RPC branches + UI states.
- [ ] IMPLEMENTATION_STATUS keeps Survival as spec-only / not implemented.
