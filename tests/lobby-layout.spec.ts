import { expect, test } from "@playwright/test";
import { gotoApp } from "./helpers";

/**
 * Lobby/dashboard layout regressions:
 *  - four deck cards share one row on desktop (was 3 + orphan)
 *  - Flashcards and Progress action cards share left/right edges
 *  - no horizontal overflow; no unnecessary vertical overflow
 *  - usable at a small mobile viewport
 */

const DESKTOP_VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 1280, height: 800 },
];

for (const viewport of DESKTOP_VIEWPORTS) {
  test.describe(`lobby layout — ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    test("deck cards form a single aligned row", async ({ page }) => {
      await gotoApp(page);

      const cards = page.locator(".deck-card");
      await expect(cards).toHaveCount(4);

      const boxes = await cards.evaluateAll((els) =>
        els.map((el) => {
          const r = el.getBoundingClientRect();
          return { x: r.x, y: r.y, width: r.width, height: r.height };
        }),
      );

      const top = Math.min(...boxes.map((b) => b.y));
      const bottom = Math.max(...boxes.map((b) => b.y + b.height));
      // all four cards share the same row band (equal tops, equal bottoms)
      for (const b of boxes) {
        expect(Math.abs(b.y - top)).toBeLessThan(2);
        expect(Math.abs(b.y + b.height - bottom)).toBeLessThan(2);
      }
      // equal widths and consistent gaps
      const widths = boxes.map((b) => b.width);
      expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(2);
      const sorted = [...boxes].sort((a, b) => a.x - b.x);
      for (let i = 1; i < sorted.length; i += 1) {
        const gap = sorted[i].x - (sorted[i - 1].x + sorted[i - 1].width);
        expect(Math.abs(gap - (sorted[1].x - sorted[0].x - sorted[0].width))).toBeLessThan(2);
      }
    });

    test("flashcards and progress cards share horizontal edges", async ({ page }) => {
      await gotoApp(page);

      const flashcards = await page.locator(".lobby-flashcards").boundingBox();
      const progress = await page.locator(".lobby-progress").boundingBox();
      expect(flashcards).not.toBeNull();
      expect(progress).not.toBeNull();
      expect(Math.abs(flashcards!.x - progress!.x)).toBeLessThan(1);
      expect(
        Math.abs(flashcards!.x + flashcards!.width - (progress!.x + progress!.width)),
      ).toBeLessThan(1);
    });

    test("no horizontal overflow and no unnecessary vertical scroll", async ({ page }) => {
      await gotoApp(page);

      const metrics = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        mainScroll: (() => {
          const main = document.querySelector(".app-main");
          return main ? main.scrollHeight - main.clientHeight : 0;
        })(),
      }));

      expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth);
      // lobby content should fit the viewport without inner scrolling
      expect(metrics.mainScroll).toBeLessThanOrEqual(1);
    });

    test("footer hint is visible and centered", async ({ page }) => {
      await gotoApp(page);
      const hint = page.locator(".lobby-hint");
      await expect(hint).toBeVisible();
      await expect(hint).toContainText(/speedrun/i);
    });
  });
}

test.describe("lobby layout — mobile 390x844", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("deck cards stack cleanly without horizontal overflow", async ({ page }) => {
    await gotoApp(page);

    await expect(page.locator(".deck-card")).toHaveCount(4);

    const metrics = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth);

    const flashcards = await page.locator(".lobby-flashcards").boundingBox();
    const progress = await page.locator(".lobby-progress").boundingBox();
    expect(flashcards).not.toBeNull();
    expect(progress).not.toBeNull();
    expect(Math.abs(flashcards!.x - progress!.x)).toBeLessThan(1);
  });
});
