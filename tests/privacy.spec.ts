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
    await expect(page.getByRole("link", { name: /back to pekok nihongo/i })).toHaveAttribute(
      "href",
      "/",
    );
  });
});

test.describe("ad consent banner", () => {
  test("shows for new visitors, accepts, and persists the choice", async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "desktop chromium only");
    const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const page = await context.newPage();

    await page.goto("/");
    await continueAsGuest(page);
    const banner = page.getByRole("dialog", {
      name: /cookie and advertising consent/i,
    });
    await expect(banner).toBeVisible();

    await banner.getByRole("button", { name: "Accept" }).click();
    await expect(banner).toHaveCount(0);
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem("pekok-consent-v1")))
      .toBe("granted");

    // choice persists across reloads — banner stays hidden
    await page.reload();
    await expect(banner).toHaveCount(0);

    await context.close();
  });

  test("decline hides the banner and blocks the AdSense loader", async ({ browser }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "desktop chromium only");
    const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const page = await context.newPage();

    const adRequests: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("googlesyndication.com")) {
        adRequests.push(request.url());
      }
    });

    await page.goto("/");
    await continueAsGuest(page);
    const banner = page.getByRole("dialog", {
      name: /cookie and advertising consent/i,
    });
    await banner.getByRole("button", { name: "Decline" }).click();
    await expect(banner).toHaveCount(0);

    // give any lazy loader a moment, then confirm no ad script was requested
    await page.waitForTimeout(1500);
    expect(adRequests).toHaveLength(0);
    await expect(page.locator("script#adsbygoogle_js")).toHaveCount(0);

    await context.close();
  });
});
