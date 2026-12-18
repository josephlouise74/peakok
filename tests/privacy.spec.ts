import { expect, test } from "@playwright/test";
import { continueAsGuest } from "./helpers";

/**
 * Privacy page + ad-consent banner. These tests use fresh browser contexts so
 * the global CONSENT_DENIED_STATE storage state does not hide the banner.
 */

test.describe("privacy page", () => {
  test("renders the policy with AdSense and local-storage disclosures", async ({ page }) => {
    await page.goto("/privacy");
    await expect(page.getByRole("heading", { name: "Privacy Policy", exact: true })).toBeVisible();
    await expect(page.getByText(/local storage/i).first()).toBeVisible();
    await expect(page.getByText(/ca-pub-2163045877780738/)).toBeVisible();
    await expect(page.getByRole("link", { name: /google ads settings/i })).toHaveAttribute(
      "href",
      "https://www.google.com/settings/ads",
    );
    await expect(page.getByRole("link", { name: /back to Osup Nihongo/i })).toHaveAttribute(
      "href",
      "/",
    );
  });
});

test.describe("ad consent banner", () => {
  test("shows the notice for new visitors, dismisses it, and auto-grants consent", async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "desktop chromium only");
    const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const page = await context.newPage();

    await page.goto("/");
    await continueAsGuest(page);
    const banner = page.getByRole("dialog", {
      name: /cookie and advertising notice/i,
    });
    await expect(banner).toBeVisible();

    // consent is auto-granted for AdSense compliance on first visit
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem("pekok-consent-v1")))
      .toBe("granted");

    await banner.getByRole("button", { name: "Got it" }).click();
    await expect(banner).toHaveCount(0);

    // dismissal persists across reloads — banner stays hidden
    await page.reload();
    await expect(banner).toHaveCount(0);

    await context.close();
  });

  test("denied consent blocks the AdSense loader", async ({ browser }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "desktop chromium only");
    const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const page = await context.newPage();
    await page.addInitScript(() => {
      window.localStorage.setItem("pekok-consent-v1", "denied");
      window.localStorage.setItem("pekok-notice-dismissed-v1", "true");
    });

    const adRequests: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("googlesyndication.com")) {
        adRequests.push(request.url());
      }
    });

    await page.goto("/");
    await continueAsGuest(page);

    // give any lazy loader a moment, then confirm no ad script was requested
    await page.waitForTimeout(1500);
    expect(adRequests).toHaveLength(0);
    await expect(page.locator("script#adsbygoogle_js")).toHaveCount(0);

    await context.close();
  });
});
