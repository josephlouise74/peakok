import { expect, test } from "@playwright/test";
import { gotoApp } from "./helpers";

/** Journey: lobby → Hiragana deck → Type the Romaji → gameplay UI. */
async function openTyper(page: import("@playwright/test").Page) {
  await gotoApp(page);
  await page.locator(".deck-card", { hasText: "Hiragana" }).click();
  await page.getByRole("button", { name: /Type the Romaji/ }).click();
  await page.getByRole("button", { name: "PLAY QUIZ" }).click();
}

test.describe("Type Romaji gameplay", () => {
  test("centerpiece glyph is prominent and the table is hidden until requested", async ({
    page,
  }) => {
    await openTyper(page);

    const glyph = page.locator(".typer-stage__glyph");
    await expect(glyph).toBeVisible();
    await expect(glyph).not.toBeEmpty();

    // full answer grid must not be rendered inline during gameplay
    await expect(page.locator(".typer-table")).toHaveCount(0);

    // HUD shows score/time and the table toggle
    await expect(page.getByText("Score")).toBeVisible();
    await expect(page.getByText("Time")).toBeVisible();
    await expect(page.getByRole("button", { name: "Table" })).toBeVisible();
  });

  test("character table opens, selects a row, and closes without losing state", async ({
    page,
  }) => {
    await openTyper(page);

    const scoreBefore = await page.locator(".typer-hud .typer-stat").first().innerText();

    await page.getByRole("button", { name: "Table" }).click();
    const dialog = page.locator(".typer-dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("Hiragana table")).toBeVisible();
    await expect(page.locator(".typer-table .typer-row").first()).toBeVisible();

    // jump to an unanswered row — dialog closes and gameplay continues
    const rowGlyph = await page
      .locator(".typer-table .typer-row.is-selectable")
      .first()
      .locator(".typer-kana")
      .innerText();
    await page.locator(".typer-table .typer-row.is-selectable").first().click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator(".typer-stage__glyph")).toContainText(rowGlyph.trim());

    const scoreAfter = await page.locator(".typer-hud .typer-stat").first().innerText();
    expect(scoreAfter).toBe(scoreBefore);
    await expect(page.locator("#typer-romaji-input")).toBeEnabled();
  });

  test("resume closes the table and Escape returns to the deck screen", async ({ page }) => {
    await openTyper(page);

    await page.getByRole("button", { name: "Table" }).click();
    await expect(page.locator(".typer-dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator(".typer-dialog")).toHaveCount(0);

    // pause → open table → Escape closes it → resume restores input
    await page.getByRole("button", { name: "Pause" }).click();
    await page.getByRole("button", { name: "Table" }).click();
    await expect(page.locator(".typer-dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator(".typer-dialog")).toHaveCount(0);
    await page.getByRole("button", { name: "Resume" }).click();
    await expect(page.locator("#typer-romaji-input")).toBeEnabled();
  });

  test("320px viewport: no horizontal overflow and input stays reachable", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await openTyper(page);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
    await expect(page.locator(".typer-stage__glyph")).toBeVisible();
    await expect(page.locator("#typer-romaji-input")).toBeVisible();

    await page.getByRole("button", { name: "Table" }).click();
    await expect(page.locator(".typer-dialog")).toBeVisible();
    const dialogOverflow = await page.evaluate(() => {
      const el = document.querySelector(".typer-dialog");
      return el ? el.scrollWidth - el.clientWidth : 0;
    });
    expect(dialogOverflow).toBeLessThanOrEqual(1);
  });
});
