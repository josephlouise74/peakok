import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { continueAsGuest } from "./helpers";

/**
 * Privacy page + advertising consent manager. These tests use fresh browser
 * contexts so the global CONSENT_DENIED_STATE storage state does not hide the
 * consent dialog.
 */

const CONSENT_DIALOG = { name: /privacy and advertising choices/i };

async function freshPage(browser: Browser): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const page = await context.newPage();
  return { context, page };
}

async function openApp(page: Page) {
  await page.goto("/");
  await continueAsGuest(page);
}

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
    await expect(page.getByRole("button", { name: /advertising preferences/i })).toBeVisible();
    await expect(page.getByRole("link", { name: /back to Osup Nihongo/i })).toHaveAttribute(
      "href",
      "/",
    );
  });
});

test.describe("advertising consent", () => {
  test("first visit asks for a choice and never auto-grants", async ({ browser }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "desktop chromium only");
    const { context, page } = await freshPage(browser);

    const adRequests: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("googlesyndication.com")) adRequests.push(request.url());
    });

    await openApp(page);
    const dialog = page.getByRole("dialog", CONSENT_DIALOG);
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Accept" })).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Reject" })).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Manage preferences" })).toBeVisible();

    // no consent is recorded and no ad request is made before a choice
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => localStorage.getItem("pekok-consent-v1"))).toBeNull();
    expect(adRequests).toHaveLength(0);
    await expect(page.locator("script#adsbygoogle_js")).toHaveCount(0);

    await context.close();
  });

  test("accept stores granted consent and loads the ad script", async ({ browser }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "desktop chromium only");
    const { context, page } = await freshPage(browser);

    await openApp(page);
    const dialog = page.getByRole("dialog", CONSENT_DIALOG);
    await dialog.getByRole("button", { name: "Accept" }).click();
    await expect(dialog).toHaveCount(0);

    await expect
      .poll(() => page.evaluate(() => localStorage.getItem("pekok-consent-v1")))
      .toBe("granted");
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem("pekok-ads-prefs-v1")))
      .toContain('"personalized":true');

    // consent persists across reload — dialog stays hidden
    await page.reload();
    await expect(page.getByRole("dialog", CONSENT_DIALOG)).toHaveCount(0);

    await context.close();
  });

  test("reject stores denied consent and blocks the AdSense loader", async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "desktop chromium only");
    const { context, page } = await freshPage(browser);

    const adRequests: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("googlesyndication.com")) adRequests.push(request.url());
    });

    await openApp(page);
    const dialog = page.getByRole("dialog", CONSENT_DIALOG);
    await dialog.getByRole("button", { name: "Reject" }).click();
    await expect(dialog).toHaveCount(0);

    await expect
      .poll(() => page.evaluate(() => localStorage.getItem("pekok-consent-v1")))
      .toBe("denied");
    await page.waitForTimeout(1500);
    expect(adRequests).toHaveLength(0);
    await expect(page.locator("script#adsbygoogle_js")).toHaveCount(0);

    await context.close();
  });

  test("manage preferences can disable all ad cookies (equivalent to reject)", async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "desktop chromium only");
    const { context, page } = await freshPage(browser);

    await openApp(page);
    const dialog = page.getByRole("dialog", CONSENT_DIALOG);
    await dialog.getByRole("button", { name: "Manage preferences" }).click();
    await expect(dialog.getByText("Personalized ads", { exact: true })).toBeVisible();
    await expect(dialog.getByText("Ad measurement", { exact: true })).toBeVisible();

    await dialog.getByLabel(/personalized ads/i).uncheck();
    await dialog.getByLabel(/ad measurement/i).uncheck();
    await dialog.getByRole("button", { name: "Save preferences" }).click();
    await expect(dialog).toHaveCount(0);

    await expect
      .poll(() => page.evaluate(() => localStorage.getItem("pekok-consent-v1")))
      .toBe("denied");

    await context.close();
  });

  test("disabling only personalization keeps ads but switches to non-personalized mode", async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "desktop chromium only");
    const { context, page } = await freshPage(browser);

    await openApp(page);
    const dialog = page.getByRole("dialog", CONSENT_DIALOG);
    await dialog.getByRole("button", { name: "Manage preferences" }).click();

    await dialog.getByLabel(/personalized ads/i).uncheck();
    await dialog.getByRole("button", { name: "Save preferences" }).click();
    await expect(dialog).toHaveCount(0);

    // measurement is still allowed → consent granted, but prefs record
    // personalized:false so AdUnit serves non-personalized (npa=1) ads
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem("pekok-consent-v1")))
      .toBe("granted");
    const prefs = await page.evaluate(() =>
      JSON.parse(window.localStorage.getItem("pekok-ads-prefs-v1") ?? "{}"),
    );
    expect(prefs.personalized).toBe(false);
    expect(prefs.measurement).toBe(true);

    await context.close();
  });

  test("disabling measurement disables ads even when personalization stays on", async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "desktop chromium only");
    const { context, page } = await freshPage(browser);

    const adRequests: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("googlesyndication.com")) adRequests.push(request.url());
    });

    await openApp(page);
    const dialog = page.getByRole("dialog", CONSENT_DIALOG);
    await dialog.getByRole("button", { name: "Manage preferences" }).click();

    await dialog.getByLabel(/ad measurement/i).uncheck();
    await dialog.getByRole("button", { name: "Save preferences" }).click();
    await expect(dialog).toHaveCount(0);

    await expect
      .poll(() => page.evaluate(() => localStorage.getItem("pekok-consent-v1")))
      .toBe("denied");
    await page.waitForTimeout(1500);
    expect(adRequests).toHaveLength(0);
    await expect(page.locator("script#adsbygoogle_js")).toHaveCount(0);

    await context.close();
  });

  test("stored decisions are respected — no dialog on return visits", async ({ browser }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "desktop chromium only");
    const { context, page } = await freshPage(browser);
    await page.addInitScript(() => {
      window.localStorage.setItem("pekok-consent-v1", "denied");
    });

    await openApp(page);
    await expect(page.getByRole("dialog", CONSENT_DIALOG)).toHaveCount(0);
    // a stored denial is never silently converted to approval
    expect(await page.evaluate(() => localStorage.getItem("pekok-consent-v1"))).toBe("denied");

    await context.close();
  });

  test("privacy page button reopens preferences and allows withdrawal", async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "desktop chromium only");
    const { context, page } = await freshPage(browser);
    await page.addInitScript(() => {
      window.localStorage.setItem("pekok-consent-v1", "granted");
      window.localStorage.setItem(
        "pekok-ads-prefs-v1",
        JSON.stringify({ personalized: true, measurement: true }),
      );
    });

    await page.goto("/privacy");
    await page.getByRole("button", { name: /advertising preferences/i }).click();

    const dialog = page.getByRole("dialog", CONSENT_DIALOG);
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Reject" }).click();
    await expect(dialog).toHaveCount(0);

    await expect
      .poll(() => page.evaluate(() => localStorage.getItem("pekok-consent-v1")))
      .toBe("denied");

    await context.close();
  });

  test("cleared storage asks again instead of assuming consent", async ({ browser }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "desktop chromium only");
    const { context, page } = await freshPage(browser);

    await page.goto("/");
    // establish a stored decision, confirm it suppresses the dialog, then wipe it
    await page.evaluate(() => localStorage.setItem("pekok-consent-v1", "granted"));
    await page.reload();
    await expect(page.getByRole("dialog", CONSENT_DIALOG)).toHaveCount(0);

    await page.evaluate(() => localStorage.clear());
    await page.reload();
    // the sign-in modal suppresses the consent dialog until it is dismissed
    await continueAsGuest(page);
    await expect(page.getByRole("dialog", CONSENT_DIALOG)).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem("pekok-consent-v1"))).toBeNull();

    await context.close();
  });
});
