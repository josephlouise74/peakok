import { expect, test, type Page } from "@playwright/test";
import { config as loadEnv } from "@dotenvx/dotenvx";
import { gotoApp } from "./helpers";

/**
 * Multiplayer match history E2E — real backend (rooms-api history actions).
 *
 * Plays one full match through the UI as a disposable anonymous guest, then
 * walks the three-level archive: My Match History → Room History → Match
 * Details, verifying standings and question review come from persisted
 * records. Disposable rooms expire on their own; host leaves at the end.
 *
 * NOTE: chromium only — two full browser contexts, same constraint as
 * multiplayer.spec.ts. Anonymous-auth rate limits apply: do not run
 * repeatedly in a short window.
 */

loadEnv({ path: [".env.local", ".env"] });

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";
const HAS_BACKEND = Boolean(SUPABASE_URL && SUPABASE_KEY);

async function answerAllQuestions(page: Page, maxClicks = 40) {
  for (let i = 0; i < maxClicks; i++) {
    if (
      await page
        .locator(".mp-results__title")
        .isVisible()
        .catch(() => false)
    )
      return;
    const option = page.locator(".mp-option:not([disabled])").first();
    if (!(await option.isVisible().catch(() => false))) {
      await page.waitForTimeout(400);
      continue;
    }
    await option.click();
    await page.waitForTimeout(900);
  }
  throw new Error("answerAllQuestions: did not finish within click budget");
}

test.describe("multiplayer match history (real backend)", () => {
  test.skip(!HAS_BACKEND, "Supabase env not configured");
  test.setTimeout(300_000);

  test("played match appears in history, room archive, and match detail", async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "desktop chromium only");

    // --- host creates room, guest joins, both play a 10-question match ---
    const hostCtx = await browser.newContext();
    const host = await hostCtx.newPage();
    await gotoApp(host);
    await host.getByRole("button", { name: /play with friends/i }).click();
    await host.getByRole("button", { name: /create room/i }).click();
    await host.getByLabel(/room name/i).fill("History E2E");
    await host.locator(".mp-field", { hasText: "Questions" }).locator("select").selectOption("10");
    await host.getByRole("button", { name: /^create room$/i }).click();
    await expect(host.locator(".mp-code")).toBeVisible({ timeout: 30_000 });
    const code = (await host.locator(".mp-code").innerText()).trim();

    const guestCtx = await browser.newContext();
    const guest = await guestCtx.newPage();
    await gotoApp(guest, `/?room=${code}`);
    await expect(guest.getByRole("heading", { name: "Join room" })).toBeVisible({
      timeout: 30_000,
    });
    await guest.getByRole("button", { name: /^join room$/i }).click();
    for (const p of [host, guest]) {
      await expect(p.locator(".mp-member")).toHaveCount(2, { timeout: 45_000 });
    }

    await host.getByRole("button", { name: /start match/i }).click();
    for (const p of [host, guest]) {
      await expect(p.locator(".mp-question__prompt")).toBeVisible({ timeout: 20_000 });
    }
    await Promise.all([answerAllQuestions(host), answerAllQuestions(guest)]);
    for (const p of [host, guest]) {
      await expect(p.locator(".mp-results__title")).toBeVisible({ timeout: 30_000 });
    }

    // --- host: results → back to lobby → session history → match history ---
    await host.getByRole("button", { name: /back to lobby/i }).click();
    await host
      .getByRole("button", { name: /progress/i })
      .first()
      .click();
    await host.getByRole("button", { name: /session history/i }).click();
    await host.getByRole("button", { name: /multiplayer matches/i }).click();
    await expect(host.getByRole("heading", { name: "Match history" })).toBeVisible({
      timeout: 15_000,
    });

    // level 1: my matches — the just-played match is listed
    const card = host.locator(".mp-hist-card").first();
    await expect(card).toBeVisible({ timeout: 15_000 });
    await expect(card).toContainText("History E2E");
    await expect(card).toContainText("Match #1");
    await expect(card).toContainText("Completed");
    await expect(card).toContainText("10 questions");
    await expect(card).toContainText("2 players");
    await expect(card).toContainText(/You:.*pts/);

    // segment filter chips: exactly one carries .is-active + aria-pressed —
    // regression guard for the glued `tactileis-active` className bug
    const filterGroup = host.getByRole("group", { name: "Filter matches" });
    const allChip = filterGroup.getByRole("button", { name: "All", exact: true });
    const winsChip = filterGroup.getByRole("button", { name: "Wins", exact: true });
    await expect(allChip).toHaveClass(/is-active/);
    await expect(allChip).toHaveAttribute("aria-pressed", "true");
    await winsChip.click();
    await expect(winsChip).toHaveClass(/is-active/);
    await expect(winsChip).toHaveAttribute("aria-pressed", "true");
    await expect(allChip).not.toHaveClass(/is-active/);
    await allChip.click();
    await expect(allChip).toHaveClass(/is-active/);

    // level 2: room archive via the room name
    await card.getByRole("button", { name: /History E2E/ }).click();
    await expect(host.getByRole("heading", { name: "History E2E" })).toBeVisible({
      timeout: 15_000,
    });
    await expect(host.locator(".mp-hist-stats")).toContainText("1 matches");
    const timeline = host.locator(".mp-hist-timeline").first();
    await expect(timeline).toContainText("Match #1");

    // level 3: match detail — standings + question review from stored data
    await timeline.click();
    await expect(host.getByText("Final standings")).toBeVisible({ timeout: 15_000 });
    await expect(host.locator(".mp-results__list li")).toHaveCount(2, { timeout: 45_000 });
    await expect(host.locator(".mp-results__list li").first()).toContainText("#1");
    const review = host.locator(".mp-review__item");
    await expect(review).toHaveCount(10, { timeout: 10_000 });
    await expect(review.first()).toContainText("Answer:");

    // back navigation returns to the room archive
    await host.getByRole("button", { name: "Room history", exact: true }).click();
    await expect(host.locator(".mp-hist-timeline")).toHaveCount(1);

    // guest sees the same archive (they participated)
    await guest.getByRole("button", { name: /back to lobby/i }).click();
    await guest
      .getByRole("button", { name: /progress/i })
      .first()
      .click();
    await guest.getByRole("button", { name: /session history/i }).click();
    await guest.getByRole("button", { name: /multiplayer matches/i }).click();
    await expect(guest.locator(".mp-hist-card").first()).toContainText("History E2E", {
      timeout: 15_000,
    });

    // rooms expire on their own; no explicit cleanup needed (same as
    // multiplayer.spec.ts — disposable anonymous rooms)
    await hostCtx.close();
    await guestCtx.close();
  });
});
