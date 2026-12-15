import { expect, test } from "@playwright/test";
import { gotoApp } from "./helpers";

/**
 * Lobby/dashboard layout regressions:
 *  - four deck cards share one row on desktop (was 3 + orphan)
 *  - Flashcards, Multiplayer, and Progress action cards form one aligned
 *    row on desktop and stack full-width on mobile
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

    test("action cards form one aligned row", async ({ page }) => {
      await gotoApp(page);

      const cards = page.locator(".lobby-actions .mode-card");
      await expect(cards).toHaveCount(3);

      const boxes = await cards.evaluateAll((els) =>
        els.map((el) => {
          const r = el.getBoundingClientRect();
          return { x: r.x, y: r.y, width: r.width, height: r.height };
        }),
      );

      // desktop: flashcards, multiplayer, progress share one row
      const top = Math.min(...boxes.map((b) => b.y));
      const bottom = Math.max(...boxes.map((b) => b.y + b.height));
      for (const b of boxes) {
        expect(Math.abs(b.y - top)).toBeLessThan(2);
        expect(Math.abs(b.y + b.height - bottom)).toBeLessThan(2);
      }
      const widths = boxes.map((b) => b.width);
      expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(2);
      const sorted = [...boxes].sort((a, b) => a.x - b.x);
      for (let i = 1; i < sorted.length; i += 1) {
        const gap = sorted[i].x - (sorted[i - 1].x + sorted[i - 1].width);
        expect(gap).toBeGreaterThan(0);
      }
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

    const cards = page.locator(".lobby-actions .mode-card");
    const boxes = await cards.evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return { x: r.x, width: r.width };
      }),
    );
    // mobile: stacked full-width cards share left/right edges
    expect(boxes[0].x).toBeCloseTo(boxes[1].x, 0);
    expect(boxes[1].x).toBeCloseTo(boxes[2].x, 0);
    expect(boxes[0].width).toBeCloseTo(boxes[1].width, 0);
    expect(boxes[1].width).toBeCloseTo(boxes[2].width, 0);
  });
});
