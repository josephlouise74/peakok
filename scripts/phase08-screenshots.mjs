// Phase 08 bounded screenshot QA — static/local views only (no backend calls).
// Usage: node scripts/phase08-screenshots.mjs  (expects `npx serve out -l 3000` running)
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";

const BASE = "http://localhost:3000";
const OUT = "test-results/phase08-shots";
const WIDTHS = [320, 360, 375, 390, 412, 430, 768, 1024, 1280, 1440];

const views = [
  { name: "menu", path: "/", ready: (p) => p.getByRole("button", { name: /continue as guest/i }) },
];

async function dismissConsent(page) {
  const deny = page.getByRole("button", { name: /decline/i });
  if (await deny.count())
    await deny
      .first()
      .click()
      .catch(() => {});
}

const browser = await chromium.launch();
const results = [];

for (const width of WIDTHS) {
  for (const theme of ["light", "dark"]) {
    const ctx = await browser.newContext({
      viewport: { width, height: 800 },
      colorScheme: theme,
      reducedMotion: "no-preference",
    });
    const page = await ctx.newPage();
    console.log(`goto ${width}/${theme} ...`);
    await page
      .goto(BASE + "/", { waitUntil: "domcontentloaded", timeout: 30000 })
      .catch((e) => console.log(`  goto warn: ${e.message.split("\n")[0]}`));
    await page.waitForLoadState("load", { timeout: 15000 }).catch(() => {});
    console.log(`  readyState=${await page.evaluate(() => document.readyState).catch(() => "?")}`);
    await dismissConsent(page);
    const guest = page.getByRole("button", { name: /continue as guest/i });
    if (await guest.count()) {
      await guest
        .first()
        .click()
        .catch(() => {});
      await page.waitForTimeout(800);
    }
    const dir = `${OUT}/menu-${width}-${theme}`;
    mkdirSync(dir, { recursive: true });
    await page.screenshot({ path: `${dir}/menu.png`, fullPage: true });
    const metrics = await page.evaluate(() => ({
      scrollW: document.documentElement.scrollWidth,
      clientW: document.documentElement.clientWidth,
      hOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    }));
    results.push({ view: "menu", width, theme, ...metrics });
    await ctx.close();
  }
}

// reduced-motion spot checks at 390px
for (const theme of ["light", "dark"]) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    colorScheme: theme,
    reducedMotion: "reduce",
  });
  const page = await ctx.newPage();
  await page.goto(BASE + "/", { waitUntil: "domcontentloaded", timeout: 20000 });
  await page.waitForLoadState("load", { timeout: 15000 }).catch(() => {});
  await dismissConsent(page);
  const guest = page.getByRole("button", { name: /continue as guest/i });
  if (await guest.count()) {
    await guest
      .first()
      .click()
      .catch(() => {});
    await page.waitForTimeout(800);
  }
  const dir = `${OUT}/menu-390-${theme}-rm`;
  mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: `${dir}/menu.png`, fullPage: true });
  await ctx.close();
}

await browser.close();
console.log(JSON.stringify(results, null, 1));
