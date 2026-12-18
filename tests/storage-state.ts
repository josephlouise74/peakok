/**
 * Shared Playwright storage state. E2E tests pre-seed an ad-consent denial so
 * the cookie banner never overlays interactive elements during gameplay tests.
 * The banner itself is covered by tests/privacy.spec.ts, which builds a fresh
 * context without this state.
 */
export const CONSENT_DENIED_STATE = {
  cookies: [],
  origins: [
    {
      origin: "http://localhost:3000",
      localStorage: [
        { name: "pekok-consent-v1", value: "denied" },
        { name: "pekok-notice-dismissed-v1", value: "true" },
      ],
    },
  ],
};
