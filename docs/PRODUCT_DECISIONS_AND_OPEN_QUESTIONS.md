# Product Decisions & Open Questions

- **Date:** 2026-12-15
- **Status:** LIVING TRACKER — update as decisions are made
- **Companion:** `PRODUCT_IMPLEMENTATION_ROADMAP.md`

Labels: **Confirmed** / **Recommended** / **Alternative** / **Decision required** / **Deferred** / **Unknown**

---

## A. Confirmed requirements (from product brief — not open)

| # | Requirement | Status |
|---|---|---|
| A1 | Admin account (`josephlouisedeleon22@gmail.com` / `6cc30ee3-…`) is a full player AND admin — same account, no role switch | Confirmed |
| A2 | Admin Dashboard is a navigation destination, not an identity/role change | Confirmed |
| A3 | Admin entry visible only after trusted role resolution; Edge Function remains authoritative | Confirmed + Verified implemented |
| A4 | Clear "Back to Osup"/return-to-game action | Confirmed (needs UI addition) |
| A5 | Documentation package complete before any implementation | Confirmed (this package) |
| A6 | Static-export compatibility for all future work | Confirmed constraint |

## B. Recommended decisions (evidence-backed defaults)

| # | Decision | Recommendation | Rationale | Alternatives |
|---|---|---|---|---|
| B1 | Admin menu label | `Admin Dashboard` | Unambiguous vs player settings | `Admin` (current — too vague) |
| B2 | Admin return action | `Back to Osup` button in admin screens + existing back arrow | Explicit, matches brief language | Only back arrow (current) |
| B3 | Profile naming | `My Profile` | Distinct from Progress/Admin; matches content | `Account` (current label) |
| B4 | Profile location | Three-dot menu ACCOUNT group + keep Progress→Account path | Discoverable, single destination | Header avatar chip |
| B5 | Multiplayer MVP direction | Private friends room, competitive | Matches brief, smallest realtime surface | Coop/classroom (deferred) |
| B6 | Guest participation | Hybrid: guests with room-scoped display names | Preserves "no account required" contract | Auth-only (rejected) |
| B7 | First multiplayer mode | Speedrun-style race | Only mode mapping cleanly to synchronous independent play | Typer race, coop survival (v1.1) |
| B8 | Max room size | 8 | Free-tier Realtime safe, friends-scale | 4 / 16 |
| B9 | Invite URL | `/?room=<CODE>`, code only — never passcode | Static-export safe, no secrets in links | `/room/<code>` route (unnecessary) |
| B10 | Room/passcode storage | Postgres tables + hash; all writes via `rooms-api` | Mirrors admin-api precedent | Client-writable tables (insecure) |
| B11 | Match authority | Hybrid: server seed + client simulate + server validate | Low latency + bounded cheating | Full server-authoritative (too heavy) |
| B12 | Realtime usage | Private Broadcast + Presence; Postgres Changes not for live events | Ephemeral events shouldn't hit DB | Postgres Changes per answer (costly) |
| B13 | Multiplayer history | `game_sessions` rows, distinct `variant`/`game_mode`, authed only | Reuses admin/history infra | Separate mp history tables (duplicates) |
| B14 | Sync status in profile | Compact status line (idle/syncing/synced/error) | Multiplayer makes sync visibility matter | Keep invisible (status quo) |

## C. Decision required (product owner must choose)

| # | Question | Options | Recommended default | Impact |
|---|---|---|---|---|
| C1 | ~~Profile label~~ **RESOLVED → My Profile** | — | Implemented 2026-12-15: menu item + screen eyebrow/h1 use "My Profile"; Progress card renamed | Menu + screen copy |
| C2 | Win condition for mp race | **RESOLVED → highest score; ties → earlier finish, then name** | Speedrun score already encodes speed+accuracy; deterministic, no extra state |
| C3 | Guest identity & rejoin | **RESOLVED → Supabase Anonymous Auth** on a dedicated mp client | Real JWT (`is_anonymous` auth.users row) → works with `realtime.messages` RLS + `auth.uid()`; survives refresh; upgradeable via `linkIdentity`. sessionStorage token cannot authorize private channels — rejected. Enabled on prod 2026-12-15 via `supabase config push` (30/hr/IP) |
| C4 | Display names | **RESOLVED → user-editable ≤20 chars, room-scoped snapshot** | Per-room names avoid global namespace issues; default from `user_profiles.display_name` → provider name → email prefix → "Player" |
| C5 | Ready-check | **RESOLVED → optional ready flags; host starts with ≥2 members anytime** | Lowest friction; ready still a useful lobby signal |
| C6 | Min players | **RESOLVED → 2** | Solo race is pointless |
| C7 | MP mastery credit | **RESOLVED → count toward mastery** via existing record*Answer path; sessions tagged `game_mode='multiplayer'` | Real practice; tagging keeps solo stats separable |
| C8 | `game_mode` for mp | **RESOLVED → new `'multiplayer'` value** (widen CHECK, extend HistoryGameMode/MODE_LABELS/admin allowlist) | `speedrun`+variant would contaminate speedrun stats — variant already encodes pool origin |
| C9 | Per-answer storage | **RESOLVED → `multiplayer_match_answers` rows** (≤~160/match) | Cheap; gives audit, dedupe, future detail |
| C10 | Host departure | **RESOLVED → promote earliest-joined active member; none left → cancel** | Deterministic, backend-controlled |
| C11 | Reconnect grace | **RESOLVED → 120 s** staleness during `in_progress` → `forfeited` | Doc recommendation |
| C12 | Room expiry | **RESOLVED → waiting/starting idle 2 h; in_progress hard cap 30 min**; lazy sweep inside rooms-api calls | No cron needed on free tier |
| C13 | Result retention | **RESOLVED → keep indefinitely MVP**; purge deferred | Tiny volume; feeds history + admin audit |
| C14 | Profile table | **RESOLVED → `user_profiles` approved** (display_name ≤40, owner RLS, never touches raw_user_meta_data) | Enables editing + mp default names |
| C15 | Sync error surfacing | **RESOLVED → status line + manual Retry** (Phase B) | Same sync engine, no duplicate mechanism |

