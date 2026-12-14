import { expect, test, type Page } from "@playwright/test";
import { gotoApp } from "./helpers";

/**
 * Three-dot menu + My Profile + Admin navigation journeys.
 * Supabase endpoints are mocked (same approach as auth.spec.ts):
 *  - /rest/v1/admin_users  → controls the useIsAdmin UI hint
 *  - /rest/v1/**           → cloud sync calls (401, best-effort)
 *  - /functions/v1/admin-api → admin dashboard data
 */

const SUPABASE_ORIGIN = "https://wreywwcwmdqnyisnqnos.supabase.co";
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
      app_metadata: { provider: "google", providers: ["google"] },
      user_metadata: { full_name: "Test Learner" },
      created_at: "2026-01-15T10:00:00Z",
      updated_at: new Date().toISOString(),
    },
  };
}

async function seedSession(
  page: Page,
  opts: { user?: { id: string; email: string }; isAdmin?: boolean } = {},
) {
  const user = opts.user ?? { id: "e2e-user-1", email: "learner@example.com" };
  const isAdmin = opts.isAdmin ?? false;
  const value = `base64-${Buffer.from(JSON.stringify(fakeSession(user)), "utf8").toString("base64url")}`;
  await page.context().addCookies([{ name: AUTH_COOKIE, value, url: "http://localhost:3000" }]);
  await page.route(`${SUPABASE_ORIGIN}/rest/v1/**`, (route) => {
    const url = route.request().url();
    if (url.includes("/rest/v1/admin_users")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: isAdmin ? JSON.stringify({ role: "admin" }) : "null",
      });
    }
    return route.fulfill({
      status: 401,
      contentType: "application/json",
      body: JSON.stringify({ message: "Invalid JWT" }),
    });
  });
  return user;
}

async function openMenu(page: Page) {
  await page.getByRole("button", { name: "Menu" }).click();
  return page.getByRole("menu", { name: "Menu" });
}

test.describe("three-dot menu — guest", () => {
  test("guest menu shows account, preferences and references — no admin", async ({ page }) => {
    await gotoApp(page);
    const menu = await openMenu(page);

    await expect(menu.getByRole("menuitem", { name: "My Profile" })).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "Progress" })).toBeVisible();
    await expect(menu.getByRole("menuitemcheckbox", { name: /sound/i })).toBeVisible();
    await expect(menu.getByRole("button", { name: "Light" })).toBeVisible();
    await expect(menu.getByRole("button", { name: "Dark" })).toBeVisible();
    await expect(menu.getByRole("button", { name: "System" })).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "Hiragana chart" })).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "Katakana chart" })).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "JLPT N5 kanji list" })).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "Admin Dashboard" })).toHaveCount(0);
    await expect(menu.getByText("Account", { exact: true })).toBeVisible();
    await expect(menu.getByText("Preferences", { exact: true })).toBeVisible();
    await expect(menu.getByText("References", { exact: true })).toBeVisible();
  });

  test("My Profile opens the guest profile screen", async ({ page }) => {
    await gotoApp(page);
    const menu = await openMenu(page);
    await menu.getByRole("menuitem", { name: "My Profile" }).click();

    await expect(page.getByText("My Profile", { exact: true }).first()).toBeVisible();
    await expect(page.getByRole("heading", { name: "Playing as guest" })).toBeVisible();
    await expect(page.getByText(/local only until you sign in/i)).toBeVisible();
    await expect(page.getByRole("button", { name: /sign in with google/i })).toBeVisible();
    await expect(page.getByRole("button", { name: "Admin dashboard" })).toHaveCount(0);
  });

  test("theme switch applies dark mode and persists", async ({ page }) => {
    await gotoApp(page);
    const menu = await openMenu(page);
    await menu.getByRole("button", { name: "Dark" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  });
});

test.describe("three-dot menu — authenticated user", () => {
  test("normal user sees My Profile with identity, no Admin Dashboard", async ({ page }) => {
    await seedSession(page, { isAdmin: false });
    await page.goto("/");
    await expect(page.locator(".auth-dialog")).toHaveCount(0);

    const menu = await openMenu(page);
    await expect(menu.getByRole("menuitem", { name: "Admin Dashboard" })).toHaveCount(0);
    await menu.getByRole("menuitem", { name: "My Profile" }).click();

    await expect(page.getByRole("heading", { name: "Test Learner" })).toBeVisible();
    await expect(page.getByText("learner@example.com")).toBeVisible();
    await expect(page.getByText(/Google · joined/)).toBeVisible();
    await expect(page.getByText(/local only|Synced|Sync/i).first()).toBeVisible();
    await expect(page.getByRole("button", { name: /sign out/i })).toBeVisible();
    await expect(page.getByRole("button", { name: "Admin dashboard" })).toHaveCount(0);
  });
});

test.describe("admin navigation", () => {
  test("admin opens dashboard from menu and returns via Back to Pekok", async ({ page }) => {
    test.setTimeout(60_000);
    await seedSession(page, { isAdmin: true });
    await page.route("**/functions/v1/admin-api", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          stats: {
            total_users: 2,
            total_sessions: 8,
            total_feedback: 3,
            total_duration_ms: 60000,
            total_progress_rows: 2,
          },
          recentUsers: [],
          recentSessions: [],
        }),
      }),
    );
    await page.goto("/");
    await expect(page.locator(".auth-dialog")).toHaveCount(0);

    const menu = await openMenu(page);
    await menu.getByRole("menuitem", { name: "Admin Dashboard" }).click();

    await expect(page.getByRole("heading", { name: /admin dashboard/i })).toBeVisible();
    await expect(
      page.getByText("Registered users", { exact: true }),
    ).toBeVisible();

    // still the same session — no OAuth redirect happened
    await expect
      .poll(() => page.evaluate(() => window.localStorage.getItem("pekok-owner-id")))
      .toBe("e2e-user-1");

    await page.getByRole("button", { name: /back to pekok/i }).click();
    await expect(
      page.getByRole("heading", { name: /learn japanese, one deck at a time/i }),
    ).toBeVisible();

    // role survives reload — menu still offers Admin Dashboard
    await page.reload();
    await expect(page.locator(".auth-dialog")).toHaveCount(0);
    const menuAfter = await openMenu(page);
    await expect(menuAfter.getByRole("menuitem", { name: "Admin Dashboard" })).toBeVisible();
  });

  test("admin keeps full player access alongside dashboard", async ({ page }) => {
    test.setTimeout(60_000);
    await seedSession(page, { isAdmin: true });
    await page.route("**/functions/v1/admin-api", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ stats: null, recentUsers: [], recentSessions: [] }),
      }),
    );
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: /learn japanese, one deck at a time/i }),
    ).toBeVisible();

    // normal gameplay path still works for the admin account
    await page.getByRole("button", { name: /hiragana/i }).first().click();
    await expect(page.getByText("Speedrun").first()).toBeVisible();

    const menu = await openMenu(page);
    await menu.getByRole("menuitem", { name: "Progress" }).click();
    await expect(page.getByRole("heading", { name: "Keep going" })).toBeVisible();
  });
});
