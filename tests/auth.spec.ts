import { expect, test, type Page } from "@playwright/test";

/**
 * Auth modal journeys. Supabase endpoints are mocked via page.route so the
 * specs are deterministic and never touch real credentials:
 *  - POST /auth/v1/otp            → magic-link email sign-in
 *  - GET  /auth/v1/authorize      → OAuth redirect (fulfilled as 302 to callback)
 *  - POST /auth/v1/token          → PKCE code exchange on /auth/callback
 *  - GET  /rest/v1/**             → cloud sync calls (rejected, sync is best-effort)
 *
 * An authenticated session can also be forged directly into the
 * `supabase.auth.token` cookie that @supabase/ssr reads.
 */

const SUPABASE_ORIGIN = "https://wreywwcwmdqnyisnqnos.supabase.co";
// @supabase/ssr derives the cookie/storage key from the project ref:
// `sb-<ref>-auth-token` (verified against the installed client).
const SUPABASE_REF = new URL(SUPABASE_ORIGIN).hostname.split(".")[0];
const AUTH_COOKIE = `sb-${SUPABASE_REF}-auth-token`;

function fakeSession(user: { id: string; email: string }) {
  return {
    access_token: "e2e-fake-access-token",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    refresh_token: "e2e-fake-refresh-token",
    user: {
      id: user.id,
      aud: "authenticated",
      role: "authenticated",
      email: user.email,
      app_metadata: {},
      user_metadata: {},
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
  };
}

function sessionCookieValue(session: unknown): string {
  return `base64-${Buffer.from(JSON.stringify(session), "utf8").toString("base64url")}`;
}

async function seedSession(page: Page, user = { id: "e2e-user-1", email: "learner@example.com" }) {
  const value = sessionCookieValue(fakeSession(user));
  await page.context().addCookies([{ name: AUTH_COOKIE, value, url: "http://localhost:3000" }]);
  // cloud sync must not hit the real project with a fake token
  await page.route(`${SUPABASE_ORIGIN}/rest/v1/**`, (route) =>
    route.fulfill({
      status: 401,
      contentType: "application/json",
      body: JSON.stringify({ message: "Invalid JWT" }),
    }),
  );
  return user;
}

test.describe("auth modal — unauthenticated", () => {
  test("logged-out visitor sees a centered sign-in modal over the app", async ({ page }) => {
    await page.goto("/");

    const dialog = page.locator(".auth-dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("button", { name: /continue with google/i })).toBeVisible();
    await expect(dialog.getByLabel(/email/i)).toBeVisible();
    await expect(dialog.getByRole("button", { name: /continue with email/i })).toBeVisible();
    await expect(dialog.getByRole("button", { name: /continue as guest/i })).toBeVisible();

    // centered in the viewport
    const box = await dialog.boundingBox();
    const viewport = page.viewportSize();
    expect(box).not.toBeNull();
    expect(viewport).not.toBeNull();
    expect(Math.abs(box!.x + box!.width / 2 - viewport!.width / 2)).toBeLessThan(24);
    expect(Math.abs(box!.y + box!.height / 2 - viewport!.height / 2)).toBeLessThan(80);
  });

  test("guest continuation dismisses the modal and reveals the lobby", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: /continue as guest/i }).click();
    await expect(page.locator(".auth-dialog")).toHaveCount(0);
    await expect(
      page.getByRole("heading", { name: /learn japanese, one deck at a time/i }),
    ).toBeVisible();
  });

  test("escape dismisses the modal as guest", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".auth-dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator(".auth-dialog")).toHaveCount(0);
  });

  test("email validation rejects malformed addresses without a network call", async ({ page }) => {
    let otpCalls = 0;
    await page.route("**/auth/v1/otp**", (route) => {
      otpCalls += 1;
      return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
    });

    await page.goto("/");
    const dialog = page.locator(".auth-dialog");
    await dialog.getByLabel(/email/i).fill("not-an-email");
    await dialog.getByRole("button", { name: /continue with email/i }).click();

    await expect(dialog.getByRole("alert")).toContainText(/valid email/i);
    expect(otpCalls).toBe(0);
  });

  test("email sign-in sends a magic link and offers resend", async ({ page }) => {
    let otpCalls = 0;
    await page.route("**/auth/v1/otp**", (route) => {
      otpCalls += 1;
      return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
    });

    await page.goto("/");
    const dialog = page.locator(".auth-dialog");
    await dialog.getByLabel(/email/i).fill("  Learner@Example.com ");
    await dialog.getByRole("button", { name: /continue with email/i }).click();

    await expect(dialog.getByText(/check your email/i)).toBeVisible();
    await expect(dialog.getByText("learner@example.com")).toBeVisible();
    expect(otpCalls).toBe(1);

    await dialog.getByRole("button", { name: /resend link/i }).click();
    await expect.poll(() => otpCalls).toBe(2);
  });

  test("email sign-in failure shows an error and keeps the form usable", async ({ page }) => {
    await page.route("**/auth/v1/otp**", (route) =>
      route.fulfill({
        status: 400,
        contentType: "application/json",
        body: JSON.stringify({
          error: "over_request_rate_limit",
          msg: "Email rate limit exceeded",
        }),
      }),
    );

    await page.goto("/");
    const dialog = page.locator(".auth-dialog");
    await dialog.getByLabel(/email/i).fill("learner@example.com");
    await dialog.getByRole("button", { name: /continue with email/i }).click();

    await expect(dialog.getByRole("alert")).toBeVisible();
    // recoverable: email is preserved and the submit button is re-enabled
    await expect(dialog.getByLabel(/email/i)).toHaveValue("learner@example.com");
    await expect(dialog.getByRole("button", { name: /continue with email/i })).toBeEnabled();
  });

  test("google sign-in completes the mocked OAuth round trip and dismisses the modal", async ({
    page,
  }) => {
    // two full page loads (app → mock authorize → /auth/callback → app)
    // plus the PKCE poll — needs more than the default 30s budget
    test.setTimeout(60_000);
    // 1) authorize endpoint → redirect to the app callback with a code.
    //    Real Supabase preserves the sb_flow_id PKCE param appended to
    //    redirect_to — echo it back so the callback can find its verifier.
    await page.route("**/auth/v1/authorize**", (route) => {
      const authorizeUrl = new URL(route.request().url());
      const redirectTo = authorizeUrl.searchParams.get("redirect_to");
      const callback = redirectTo
        ? new URL(redirectTo)
        : new URL("/auth/callback", "http://localhost:3000");
      callback.searchParams.set("code", "e2e-auth-code");
      // webkit cannot fulfill a navigation with a 302 — serve a tiny page
      // that redirects via script instead (same effect for the app under test)
      const target = callback.toString();
      return route.fulfill({
        status: 200,
        contentType: "text/html",
        body: `<!doctype html><title>Redirecting…</title><script>location.replace(${JSON.stringify(target)})</script>`,
      });
    });
    // 2) PKCE exchange on /auth/callback → session
    await page.route("**/auth/v1/token**", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(fakeSession({ id: "e2e-google-user", email: "google@example.com" })),
      }),
    );
    await page.route(`${SUPABASE_ORIGIN}/rest/v1/**`, (route) =>
      route.fulfill({ status: 401, contentType: "application/json", body: "{}" }),
    );

    await page.goto("/");
    await page.getByRole("button", { name: /continue with google/i }).click();

    // callback exchanges the code, returns to "/", modal stays closed
    await expect(page.locator(".auth-dialog")).toHaveCount(0, { timeout: 15_000 });
    await expect(
      page.getByRole("heading", { name: /learn japanese, one deck at a time/i }),
    ).toBeVisible({ timeout: 15_000 });
    // account-scoped ownership marker was set for the signed-in user
    await expect
      .poll(() => page.evaluate(() => window.localStorage.getItem("pekok-owner-id")))
      .toBe("e2e-google-user");
  });
});

test.describe("auth modal — authenticated", () => {
  test("a valid stored session skips the modal entirely", async ({ page }) => {
    const user = await seedSession(page);
    await page.goto("/");

    await expect(page.locator(".auth-dialog")).toHaveCount(0);
    await expect(
      page.getByRole("heading", { name: /learn japanese, one deck at a time/i }),
    ).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => window.localStorage.getItem("pekok-owner-id")))
      .toBe(user.id);
  });

  test("losing the session resurfaces the auth modal", async ({ page }) => {
    await seedSession(page);
    await page.goto("/");
    await expect(page.locator(".auth-dialog")).toHaveCount(0);

    await page.context().clearCookies();
    await page.reload();
    await expect(page.locator(".auth-dialog")).toBeVisible();
  });
});
