# My Profile & Three-Dot Menu UX Specification

- **Date:** 2026-12-15
- **Status:** IMPLEMENTED 2026-12-15 (Phase 2) — see `IMPLEMENTATION_PROGRESS.md`
- **Depends on:** `PRODUCT_DISCOVERY_AND_CURRENT_STATE.md`, `ADMIN_AND_PLAYER_EXPERIENCE_SPEC.md`

---

## 1. Current state — Verified

- The account experience is the `account` screen (`src/components/AccountScreen.tsx`): hero ("Account" / email or "Playing as guest"), an `account-card` with email + session/streak stats, Sign in/out buttons, "Admin dashboard" button (admins only), "Back to lobby".
- Reachable **only** via Progress screen → Account button (`ProgressScreen.tsx:110`). **No menu entry exists.**
- The three-dot menu (`TopBarMenu`) currently contains: Sound toggle, Progress, Admin (admins), References group (3 chart links), Theme segmented control.
- Auth state available to UI: `useAuthUser()` → `{user, client, configured, loading}`; `useIsAdmin()` → `boolean | null`.

## 2. Do we need "My Profile"? — Recommendation

**Recommended: yes — rename/reposition the existing `account` screen as "My Profile" and give it a first-class menu entry.** Rationale:

- Guests and signed-in users both need a discoverable place for identity + sign-in; today it is buried two taps deep (menu → Progress → Account).
- The screen already exists and works — this is a **navigation/labeling change, not a new screen**.
- "My Profile" is distinct from "Progress" (learning data) and "Admin Dashboard" (management). Keeping them separate matches the Admin spec's separation requirement.

**Alternative considered:** avatar chip in the TopBar header. Rejected for v1 — adds persistent chrome to every screen including gameplay HUD rows, and duplicates the menu's job. Revisit if profile needs become frequent.

**Alternative considered:** keep name "Account". Rejected — "Account" reads as settings/billing; "My Profile" reads as *who am I + my stuff*, matching its actual content (identity, sign-in, sync status).

**Decision required:** final label — `My Profile` (recommended) vs `Account`. Default: **My Profile**.

## 3. Proposed three-dot menu structure

Evaluated against the real menu: currently 7 interactive elements + 3 links + 3 theme buttons; adding 1–2 items stays within comfortable mobile menu height. Grouping matches the existing "References" label pattern.

### Authenticated admin

```
┌─────────────────────────────┐
│ ACCOUNT                     │
│  👤  My Profile             │
│  📊  Progress               │
│  🛡  Admin Dashboard        │
│ ─────────────────────────── │
│ PREFERENCES                 │
│  🔊  Sound on               │
│  🎨  Light Dark System      │
│ ─────────────────────────── │
│ REFERENCES                  │
│  Hiragana chart             │
│  Katakana chart             │
│  JLPT N5 kanji list         │
└─────────────────────────────┘
```

### Authenticated normal user

Same minus `Admin Dashboard`.

### Guest

```
ACCOUNT
  👤  My Profile        (guest variant — sign-in CTA inside)
  📊  Progress
 ─────────────
PREFERENCES / REFERENCES (same)
```

### Auth initializing (`authLoading`)

Menu may render normally; `My Profile` and `Admin Dashboard` items are **hidden until auth resolves** (same rule as today for Admin — no flicker, no premature admin affordance). Sound/theme/references are unaffected.

**Ordering rationale (Recommended):** account items first because they are identity/navigation; preferences next because they are session toggles; references last (external links). Sound moves under PREFERENCES with theme — it is a preference, not navigation.

## 4. My Profile screen — proposed information architecture

Reuses the existing `account` screen structure; additions are labeled.

### Identity block

| Element | Source | Label |
|---|---|---|
| Avatar or initials | `user.user_metadata.avatar_url` / `full_name` (Google) — display fallback only | Verified available via Supabase `User` |
| Display name | `user_metadata.full_name` ?? email prefix ?? "Guest" | Verified |
| Email | `user.email` (authenticated only) | Verified |
| Provider | `app_metadata.providers` (Google / email) | Verified |
| Account created | `user.created_at` | Verified on `User` |
| Guest state | `user === null` → "Playing as guest" | Verified |

### Personal preferences (Recommended additions — small scope)

- **App display name** for multiplayer lobby identity (see multiplayer docs) — *Decision required* whether v1 profile needs this; recommend deferring to multiplayer phase.
- Avatar options — **Deferred** (no asset pipeline; Google avatar suffices for v1).

**Hard rule (Recommended):** a user-editable display name must never write to `auth.users` metadata that Google manages. If a display name is added, store it in a new `user_profiles` table (see multiplayer data-model doc) keyed by `user_id`, not in `raw_user_meta_data`.

### Synchronization block (Recommended)

| Element | Source | Notes |
|---|---|---|
| Sync status | `runSync` outcome — currently silent | Needs a small status surface: `idle / syncing / synced / error` |
| Last successful sync | new timestamp written on successful `runSync` | localStorage, account-scoped key |
| Pending uploads | count of sessions with `syncedAt == null` | derivable from history store |
| Sync errors | last error message (generic) | never block gameplay |

