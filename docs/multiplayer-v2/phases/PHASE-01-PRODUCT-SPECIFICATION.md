# PHASE 01 — PRODUCT SPECIFICATION AND DECISIONS

**Status:** VERIFIED LOCALLY (decisions recorded; Q1/Q3 resolved via live schema)

## Objective

Lock user-facing behavior before implementation.

## Action vocabulary (fixed for v2)

| Action | Meaning | System effect |
|---|---|---|
| Finish Game | completed all questions | `match_players.status='finished'`, official rank eligible |
| Surrender | voluntary stop, confirmed | `status='surrendered'`, terminal, score preserved, no rank |
| Disconnect | lost connection | derived room-member state; 120 s grace; may forfeit |
| Forfeit | grace expired / host-end non-finish | `status='forfeited'`, no official rank |
| Leave Room | exit room entirely | `room_players.status='left'` |
| Host End Match | host ends for everyone | finalize; non-finishers → forfeited |
| Rematch | host/member starts new match in room | room → waiting; new match row |

These are never interchangeable in UI copy or data.

## Locked decisions (see PRODUCT_DECISIONS.md)

- D1 surrender semantics; D2 disconnect≠surrender; D3 finishers-only official
  ranks + DNF section; D4 stats continuity (verify before finalize);
  D5 host powers unchanged; D6 room membership survives surrender;
  D7 action name `surrender_match`.

## Edge cases to honor in later phases

- Surrender after finishing → rejected (`not_active`).
- Surrender after match completion → `match_over`.
- All players surrender → match completes with **No Winner**.
- One finisher + rest DNF → finisher is winner (rank 1).
- Host surrenders mid-match → remains host; may still end match or leave.
- Surrendered player rejoins room / next rematch normally.

## Acceptance criteria

- [x] Action vocabulary defined.
- [x] Decisions recorded with rationale.
- [ ] Open questions Q1–Q4 resolved during Phase 02 implementation.
