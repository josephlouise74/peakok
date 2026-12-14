# Admin + Player Dual-Experience Specification

- **Date:** 2026-12-15
- **Status:** IMPLEMENTED 2026-12-15 (Phase 1) — see `IMPLEMENTATION_PROGRESS.md`
- **Depends on:** `PRODUCT_DISCOVERY_AND_CURRENT_STATE.md` (all "Verified" claims cite it)
- **Labels:** Verified / Recommended / Alternative / Decision required / Deferred / Unknown

---

## 1. Core principle — Verified requirement

The designated administrator (`josephlouisedeleon22@gmail.com`, Supabase Auth UUID `6cc30ee3-7dff-410d-8274-83831177a722`, provider Google, `admin_users.role = 'admin'` — **Verified** in prod DB) is a **normal playable user who additionally has access to an admin workspace**.

- **Verified:** The admin role never gates gameplay. `GameApp` renders gameplay identically for every user; `isAdmin` only controls (a) menu visibility, (b) the AccountScreen button, (c) whether admin screens render real content vs. the "Not available" gate.
- **Verified:** There is exactly one account, one Supabase session, one `pekok-owner-id`, one set of account-scoped storage keys. Admin access adds no second identity.

## 2. What "switch to Admin Dashboard" means — Recommended (product requirement)

**Recommended:** Admin Dashboard is a **navigation destination**, not a role switch. Concretely:

- The user's authorization role stays `admin` at all times; nothing calls any "switch role" operation (none exists).
- Entering the dashboard = dispatching the existing `openAdmin` action → `screen: "admin"`.
- Leaving = existing back navigation (`exitToLobby` / `navigate`) → gameplay screens.
- The Supabase session, `isAdmin` resolution, save blob, and history stores are untouched by the transition.

```mermaid
flowchart LR
    subgraph Player["Normal Pekok Nihongo (player area)"]
        L[lobby]
        D[deck / study]
        G[quiz / survival / typer / flashcards]
        P[progress / history / session / mistakes]
        A[account → My Profile]
    end
    subgraph AdminArea["Admin Dashboard (admin area)"]
        AD[admin overview]
        AU[adminUser profile]
        AS[adminSession detail]
    end
    L -->|menu: Admin Dashboard| AD
    P --> A
    AD -->|Back to Pekok| L
    AU -->|back| AD
    AS -->|back| AU
    A -.->|isAdmin only| AD
```

**Alternative considered:** a separate `/admin` route or sub-app. **Rejected (Recommended against):** static export makes a second route possible but splits the reducer state, duplicates TopBar/theme/auth wiring, and breaks the "same screen, same session" feel. The existing `Screen` union already supports admin screens cleanly.

## 3. Two application areas — Verified inventory

### Player area (all users, including admin)

| Capability | Implementation |
|---|---|
| Browse decks | `lobby` → `deck` (`DeckScreen`) |
| Speedrun / Survival / Type Romaji / Flashcards | `quiz`/`survival`/`typer`/`flashcards` screens |
| Study, Learn, Packs, Custom Sets | `study`/`learn`/`packs`/`customSet` screens |
| Personal progress | `progress` screen |
| Personal game history | `history` + `session` screens |
| Mistakes review | `mistakes` screen |
| Account/profile | `account` screen (see Profile spec) |

### Admin area (admins only)

| Capability | Implementation |
|---|---|
| Dashboard overview | `AdminDashboard` (stats + recent users/sessions) |
| All users: search/filter/sort/paginate | `AdminUsersTable` → `adminListUsers` |
| Individual user profile | `AdminUserProfile` (overview/progress/history/feedback tabs) |
| User learning progress | `AdminUserProgress` (cloud `user_progress` + mastery) |
| All game history | `AdminUserHistory` (filters, pagination) |
| Session detail | `AdminSessionDetail` (session + item feedback) |
| Feedback/mistakes inspection | `AdminUserFeedback` |

All admin data flows through `admin-api` Edge Function — **Verified** the function re-verifies JWT + `admin_users` on every request and writes `admin_audit_logs` rows. The browser never holds the service key.

## 4. Navigation behavior specification

