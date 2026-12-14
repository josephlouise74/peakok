import { expect, type Page } from "@playwright/test";

/**
 * Shared journey helpers. The auth modal appears for every unauthenticated
 * visitor; guest continuation is the approved way past it in tests.
 */

/** Navigate to the app and continue as guest (dismisses the auth modal). */
export async function gotoApp(page: Page, path = "/") {
  await page.goto(path);
  await continueAsGuest(page);
}

/** Click "Continue as guest" once the auth modal has resolved.
 *  Uses dispatchEvent: on webkit the modal's backdrop-filter can keep the
 *  button from ever satisfying Playwright's stability check, hanging click(). */
export async function continueAsGuest(page: Page) {
  const button = page.getByRole("button", { name: /continue as guest/i });
  await expect(button).toBeVisible({ timeout: 10_000 });
  await button.dispatchEvent("click");
  await expect(page.locator(".auth-dialog")).toHaveCount(0);
}
