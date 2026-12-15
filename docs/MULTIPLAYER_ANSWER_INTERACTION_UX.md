# Multiplayer — Answer Interaction UX

State machine for a single answer submission in `MultiplayerScreen`.
One authoritative state lives in the component (`pendingPick`, `answering`,
`lastPick`, `submittedRef`); there is no parallel state in children.

```text
idle
  │ click option
  ▼
selected + submitting   (synchronous — same frame as the click)
  │ POST submit_answer
  ├──► accepted_correct    → feedback bar → next question (500 ms beat)
  ├──► accepted_incorrect  → feedback bar → next question (500 ms beat)
  ├──► retryable_error     → error shown, same question stays, retry allowed
  └──► rejected/duplicate  → server resync (match_state), no points, no advance
```

## States

### idle

All options enabled, normal hover/focus styles.

### selected / submitting (`pendingPick` set)

Set **synchronously inside `answer()` before the `await`** — React renders
it in the same frame, so the acknowledgement never waits on the network.

- Picked option: accent border + tinted surface (`.mp-option--pending`),
  `aria-pressed=true`, inline "Checking…" label.
- Other options: disabled at reduced opacity (`aria-busy` on the grid).
- A `role="status"` line ("Checking your answer…") announces the pending
  state to screen readers.
- **No correctness is implied.** The pending style is deliberately neutral
  (accent, not green/red).

### accepted (server verdict)

Only after `submit_answer` returns:

- `.mp-feedback` bar: "Correct!" (`.mp-correct`) or "Not quite"
  (`.mp-wrong`) plus the revealed answer label — never color alone, the
  text carries the meaning.
- Score/progress/standings update from the same response payload — no
  waiting for a broadcast echo, a poll, or a second fetch.
- After a 500 ms feedback beat the question advances. On the last question
  `finishedWaiting` shows instead.

### error / rejected

- `pendingPick`/`answering` clear in `finally` — buttons never stay dead.
- Error banner via existing `setError`; the same question remains.
- On any failure the client resyncs via `match_state` so `qIndex` always
  matches server `answered_count` — a stale UI event cannot submit for a
  later question, and the server remains the duplicate/out-of-order gate
  (`submittedRef` + unique `(match, player, question_index)` constraint).

## Double-submission protection

- `submittedRef` blocks re-entry for the duration of one submission.
- All option buttons disable while `pendingPick`/`answering` is set, so
  rapid taps and Enter repeats produce at most one request.
- The server independently rejects duplicates (`409 duplicate`) and
  out-of-order answers (`409 out_of_order`) — the UI guard is UX, not
  security.

## Accessibility

- `aria-pressed` on the selected option; `aria-busy` on the options grid.
- `role="status"` live region for pending and verdict text.
- Focus is not moved during submission; buttons remain in the tab order.
- `prefers-reduced-motion`: no new animations were added; the pending
  state is a static style change, so nothing needs a reduced-motion gate.

## Peer visibility

Standings render `score pts · answered/total` per player, updated by the
server's post-commit `standings` broadcast (poll is fallback only), so
peers see progress even when a player answers incorrectly.
