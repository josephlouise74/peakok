// DOM-level responsive audit for mp history screens — measures inner
// horizontal overflow per key container (catches clipping that page-level
// scrollWidth misses) and minimum tap-target sizes.
import { chromium } from "@playwright/test";

// reuse the same fixtures/route mock as mp-history-shots.mjs
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
const here = dirname(fileURLToPath(import.meta.url));
const src = await import("node:fs").then((fs) =>
  fs.readFileSync(join(here, "mp-history-shots.mjs"), "utf8"),
);
// extract fixture + mock by evaluating the file up to the browser launch
const cut = src.indexOf("const browser = await chromium.launch()");
const harness = src.slice(0, cut).replace(/^import .*$/gm, "");
const fn = new Function(
  "mkdirSync",
  `${harness}; return { MATCHES, ROOM_ARCHIVE, matchDetail, mockRoomsApi, gotoHistory };`,
);
const { mkdirSync } = await import("node:fs");
const { mockRoomsApi, gotoHistory } = fn(mkdirSync);

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 320, height: 720 } });
const page = await ctx.newPage();
await mockRoomsApi(page);

async function audit(label) {
  const res = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const all = [];
    document.querySelectorAll("body *").forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.right > vw + 2) {
        all.push({
          el,
          right: Math.round(r.right),
          w: Math.round(r.width),
          txt: (el.textContent || "").trim().slice(0, 40),
        });
      }
    });
    // keep only deepest offenders (no ancestor also listed)
    const set = new Set(all.map((x) => x.el));
    const leaves = all.filter((x) => ![...x.el.children].some((c) => set.has(c)));
    leaves.sort((a, b) => b.right - a.right);
    const bad = leaves.slice(0, 15).map(
      (x) =>
        `${x.el.tagName.toLowerCase()}.${[...x.el.classList].join(".")} right=${x.right} w=${x.w} "${x.txt}"`,
    );
    return {
      pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      bad,
    };
  });
  console.log(`\n== ${label} == pageOverflow=${res.pageOverflow}px`);
  res.bad.forEach((b) => console.log("  overflow:", b));
  if (res.bad.length === 0) console.log("  no inner overflow");
}

await gotoHistory(page);
await page.locator(".mp-hist-card").first().waitFor({ timeout: 30000 });
await audit("my matches @320");

await page.getByRole("button", { name: "Japanese Buddies" }).first().dispatchEvent("click");
await page.getByRole("heading", { name: "Japanese Buddies" }).waitFor();
await page.waitForTimeout(300);
await audit("room history @320");

await page.locator(".mp-hist-timeline").first().dispatchEvent("click");
await page.getByText("Final standings").waitFor();
await page.waitForTimeout(300);
await audit("match detail @320");

// tap targets on the detail footer
const small = await page.evaluate(() => {
  const out = [];
  document.querySelectorAll(".mp-history button, .mp-history a").forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.height > 0 && r.height < 40) out.push(`${el.textContent.trim().slice(0, 30)} h=${Math.round(r.height)}`);
  });
  return out;
});
console.log("\nsub-40px targets:", small.length ? small : "none");
await browser.close();
