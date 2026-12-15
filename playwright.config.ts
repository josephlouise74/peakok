import { defineConfig, devices } from "@playwright/test";
import { CONSENT_DENIED_STATE } from "./tests/storage-state";

/**
 * PEAKOK is a Next.js static export (`output: "export"`). E2E tests run
 * against the production artifact in `out/`, served by `serve` — never
 * against `next dev`.
 *
 * Run `npm run test:e2e:build` for a full build + test cycle, or
 * `npm run build` once and then `npm run test:e2e` for repeat runs.
 */
export default defineConfig({
  testDir: "./tests",
  /* Run tests in files in parallel */
  fullyParallel: true,
  /* Fail the build on CI if you accidentally left test.only in the source code. */
  forbidOnly: !!process.env.CI,
  /* Retry on CI only */
  retries: process.env.CI ? 2 : 0,
  /* Opt out of parallel tests on CI. */
  workers: process.env.CI ? 1 : undefined,
  /* Hard cap on the whole run so a hung browser can't stall CI forever. */
  globalTimeout: 15 * 60 * 1000,
  /* Reporter: html report for artifacts, github annotations on CI. */
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "html",
  /* Shared settings for all the projects below. */
  use: {
    /* Base URL to use in actions like `await page.goto('')`. */
    baseURL: "http://localhost:3000",

    /* Collect trace when retrying the failed test. */
    trace: "on-first-retry",
    /* Deny ad consent up front so the cookie banner never intercepts clicks. */
    storageState: CONSENT_DENIED_STATE,
  },

  /* Serve the static export. Requires `npm run build` first (or use
   * `npm run test:e2e:build` which builds automatically). */
  webServer: {
    command: "npx serve out -l 3000 --no-clipboard",
    url: "http://localhost:3000",
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },

  /* Configure projects for major browsers */
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },

    {
      name: "firefox",
      use: { ...devices["Desktop Firefox"] },
    },

    {
      name: "webkit",
      use: { ...devices["Desktop Safari"] },
    },

    /* Mobile coverage — the app is mobile-first. */
    {
      name: "Mobile Chrome",
      use: { ...devices["Pixel 5"] },
    },
    {
      name: "Mobile Safari",
      use: { ...devices["iPhone 12"] },
    },
  ],
});
