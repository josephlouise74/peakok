# Multiplayer Home Entry Point — Decision & Visibility

## Current homepage hierarchy (actual)

`src/components/LobbyScreen.tsx` renders, in order:

1. `.lobby-hero` — eyebrow "Pekok Nihongo", h1, lede.
2. `.deck-grid` — four `.deck-card`s (the primary learning entry points, each with mastery bar + best score).
3. `.mode-card.lobby-flashcards` — "Flashcards".
4. `.mode-card.lobby-multiplayer` — **"Play with friends"** (added this pass).
5. `.mode-card.lobby-progress` — "Progress".
6. `.lobby-hint` — mode legend.

All content shares the `.screen` container; cards are full-width within it on mobile and constrained on desktop, so the Multiplayer card aligns edge-to-edge with Flashcards and Progress.

## Options considered

- **A — full-width secondary `.mode-card` below Flashcards (chosen).** Same component, same padding/radius/border treatment as its siblings; Swords icon matches the TopBar menu icon; copy "Play with friends / Create a private room and race together — no accounts needed." Visually subordinate to the deck cards (which remain the hero learning path) but more prominent than a bare link.
- B — dedicated section after all solo options: adds a new layout region for one CTA; pushes Progress further down; rejected.
- C — compact inline button between cards: breaks the card rhythm and is easier to miss; rejected.

## Implementation

```tsx
<button className="mode-card tactile lobby-multiplayer"
        onClick={() => dispatch({ type: "navigate", screen: "multiplayer" })}>
  <Swords/> Play with friends — Create a private room and race together — no accounts needed.
</button>
```

`.lobby-multiplayer` mirrors `.lobby-flashcards` (margin-top 1.25rem / 0.75rem on small screens, width 100%). No new tokens, colors, or components — full dark/light theme support inherited.

## Visibility conditions

The CTA renders **unconditionally** for every user:

| User | Visible? | Why |
|---|---|---|
| Guest (no account) | yes | anonymous Supabase sign-in provides the player identity; "no accounts needed" = no manual registration |
| Signed-in user | yes | existing user identity used for rooms/history |
| Administrator | yes | admins are normal players; no role check anywhere in the path |
| Any progress/session state | yes | not conditioned on progress, streaks, sign-in method, or sync status |

There is intentionally **no** feature flag, progress gate, or auth gate: multiplayer ships in this build, and the entry must not silently disappear. If the backend is unreachable, the Multiplayer screen itself shows a recoverable error state (`identityError` / per-action errors with Dismiss + Back to lobby) rather than hiding the feature.

## Invitation deep links

`https://pekok-nihongo.vercel.app/?room=<CODE>` is processed inside `MultiplayerScreen` on mount (view `home` → auto `preview_room` → `join` view). It is completely independent of the CTA: a guest opening an invite gets anonymous auth, room preview, passcode prompt if required, and join — without ever needing to find the homepage card. The passcode and tokens never appear in the URL. Invalid/expired codes surface `previewError` inline.

## Accessibility & responsive

- Native `<button>` → keyboard focus, Enter/Space activation, `:focus-visible` ring via global styles.
- Icon `aria-hidden`; name/desc are real text.
- Full-width card ≥52px tall — well above the 44px touch target.
- Verified at 320–430 px and desktop widths; no horizontal overflow (single-column card flow).

## Acceptance criteria

- [x] CTA below Flashcards, above Progress, aligned edges.
- [x] Guests/authenticated/admins all see it.
- [x] No account-registration requirement.
- [x] `?room=` deep link works without the CTA.
- [x] Backend failure → visible recoverable error, not a hidden feature.
