# Multiplayer — Testing & Anti-Cheat

How multiplayer correctness and cheat-resistance are verified, what the server
actually guarantees, and what remains technically unavoidable.

Related: `MULTIPLAYER_UX_AND_SECURITY_AUDIT.md`,
`MULTIPLAYER_DATA_MODEL_AND_SECURITY.md`,
`MULTIPLAYER_HOME_ENTRY_AND_VISIBILITY.md`.

---

## 1. Test layers

| Layer                  | Where                                                     | What it proves                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ---------------------- | --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit (Vitest)          | `src/game/mpQuestions.test.ts`                            | Seeded determinism, sanitized-payload stripping (`toMpPublicQuestion` removes `answerIndex`/`answerLabel`/`accepted`/`revealKana`/`freeTextAccepted`), `resolveMatchQuestions` prefers server questions and falls back to legacy seed rebuild.                                                                                                                                                                                                                        |
| E2E workflow           | `tests/multiplayer.spec.ts` → "multiplayer workflow"      | Two **independent browser contexts** (own storage, own anonymous Supabase identity) against the **real backend**: invite deep link → room preview → join → lobby → start → both clients answer the same canonical sequence → results over private Realtime. Skips cleanly when Supabase env is absent.                                                                                                                                                                |
| E2E security matrix    | `tests/multiplayer.spec.ts` → "rooms-api security matrix" | Node-side `rooms-api` calls with disposable anonymous rooms: unauthenticated/invalid-token rejection, wrong passcode, capacity overflow, non-member `room_state`/`submit_answer`, non-host `start_match`, answer-leak scan on the questions payload, forged `isCorrect`/`responseMs`, out-of-order (409 `out_of_order`), duplicate (409), post-completion (409), and a verdict cross-check against the locally rebuilt canonical key when the compat seed is exposed. |
| E2E registered account | `tests/multiplayer.spec.ts` → "registered test account"   | Dedicated email+password user (`MP_E2E_EMAIL`/`MP_E2E_PASSWORD` in `.env.local`, dotenvx-encrypted) joins via room code, plays a full 10-question match to completion, and is verified to receive a `game_sessions` history row (`game_mode='multiplayer'`, `result.kind='multiplayer'`, rank) — proving account ownership/history linking end to end.                                                                                                                |
| Live smoke             | manual `rooms-api` calls during development               | Same matrix run ad-hoc against prod with disposable rooms; all disposable rooms cleaned up.                                                                                                                                                                                                                                                                                                                                                                           |
| Visual acceptance      | Playwright MCP walkthrough                                | Lobby 3-card row, multiplayer home, create form, room lobby, join/preview/error/deep-link states at 390px and 1280px, dark theme, zero horizontal overflow. Match/results screens exercised by the two-context E2E (single-browser MCP cannot host two anonymous identities).                                                                                                                                                                                         |

Run everything:

```bash
npm run verify                                   # lint + typecheck + vitest
npm run build                                    # static export → out/
npx playwright test --project=chromium --workers=2   # incl. tests/multiplayer.spec.ts
```