| Situation | Required behavior | Basis |
|---|---|---|
| Admin item visibility | Show **only** when `useIsAdmin` resolves `true`. While `null` (loading) and when `false`, hide — **do not render a disabled placeholder** | Verified current behavior; Recommended keep |
| Direct access to `screen: "admin"` by non-admin | GameApp gate renders "Not available / Administrator access is required" + "Back to lobby" — already implemented | Verified `GameApp.tsx:660-682` |
| Return to game | Recommended: dedicated `Back to Pekok` button inside admin screens **in addition to** the TopBar back arrow (which already works). Dispatch `exitToLobby` (lands on lobby = normal gameplay) — no reload | Recommended |
| Browser refresh while on admin screen | `screen` is in-memory reducer state → refresh returns to `lobby`. **Accepted** (consistent with every other screen today). Document, don't fix | Verified behavior |
| Browser back/forward | No history entries per screen (no router) — back button exits the app/previous page. Same as today | Verified |
| Session expiry while in admin area | `admin-api` returns 401/403 → components show error state; user can still navigate back to player area; re-auth via AuthModal on next sign-in need | Recommended; consistent with existing error surfaces |
| Mobile | Same reducer navigation; admin screens already responsive (verified in prior E2E) | Verified |

**Recommended label:** `Admin Dashboard` (menu) — clearer than current `Admin`. The AccountScreen button already reads "Admin dashboard".

## 5. The admin's own player account — Verified + Recommended

- **Verified:** The admin's gameplay writes to `pekok-user:6cc30ee3-…:*` keys and syncs to `game_sessions`/`user_progress` under their own `user_id` — identical to any user. RLS owner policies apply to them like everyone else.
- **Verified:** They appear in `admin_users`→`list_users` results like any user (the function does not exclude admins — `actionListUsers` has no role filter).
- **Recommended:** The admin should be able to open *their own* `AdminUserProfile` from the users table (self-review). No special-casing needed; it already works via `openAdminUser`.
- **Invariant:** Admin permissions must never bypass or corrupt player session ownership — `user_id` on writes is always `auth.uid()` enforced by RLS; admin reads go through the audited Edge Function.

## 6. Security boundary — Verified

```
UI layer (cosmetic):        useIsAdmin → show/hide menu items, gate admin screens
Authorization boundary:     admin-api Edge Function → JWT verify + admin_users check (every request)
Data boundary:              Postgres RLS → owner policies; admin tables service-role only
```

**Never grant admin access based on:** email string in browser, localStorage flags, React state, or `user_metadata`. **Verified:** the current implementation already follows this — `useIsAdmin` is documented in-code as "UI hint only" and the Edge Function re-checks `admin_users` server-side per request.

## 7. Acceptance criteria (for the future implementation task)

- [x] Admin signs in via Google → lands in lobby, full gameplay available, no redirect to admin area.
- [x] Three-dot menu shows `Admin Dashboard` only after `isAdmin === true` resolves; never for normal users or guests.
- [x] Selecting it navigates to `screen: "admin"` without reload, sign-out, or session change.
- [x] Admin dashboard shows a `Back to Pekok` action returning to lobby/gameplay.
- [x] Admin can play a full round before and after visiting the dashboard; progress/history accumulate normally.
- [x] Admin appears in Admin Users table and can open their own profile.
- [x] After refresh/re-login, role resolves again from `admin_users` (no client-side caching of the role).
- [x] Non-admin authenticated user and guest: no admin menu item; direct `openAdmin` dispatch (if ever possible) hits the "Not available" gate.
- [x] `npm run verify` + `npm run test:e2e:build` pass; new E2E coverage for admin↔player navigation.

## 8. Explicitly out of scope

- Role switching, impersonation, "view as user" mode — **Deferred** (no product requirement; would need audit + consent design).
- Admin write operations (banning, editing user data) — **Deferred**; `admin-api` is read-only by design.
- Multiple admin roles/permissions — **Deferred**; `admin_users.role` CHECK allows only `'admin'`.
- Changes to `admin_users`, RLS, or the Edge Function — none needed for navigation UX.
