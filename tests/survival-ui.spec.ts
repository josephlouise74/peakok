import { expect, test, type Page } from "@playwright/test";
import { gotoApp } from "./helpers";

/**
 * Regression coverage for the Survival/Flashcards setup CTA contrast bug:
 * `.survival-setup__start` / `.flashcard-setup__start` are `.btn-primary`
 * elements that previously overrode `background` with `var(--background)`,
 * leaving accent-foreground text on a page-colored button (invisible label).
 * Also covers `.segmented__btn.is-active` using the AA-safe `--accent-text`
 * token instead of `--accent`.
 */

async function cssVar(page: Page, name: string): Promise<string> {
  return page.evaluate((n) => {
    const v = getComputedStyle(document.documentElement).getPropertyValue(n).trim();
    // resolve color-mix-free vars only; tokens here are plain hex/rgb
    return v;
  }, name);
}

function toRgb(color: string): [number, number, number] {
  const m = color.match(/rgba?\(([^)]+)\)/);
  if (m) {
    const parts = m[1].split(",").map((p) => parseFloat(p));
    return [parts[0], parts[1], parts[2]];
  }
  // color-mix() resolves to color(srgb r g b) with 0-1 components
  const sc = color.match(/color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\)/);
  if (sc) {
    return [parseFloat(sc[1]) * 255, parseFloat(sc[2]) * 255, parseFloat(sc[3]) * 255];
  }
  const hex = color.trim();
  if (hex.startsWith("#")) {
    const full =
      hex.length === 4
        ? "#" +
          hex
            .slice(1)
            .split("")
            .map((c) => c + c)
            .join("")
        : hex;
    return [
      parseInt(full.slice(1, 3), 16),
      parseInt(full.slice(3, 5), 16),
      parseInt(full.slice(5, 7), 16),
    ];
  }
  throw new Error(`unhandled color: ${color}`);
}

function luminance([r, g, b]: [number, number, number]): number {
  const f = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

function contrast(fg: string, bg: string): number {
  const [l1, l2] = [luminance(toRgb(fg)), luminance(toRgb(bg))].sort((a, b) => b - a);
  return (l1 + 0.05) / (l2 + 0.05);
}

/** Assert a button's label meets WCAG AA 4.5:1 against its own background. */
async function expectReadableButton(page: Page, selector: string) {
  const metrics = await page
    .locator(selector)
    .first()
    .evaluate((el) => {
      const cs = getComputedStyle(el);
      return { color: cs.color, backgroundColor: cs.backgroundColor, text: el.textContent };
    });
  expect(metrics.text?.trim().length).toBeGreaterThan(0);
  const ratio = contrast(metrics.color, metrics.backgroundColor);
  expect(
    ratio,
    `${selector} "${metrics.text?.trim()}" contrast ${ratio.toFixed(2)}:1 ` +
      `(color ${metrics.color} on ${metrics.backgroundColor})`,
  ).toBeGreaterThanOrEqual(4.5);
}

async function openDeck(page: Page) {
  await gotoApp(page);
  await page.locator(".deck-card").first().click();
}

function modeCard(page: Page, name: string) {
  return page.locator(`.mode-card:has(.mode-card__name:text-is("${name}"))`);
}

test.describe("survival setup button contrast", () => {
  test("Start Survival label is readable and not clipped", async ({ page }) => {
    await openDeck(page);
    await modeCard(page, "Survival").click();

    const start = page.locator(".survival-setup__start");
    await expect(start).toBeVisible();
    await expect(start).toContainText(/start survival/i);

    await expectReadableButton(page, ".survival-setup__start");

    // sticky CTA must sit inside the viewport, not under an overlay
    const box = await start.boundingBox();
    expect(box).not.toBeNull();
    const viewport = page.viewportSize();
    expect(box!.y + box!.height).toBeLessThanOrEqual(viewport!.height + 1);
  });

  test("segmented active option uses accent-text token", async ({ page }) => {
    await openDeck(page);
    await modeCard(page, "Survival").click();

    const active = page.locator(".segmented__btn.is-active").first();
    await expect(active).toBeVisible();

    const [color, accentText, accent] = await Promise.all([
      active.evaluate((el) => getComputedStyle(el).color),
      cssVar(page, "--accent-text"),
      cssVar(page, "--accent"),
    ]);

    // active label must resolve to the AA-safe token, not raw --accent
    expect(toRgb(color)).toEqual(toRgb(accentText));
    expect(toRgb(color)).not.toEqual(toRgb(accent));
  });

  test("all setup segmented labels are readable in both states", async ({ page }) => {
    await openDeck(page);
    await modeCard(page, "Survival").click();

    const buttons = page.locator("main.screen .segmented__btn");
    const count = await buttons.count();
    expect(count).toBeGreaterThan(3);
    for (let i = 0; i < count; i++) {
      await expectReadableButton(page, `main.screen .segmented__btn >> nth=${i}`);
    }
  });
});

test.describe("survival setup button contrast — mobile", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("Start Survival stays visible and readable at mobile width", async ({ page }) => {
    await openDeck(page);
    await modeCard(page, "Survival").click();

    const start = page.locator(".survival-setup__start");
    await expect(start).toBeVisible();
    await expect(start).toContainText(/start survival/i);
    await expectReadableButton(page, ".survival-setup__start");

    const box = await start.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(390 + 1);
  });
});

test.describe("flashcard setup button contrast", () => {
  test("Start Flashcards label is readable", async ({ page }) => {
    await openDeck(page);
    await modeCard(page, "Flashcards").click();

    const start = page.locator(".flashcard-setup__start");
    await expect(start).toBeVisible();
    await expectReadableButton(page, ".flashcard-setup__start");
  });
});
