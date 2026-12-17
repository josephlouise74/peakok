# PRODUCT_DECISIONS — Multiplayer v2

Each entry: decision, rationale, status. Superseded decisions are kept with
"Previous → New" per the documentation rules.

## D1 — Surrender is a first-class terminal match state — ACCEPTED (2026-12-16)

Players may voluntarily end their participation mid-match. Surrender is:

- Available only while the match is `in_progress` and the player's
  `multiplayer_match_players.status = 'active'`.
- Requires explicit UI confirmation.
- Terminal for that match: preserves `score`, `correct_count`,
  `answered_count`, `answer_text` history, and elapsed progress; rejects all
  further answer submissions.
- Does **not** remove room membership, does not end other players' games,
  cannot be undone, and does not transfer host role if the host surrenders.
- Rendered as a read-only spectator/standings view plus a "surrendered"
  outcome in results.

Rationale: today the only early-exit path (`finish_match`) records the player
as `finished` with an official rank — surrendering currently *improves* a
player's recorded result. That is unfair to finishers and corrupts stats.

## D2 — Disconnection stays distinct from surrender — ACCEPTED

- `disconnected` remains a derived room-member condition (120 s
  `DISCONNECT_GRACE_MS` on `last_seen_at`), not a match-player status.
- Reconnect within grace resumes play; past grace the existing forfeiture
  semantics apply. Surrender never results from a network drop.
- Temporary slowness must not classify a player as surrendered — only an
  explicit confirmed action does.

## D3 — Finishers vs. DNF in results — ACCEPTED

- Official placements (`rank`) are computed **only among players who reached
  `finished`** (completed all questions or the existing finish path).
- `surrendered` and `forfeited` players appear in a separate **Did Not
  Finish** section with preserved score/progress and the actual reason —
  never sorted as an official ranking, never given podium/win credit.
- All-surrender match → **No Winner**. One finisher + all others DNF → that
  finisher is the winner.
- Existing tie-break among finishers preserved: score desc → earlier
  `finished_at` → `display_name` (matches `finalizeMatch` today).

**Previous → New:** v1 ranked every `match_players` row including
active→forfeited. v2 restricts official ranks to finishers; DNF rows keep
`rank = null` (or a non-competitive marker — final representation decided in
Phase 02 migration; prefer `rank null` + `status` as the source of truth).

## D4 — Statistics continuity — ACCEPTED (pending verification)

- Surrendered participants must not count as wins/podiums.
- Whether surrendered players count toward `matches`/participation totals:
  **default = preserve existing definitions** (they played; they just didn't
  finish). Verify `my_stats` SQL in Phase 02 before finalizing; do not
  silently rewrite historical metric definitions.
- Old matches keep their existing ranks/statuses — migration must be
  backward-compatible (no rewriting of historical rows).

## D5 — Host powers unchanged — ACCEPTED

- Host surrender does not transfer ownership; host departure sweep unchanged.
- Host `end_match` (force) remains a separate action; its outcome marks
  non-finished players per existing finalize semantics (active→forfeited)
  unless Phase 02 refines the label to a distinct "ended early" reason.

## D6 — Room membership survives surrender — ACCEPTED

Surrendered players remain room members, can watch standings read-only, can
leave the room, and can join subsequent rematches. Surrender is scoped to one
match (`match_players.status`), never to `room_players`.

## D7 — Action naming — ACCEPTED

New `rooms-api` action `surrender_match` (matches snake_case action style).
No parallel API; implemented inside `rooms-api` with the same auth/membership
patterns as `finish_match`.

## Open questions (resolve during phases)

- ~~Q1: `multiplayer_match_players.status` CHECK~~ — **RESOLVED 2026-12-16**:
  live CHECK allows `('active','finished','forfeited')`; migration extends it
  with `'surrendered'`. Room-player CHECK already includes `disconnected`.
- Q2: Should host-force-end mark remaining actives `forfeited` (current) or a
  new `ended_early`-style reason? Lean: keep `forfeited`, surface "Match ended
  early by host" in UI via match/room context.
- ~~Q3: Do forfeited players keep `game_sessions` rows?~~ — **RESOLVED**:
  keep them (history preservation); DNF rows get `rank=null` in
  config/result. Stats automatically exclude null ranks from wins/podiums.
- Q4: Mid-match `forfeited` marking for match players past disconnect grace —
  currently only derived at finalize. Decide whether surrender RPC/finalize
  should also stamp forfeits eagerly for clearer live standings.
