import { expect, test, type Page } from "@playwright/test";
import { HIRAGANA_ENTRIES } from "../src/data/hiragana";
import { KATAKANA_ENTRIES } from "../src/data/katakana";
import { gotoApp } from "./helpers";

const kanaByGlyph = new Map([...HIRAGANA_ENTRIES, ...KATAKANA_ENTRIES].map((e) => [e.kana, e]));

async function openFlashcardSetup(page: Page) {
  await gotoApp(page);
  await page
    .getByRole("button", { name: /Flashcards/ })
    .first()
    .click();
  await expect(page.getByRole("heading", { name: "Flashcards" })).toBeVisible();
}

async function startSession(
  page: Page,
  opts: { deck?: RegExp; challenge?: "Flip & grade" | "Type to check"; size?: string } = {},
) {
  await openFlashcardSetup(page);
  if (opts.deck) {
    await page.getByRole("button", { name: opts.deck }).click();
  }
  if (opts.challenge) {
    await page.getByRole("button", { name: opts.challenge, exact: true }).click();
  }
  if (opts.size) {
    await page.getByRole("button", { name: opts.size, exact: true }).click();
  }
  await page.getByRole("button", { name: /Start ·/ }).click();
  await expect(page.locator(".flashcard-scene")).toBeVisible();
}

async function currentGlyph(page: Page): Promise<string> {
  return (await page.locator(".flashcard-face__glyph").innerText()).trim();
}

test.describe("flashcards — flip & grade", () => {
  test("setup screen shows deck, pool, challenge, and session controls", async ({ page }) => {
    await openFlashcardSetup(page);
    await expect(page.getByRole("button", { name: /全て Mixed/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "All cards" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Flip & grade" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Type to check" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Start · Mixed decks" })).toBeEnabled();
  });

  test("tap flips the card and reveals the back face", async ({ page }) => {
    await startSession(page, { deck: /ひらがな Hiragana/, size: "10" });
    const glyph = await currentGlyph(page);
    expect(kanaByGlyph.has(glyph)).toBeTruthy();

    // front shows hint; both faces are always in the DOM (CSS 3D flip),
    // so assert on the flip class + conditionally-rendered controls
    await expect(page.locator(".flashcard-face__hint")).toContainText("flip");
    await expect(page.locator(".flashcard-inner.is-flipped")).toHaveCount(0);

    await page.locator(".flashcard-scene").click();
    await expect(page.locator(".flashcard-inner.is-flipped")).toHaveCount(1);
    await expect(page.locator(".flashcard-back__readings")).toContainText(/\S/);
    await expect(page.locator(".flashcard-grade__gotit")).toBeVisible();
    await expect(page.locator(".flashcard-grade__again")).toBeVisible();
  });

  test("grading advances to the next card and writes mastery", async ({ page }) => {
    await startSession(page, { deck: /ひらがな Hiragana/, size: "10" });
    const firstGlyph = await currentGlyph(page);

    await page.locator(".flashcard-scene").click(); // flip
    await page.locator(".flashcard-grade__gotit").click();

    // auto-advance after the commit flash → TopBar counter moves to card 2
    await expect(page.getByText("Card 2/10")).toBeVisible({ timeout: 3000 });

    const save = await page.evaluate(() =>
      JSON.parse(localStorage.getItem("pekok-save-v1") ?? "{}"),
    );
    const entry = kanaByGlyph.get(firstGlyph);
    expect(entry).toBeTruthy();
    expect(save.kanaMastery?.[entry!.id]?.correct).toBeGreaterThanOrEqual(1);
  });

  test("swipe right on the flipped card grades Got it", async ({ page }) => {
    await startSession(page, { deck: /ひらがな Hiragana/, size: "10" });

    await page.locator(".flashcard-scene").click(); // flip
    await expect(page.locator(".flashcard-grade__gotit")).toBeVisible();
    // gestures are locked for ~480ms while the flip animation settles
    await page.waitForTimeout(600);

    const box = await page.locator(".flashcard-scene").boundingBox();
    expect(box).toBeTruthy();
    const startX = box!.x + box!.width / 2;
    const y = box!.y + box!.height / 2;
    await page.mouse.move(startX, y);
    await page.mouse.down();
    await page.mouse.move(startX + 120, y, { steps: 8 });
    await page.mouse.up();

    await expect(page.getByText("Card 2/10")).toBeVisible({ timeout: 3000 });
  });

  test("kanji card back shows readings, meanings, and example", async ({ page }) => {
    await startSession(page, { deck: /漢字 N5 Kanji N5/, size: "10" });
    await page.locator(".flashcard-scene").click();
    await expect(page.locator(".flashcard-inner.is-flipped")).toHaveCount(1);
    await expect(page.locator(".flashcard-back__readings")).toContainText(/\S/);
    await expect(page.locator(".flashcard-back__meanings")).toContainText(/\S/);
    await expect(page.locator(".flashcard-back__example-word")).toContainText(/\S/);
  });
});

test.describe("flashcards — type to check", () => {
  test("correct typed answer reveals card and advances", async ({ page }) => {
    await startSession(page, {
      deck: /ひらがな Hiragana/,
      challenge: "Type to check",
      size: "10",
    });

    const glyph = await currentGlyph(page);
    const entry = kanaByGlyph.get(glyph);
    expect(entry).toBeTruthy();

    const input = page.getByRole("textbox");
    await expect(input).toBeFocused();
    await input.fill(entry!.romaji);
    await input.press("Enter");

    // committed → card flips to reveal, then auto-advances
    await expect(page.getByText("Card 2/10")).toBeVisible({ timeout: 4000 });
  });

  test("wrong typed answer commits as a miss and reveals the answer", async ({ page }) => {
    await startSession(page, {
      deck: /ひらがな Hiragana/,
      challenge: "Type to check",
      size: "10",
    });

    const glyph = await currentGlyph(page);
    const entry = kanaByGlyph.get(glyph);
    expect(entry).toBeTruthy();

    const input = page.getByRole("textbox");
    await input.fill("zzzz-not-real");
    await input.press("Enter");

    // single submit commits → reveal shows canonical answer, then advances
    await expect(page.getByText(/Answer:|Missed/)).toBeVisible({ timeout: 3000 });
    await expect(page.getByText("Card 2/10")).toBeVisible({ timeout: 4000 });

    const save = await page.evaluate(() =>
      JSON.parse(localStorage.getItem("pekok-save-v1") ?? "{}"),
    );
    expect(save.kanaMastery?.[entry!.id]?.wrong).toBeGreaterThanOrEqual(1);
  });
});

test.describe("flashcards — mobile viewport", () => {
  test("setup and round render at 360px", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await startSession(page, { deck: /ひらがな Hiragana/, size: "10" });
    await page.locator(".flashcard-scene").click();
    await expect(page.locator(".flashcard-inner.is-flipped")).toHaveCount(1);
    await expect(page.locator(".flashcard-grade__gotit")).toBeVisible();
  });
});