`tests/multiplayer.spec.ts` requires `NEXT_PUBLIC_SUPABASE_URL` +
`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (already in `.env.local`); without them
all tests `skip`, they do not fake-pass. The account test additionally needs
`MP_E2E_EMAIL`/`MP_E2E_PASSWORD`.

### Environment limitation (honest)

There is **no staging Supabase project**: the org is at the free-tier limit of
2 active projects and the machine has no Docker for `supabase start`. MCP
`create_project` confirmed the limit. Tests therefore run against the
production project with strict isolation instead:

- Every room is disposable and unique per run; `cleanup()` calls `leave_room`
  (host leave cancels the room) in `finally` blocks; rooms also carry server-side
  expiry.
- Anonymous identities are throwaway; the only persistent identity is the
  dedicated test account `pekok-mp-e2e@pekok-nihongo.dev`, which owns nothing
  but its own test `game_sessions`/`user_profiles` rows.
- To move off prod later: create a staging project (needs Pro or a freed slot),
  apply `drizzle/migrations/*`, deploy `rooms-api`/`admin-api`, and point the
  spec at it via the `NEXT_PUBLIC_SUPABASE_*` env vars — no spec changes needed.

The spec loads env via `@dotenvx/dotenvx` (not plain `dotenv`) so encrypted
`.env.local` values like `MP_E2E_PASSWORD` decrypt correctly.

---

## 2. Server-authoritative answer validation

`rooms-api` (`supabase/functions/rooms-api/index.ts`) bundles the canonical
question engine (`mp-engine.js`, esbuild bundle of `src/game/mpQuestions.ts`)
and regenerates the answer key server-side at `start_match`, storing it in
`multiplayer_matches.answer_key` (migration `0005`).

`submit_answer` therefore:

- ignores any client-sent `isCorrect`, score, rank, counts, or elapsed time;
- enforces sequential order per player (`answered_count` must equal
  `questionIndex`) — future questions → `409 out_of_order`, replays → `409`;
- rejects submissions after match completion / past deadline;
- requires room membership (non-member → 403/404);
- applies a `MIN_SCORE_MS = 250` scoring floor so inhumanly fast answers earn
  no speed bonus;
- computes score/correct/standings/rank server-side and returns the verdict
  (`isCorrect`, `answerLabel`) plus updated standings.

## 3. Question & answer secrecy

At `start_match` the server stores the full question set in
`multiplayer_matches.questions` (migration `0006`) and serves clients only
`publicQuestion()` payloads — prompt, options, public ids. `answerIndex`,
`answerLabel`, `accepted`, `revealKana`, `freeTextAccepted` are stripped before
anything leaves the function (verified by test + live payload scan).

`match.seed` is the **secret** engine seed and is withheld (`seed: null`) on
all match payloads for matches that have stored questions. `rooms.seed` /
`publicRoom.seed` carries an unrelated cosmetic `publicSeed` for compatibility.

### Deploy ordering (important)

The currently deployed `rooms-api` is the **compat build**: it still returns
`seed` alongside `questions` so the currently-live client (which rebuilds
questions from the seed) keeps working. The strict build in the repo sends
`seed: null`. Deploy order at release:

1. Ship the site (new client prefers `questions`, tolerates `seed: null`).
2. Then `supabase functions deploy rooms-api`.

Deploying the strict function first would break the old client (it ignores
`questions` and would have no seed). Old matches created before migration
0006 have `questions = null` and still fall back to seed on both sides.

## 4. Attack classes tested

| Attack                                    | Result                                                                |
| ----------------------------------------- | --------------------------------------------------------------------- |
| No/invalid JWT                            | 401/403                                                               |
| Non-member reads room/match state         | 403                                                                   |
| Non-member submits answers                | 403/404                                                               |
| Wrong room passcode                       | rejected; correct passcode joins                                      |
| Room over capacity                        | rejected (atomic check)                                               |
| Guest (non-host) starts match             | 403                                                                   |
| Client forges `isCorrect: true`           | ignored — server verdict returned                                     |
| Client forges `responseMs: 1`             | scoring floor caps delta at 148 pts                                   |
| Skip ahead (`questionIndex` 5 while at 0) | 409 `out_of_order`                                                    |
| Replay same question                      | 409                                                                   |
| Submit after match end                    | 409                                                                   |
| Questions payload leaks answers           | scan asserts no answer fields                                         |
| Server verdict vs local canonical rebuild | matches exactly (wrong pick → `isCorrect:false`, right pick → `true`) |

Passcode brute-force is throttled by `multiplayer_rate_limits`; room codes are
8-char from an unambiguous alphabet and preview attempts are rate-limited.

## 5. Residual risks (honest limits)

Server validation removes **client-side trust**; it cannot make a browser game
uncheatable:

- A modified client can still auto-answer fast (bots) — mitigated only by the
  250 ms floor and per-player sequencing, not eliminated.
- Players can see the visible question and use external helpers — unavoidable.
- Network latency differs per player; `responseMs` is client-reported but only
  affects the speed bonus, never correctness.
- During the compat window (until the strict function deploys) the seed is
  still transmitted, so a determined attacker can rebuild the answer key
  client-side — answers are still validated server-side, so forging `isCorrect`
  gains nothing; only _advance knowledge_ of future answers is possible.
- Guests are anonymous identities: a user can create many guest accounts
  (rate-limited per IP by Supabase anonymous auth, 30/hr).

## 6. Reconnection & lifecycle coverage

- Client restores room + match state via `room_state` on reload/reconnect
  (verified manually in the MCP walkthrough: reload inside a room returned to
  the correct lobby state; `?room=` deep links rejoin or show preview).
- Stale Realtime events cannot overwrite newer state: `standings`/`match_end`
  broadcasts carry a server `t` timestamp and are dropped when older than the
  last applied one; `room_state` poll remains the reconciliation path.
- Host departure: server-side sweep + grace handles empty-host rooms; leaving
  as host cancels the room (observed: preview showed `cancelled`).
- Room expiry/invalid codes surface inline preview errors — verified.