**Alternative:** keep sync invisible (status quo). Trade-off: multiplayer + cross-device play makes sync visibility more valuable; recommend adding a compact status line, not a dashboard.

### Account actions

- Sign in (Google + email OTP via existing `AuthModal` flow — keep single auth path)
- Sign out (`signOut()` → guest stores resume)
- Reauthentication: **Deferred** — Supabase refresh-token flow handles expiry; only surface if `getUser()` fails persistently.

## 5. Responsibility separation — Recommended

| Screen | Owns | Does NOT own |
|---|---|---|
| My Profile (`account`) | Identity, provider, sign-in/out, sync status, app preferences link | Learning stats, other users' data |
| Progress (`progress`) | Sessions, streaks, mastery, mistakes entry | Account identity actions |
| History (`history`/`session`) | Per-session records | Aggregate analytics |
| Admin Dashboard (`admin*`) | All users, all sessions, aggregate stats | The admin's own gameplay (that's Progress) |

Note: the current `account` screen shows session count + streak — that overlaps Progress. **Recommended:** keep it as a teaser (it answers "is my data safe?") or move to a single line; do not duplicate charts.

## 6. Menu UX requirements — Recommended

Carried over from current implementation, plus deltas:

- Keep: outside-pointerdown close, Escape close, `role="menu"`/`menuitem`, aria-expanded/haspopup, theme segmented control, References links via `next/link`.
- Add: group labels (`ACCOUNT`, `PREFERENCES`, `REFERENCES`) — reuse `.topbar__menu-label` style already used for "References".
- Add: `My Profile` icon (`UserRound` already imported in AccountScreen; lucide available).
- Keep separators between groups (`.topbar__menu-sep`).
- Menu panel: keep right-aligned under the ⋯ button; if item count grows, add `max-height` + `overflow-y: auto` (currently absent — with ~11 items it still fits, but safe-area on small phones argues for it).
- Touch targets ≥44 px (existing `.topbar__menu-item` sizing — verify in implementation).
- Dark/light/system: menu uses existing CSS tokens — no per-theme work needed.
- While `isAdmin === null`: hide admin item (current). While `authLoading`: hide account-dependent items.

## 7. Text wireframes

### Mobile (≤640 px) — menu open

```
┌──────────────────────────────────┐
│ ACCOUNT                          │
│  👤 My Profile                   │
│  📊 Progress                     │
│  🛡 Admin Dashboard        (admin)│
│ ──────────────────────────────── │
│ PREFERENCES                      │
│  🔊 Sound on                     │
│  ◐  Light  Dark  System          │
│ ──────────────────────────────── │
│ REFERENCES                       │
│  あ Hiragana chart                │
│  ア Katakana chart                │
│  漢 JLPT N5 kanji list            │
└──────────────────────────────────┘
        ▲ anchored under ⋯, right edge
```

### Desktop (≥1024 px)

Same content; panel width ~260–280 px, same grouping. No layout change needed beyond existing `.topbar__menu-panel`.

### My Profile screen (mobile)

```
┌──────────────────────────────┐
│ ←  My Profile          ⋯     │
│ ┌──────────────────────────┐ │
│ │ (avatar) Name            │ │
│ │         email@gmail.com  │ │
│ │         Google · joined  │ │ │
│ │         Dec 2026         │ │
│ └──────────────────────────┘ │
│ Sync: ● Synced · 2 pending   │
│ ┌──────────────────────────┐ │
│ │ 12 sessions · 4d streak  │ │
│ └──────────────────────────┘ │
│ [ Sign out ]  [ Admin → ]    │
│ Playing as guest? [Sign in]  │
└──────────────────────────────┘
```

## 8. States matrix — Required

| State | Menu | Profile screen |
|---|---|---|
| Guest | My Profile + Progress; no Admin | "Playing as guest", Sign in CTA, local-only notice |
| Authenticated user | My Profile + Progress; no Admin | Identity + sync + Sign out |
| Authenticated admin | + Admin Dashboard | Same + Admin dashboard shortcut |
| Auth initializing | Account items hidden until resolved | n/a (loading shell covers app) |
| Sync in progress | unchanged | "Syncing…" indicator |
| Sync failure | unchanged | "Sync unavailable" + retry hint; gameplay unaffected |
| Expired session | unchanged | Sign-in prompt on next protected action; local play continues |

## 9. Acceptance criteria (future implementation)

- [ ] Menu shows grouped ACCOUNT / PREFERENCES / REFERENCES for all states.
- [ ] My Profile reachable in ≤2 taps from any screen.
- [ ] Admin sees Admin Dashboard only post-resolution; guests/users never see it.
- [ ] Profile shows correct identity for Google and email-OTP users; guest state is honest.
- [ ] Sync status reflects `runSync` without blocking gameplay.
- [ ] No user-editable field writes to Google-managed auth metadata.
- [ ] Dark/light/system themes, mobile + desktop, Escape/outside-click all verified via `npm run test:e2e:build`.