## D. Deferred (explicitly out of MVP)

| Item | Why deferred |
|---|---|
| Chat/emotes in rooms | Moderation burden; no requirement yet |
| Spectator mode | Extra presence/state complexity |
| Teams/co-op survival | Needs new engine semantics |
| Classroom/educator features | Separate product surface |
| Avatar uploads/custom avatars | Asset pipeline absent |
| Role switching / impersonation | Conflicts with audit model; no requirement |
| Admin write operations | admin-api intentionally read-only |
| Learn-session history (v1.1 per earlier decision) | Already decided — keep deferred |
| Mobile app / native | Web-only product |

## E. Unknown / needs verification during implementation

| # | Item | How to resolve |
|---|---|---|
| U1 | `game_sessions.game_mode`/`status` CHECK constraints exact enums | Read migration `0001_constraints_fks_rls.sql` before schema work |
| U2 | ~~Realtime private-channel RLS~~ **RESOLVED by spike (2026-12-15)** | Private join w/o policy → CHANNEL_ERROR Unauthorized (enforced); public broadcast+presence work. See tech-arch §6 |
| U3 | ~~`buildQuestions` determinism~~ **RESOLVED** | Accepts `random: () => number`; seeded PRNG (mulberry32+FNV-1a) → identical sequences. See `src/game/mpQuestions.ts` + parity test |
| U4 | Free-tier Realtime limits | Room cap 8 bounds usage; documented as launch-check item (not blocking) |
| U5 | Whether `admin-api` needs redeploy for mp mode filter | Yes if GAME_MODES allowlist unchanged — plan in Phase 7 |
| U6 | `orderRecallPool` pre-existing bug (Open Questions §C.23) | Separate fix; unrelated but flagged |

## F. External/manual dependencies (carried forward)

| # | Item | Owner | Status |
|---|---|---|---|
| F1 | Google OAuth consent + credentials in Supabase | User | Pending (mocked E2E only so far) |
| F2 | Supabase redirect URL allowlist incl. `?room` handling review | User | Pending |
| F3 | `NEXT_PUBLIC_SITE_URL` in Vercel prod env | User | Set per progress log; confirm |
| F4 | Production migration approvals (mp tables when built) | User | Future |
| F5 | Supabase free-tier pause behavior for Realtime | User/ops | Known constraint |

## G. Decision log

| Date | Decision | By |
|---|---|---|
| 2026-12-16 | v1.1: Yōon added as 4th kana category (36 combos/script, canonical gojuon-derived set); gojuon `kanaRows` optional refinement; kanji Type Romaji = Any Valid Reading only (Mode B contextual deferred — no per-kanji reading alignment in data); mixed hira+kata pool deferred (single-DeckId architecture); typed mistakes practice via existing solo typer engine | Implementation task |
| 2026-12-15 | Documentation package created; no implementation authorized | This task |
| 2026-12-15 | Phase 0–2 implemented: admin=player navigation, grouped menu, My Profile, sync status; Realtime spike done — private channels enforced, public work | Implementation task |
| 2026-12-15 | C2–C15 resolved; anonymous auth enabled on prod for mp guests; `user_profiles` + multiplayer schema approved | Implementation task |
| 2026-12-14 | Auth = Google + email OTP, guest-first, account-scoped storage (Decisions F/G/H) | Prior task |
| 2026-12-14 | Admin = UUID-backed `admin_users` + `admin-api` Edge Function, read-only | Prior task |
