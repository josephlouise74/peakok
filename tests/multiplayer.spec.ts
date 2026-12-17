import { expect, test, type Page } from "@playwright/test";
import { config as loadEnv } from "@dotenvx/dotenvx";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { buildMpQuestions } from "../src/game/mpQuestions";
import { HIRAGANA_ENTRIES } from "../src/data/hiragana";
import { gotoApp } from "./helpers";
import { CONSENT_DENIED_STATE } from "./storage-state";

/**
 * Multiplayer E2E — real backend (rooms-api + Postgres + private Realtime).
 *
 * There is no staging Supabase project (free-tier org is at its 2-project
 * limit and there is no Docker for a local stack), so these specs create
 * DISPOSABLE rooms on the production project and clean them up via
 * leave_room (host leave cancels the room; rooms also expire on their own).
 * Identities: anonymous guest sign-ins plus one dedicated test account
 * (`MP_E2E_EMAIL`/`MP_E2E_PASSWORD` in .env.local — a real email+password
 * user created for E2E; the app UI only offers Google/email-OTP so the
 * account is exercised at API level). No real user records are touched.
 *
 * NOTE: run only on desktop chromium — the workflow spawns two full browser
 * contexts and would be wasteful/flaky on mobile projects.
 */

loadEnv({ path: [".env.local", ".env"] });

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";
const MP_E2E_EMAIL = process.env.MP_E2E_EMAIL ?? "";
const MP_E2E_PASSWORD = process.env.MP_E2E_PASSWORD ?? "";
const HAS_BACKEND = Boolean(SUPABASE_URL && SUPABASE_KEY);

/* ------------------------------ API helpers ------------------------------ */

async function anonClient(): Promise<SupabaseClient> {
  const client = createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await client.auth.signInAnonymously();
  if (error) throw error;
  return client;
}

/** Dedicated email+password test account (MP_E2E_* env). Returns null when
 *  not configured so specs can skip cleanly. */
async function accountClient(): Promise<SupabaseClient | null> {
  if (!MP_E2E_EMAIL || !MP_E2E_PASSWORD) return null;
  const client = createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.signInWithPassword({
    email: MP_E2E_EMAIL,
    password: MP_E2E_PASSWORD,
  });
  if (error || !data.session) return null;
  return client;
}

async function api<T = Record<string, unknown>>(
  client: SupabaseClient | null,
  body: Record<string, unknown>,
): Promise<{ status: number; body: T }> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (client) {
    const { data } = await client.auth.getSession();
    if (data.session) headers.authorization = `Bearer ${data.session.access_token}`;
  }
  const res = await fetch(`${SUPABASE_URL}/functions/v1/rooms-api`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as T };
}

interface CreatedRoom {
  id: string;
  code: string;
}

async function createRoom(
  client: SupabaseClient,
  opts: {
    passcode?: string;
    maxPlayers?: number;
    questionCount?: number;
    requireReady?: boolean;
  } = {},
): Promise<CreatedRoom> {
  const { status, body } = await api<{ room?: CreatedRoom; error?: string }>(client, {
    action: "create_room",
    name: "E2E Room",
    deckId: "hiragana",
    questionCount: opts.questionCount ?? 10,
    maxPlayers: opts.maxPlayers ?? 4,
    passcode: opts.passcode,
    requireReady: opts.requireReady,
    displayName: "Host",
  });
  expect(status, JSON.stringify(body)).toBe(200);
  return body.room as CreatedRoom;
}

async function joinRoom(client: SupabaseClient, code: string, passcode?: string) {
  return api(client, { action: "join_room", code, passcode, displayName: "Guest" });
}

async function cleanup(client: SupabaseClient, roomId: string) {
  await api(client, { action: "leave_room", roomId }).catch(() => {});
}

/** No horizontal overflow — responsive QA probe for mp screens. */
async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, "page must not overflow horizontally").toBeLessThanOrEqual(0);
}

/* ------------------------------ UI helpers ------------------------------- */

async function answerAllQuestions(page: Page, maxClicks = 40) {
  for (let i = 0; i < maxClicks; i++) {
    // finished states
    if (
      await page
        .locator(".mp-results__title")
        .isVisible()
        .catch(() => false)
    )
      return;
    if (
      await page
        .getByText("Finished — waiting for others")
        .isVisible()
        .catch(() => false)
    ) {
      // still must keep answering? no — finishedWaiting means done
      return;
    }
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

/** Type Romaji variant: the prompt is a kana glyph; the correct romaji is
 *  public deck data (the accepted set is server-side, but the canonical
 *  romaji is always accepted). */
const HIRAGANA_ROMAJI = new Map(HIRAGANA_ENTRIES.map((e) => [e.kana, e.romaji]));

async function answerAllTyped(page: Page, maxClicks = 40) {
  for (let i = 0; i < maxClicks; i++) {
    if (
      await page
        .locator(".mp-results__title")
        .isVisible()
        .catch(() => false)
    )
      return;
    if (
      await page
        .getByText("Finished — waiting for others")
        .isVisible()
        .catch(() => false)
    )
      return;
    const form = page.locator(".mp-type-form");
    if (!(await form.isVisible().catch(() => false))) {
      await page.waitForTimeout(400);
      continue;
    }
    const glyph = (await page.locator(".mp-question__prompt").innerText()).trim();
    const romaji = HIRAGANA_ROMAJI.get(glyph);
    if (!romaji) throw new Error(`answerAllTyped: no romaji mapping for prompt "${glyph}"`);
    // bounded waits: the form unmounts during the feedback beat and on the
    // results transition — an unbounded fill would retry forever after the
    // match ends
    await form
      .locator("input")
      .fill(romaji, { timeout: 3000 })
      .catch(() => {});
    if (!(await form.isVisible().catch(() => false))) continue;
    await form
      .getByRole("button", { name: /^answer$/i })
      .click({ timeout: 3000 })
      .catch(() => {});
    await page.waitForTimeout(900);
  }
  throw new Error("answerAllTyped: did not finish within click budget");
}

/* --------------------------------- tests ---------------------------------- */

test.describe("multiplayer workflow (real backend, 2 browser contexts)", () => {
  test.skip(!HAS_BACKEND, "Supabase env not configured");
  test.setTimeout(300_000);

  test("host creates, guest joins via invite link, both race to results", async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "desktop chromium only");
    // --- host: lobby → multiplayer home → create room ---
    const hostCtx = await browser.newContext({ storageState: CONSENT_DENIED_STATE });
    const host = await hostCtx.newPage();
    await gotoApp(host);
    await host.getByRole("button", { name: /play with friends/i }).click();
    await expect(host.getByRole("heading", { name: "Play with friends" })).toBeVisible();
    await host.getByRole("button", { name: /create room/i }).click();
    await host.getByLabel(/room name/i).fill("E2E Cup");
    // 10 questions for speed
    await host.locator(".mp-field", { hasText: "Questions" }).locator("select").selectOption("10");
    await host.getByRole("button", { name: /^create room$/i }).click();

    // lobby: grab the room code
    await expect(host.locator(".mp-code")).toBeVisible({ timeout: 15_000 });
    const code = (await host.locator(".mp-code").innerText()).trim();
    expect(code).toMatch(/^[A-Z2-9]{8}$/);
    // invite link must not leak passcode/token — code only
    const inviteText = await host.locator(".mp-lobby .lobby-hint code").innerText();
    expect(inviteText).toContain(`room=${code}`);
    expect(inviteText).not.toMatch(/passcode|token|key=/i);

    // --- guest: fresh context, opens invite deep link ---
    const guestCtx = await browser.newContext({ storageState: CONSENT_DENIED_STATE });
    const guest = await guestCtx.newPage();
    await gotoApp(guest, `/?room=${code}`);
    // deep link lands on join view with room preview
    await expect(guest.getByRole("heading", { name: "Join room" })).toBeVisible({
      timeout: 15_000,
    });
    await expect(guest.locator(".mp-preview")).toContainText("E2E Cup", { timeout: 15_000 });
    await guest.getByRole("button", { name: /^join room$/i }).click();

    // both lobby views agree: 2 players, same code
    for (const p of [host, guest]) {
      await expect(p.locator(".mp-code")).toHaveText(code);
      await expect(p.locator(".mp-member")).toHaveCount(2, { timeout: 45_000 });
      await expect(p.getByText(/2\/4 players/)).toBeVisible();
    }
    // non-host must not see Start match
    await expect(guest.getByRole("button", { name: /start match/i })).toHaveCount(0);
    await expect(host.getByRole("button", { name: /start match/i })).toBeVisible();

    // --- start match ---
    await host.getByRole("button", { name: /start match/i }).click();
    for (const p of [host, guest]) {
      await expect(p.locator(".mp-match")).toBeVisible({ timeout: 20_000 });
      // prompt appears only after the 3-2-1-GO countdown (~4s) — allow for it
      await expect(p.locator(".mp-question__prompt")).toBeVisible({ timeout: 20_000 });
      await expect(p.locator(".mp-option").first()).toBeVisible();
      // HUD shows progress + timer
      await expect(p.locator(".mp-match__hud")).toContainText("Q 1/10");
    }
    // both clients render the SAME first question (shared canonical sequence)
    const hostQ = await host.locator(".mp-question__prompt").innerText();
    const guestQ = await guest.locator(".mp-question__prompt").innerText();
    expect(hostQ).toBe(guestQ);

    // --- race: both answer independently ---
    await Promise.all([answerAllQuestions(host), answerAllQuestions(guest)]);

    // --- results ---
    for (const p of [host, guest]) {
      await expect(p.locator(".mp-results__title")).toBeVisible({ timeout: 30_000 });
      await expect(p.locator(".mp-results__list li")).toHaveCount(2, { timeout: 45_000 });
      await expect(p.locator(".mp-results__list li").first()).toContainText("#1");
    }

    await hostCtx.close();
    await guestCtx.close();
  });

  test("rematch returns both players to lobby and starts a fresh match", async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "desktop chromium only");
    test.setTimeout(300_000);

    // --- host creates, guest joins, both play a full 10-question match ---
    const hostCtx = await browser.newContext({ storageState: CONSENT_DENIED_STATE });
    const host = await hostCtx.newPage();
    await gotoApp(host);
    await host.getByRole("button", { name: /play with friends/i }).click();
    await host.getByRole("button", { name: /create room/i }).click();
    await host.getByLabel(/room name/i).fill("Rematch E2E");
    await host.locator(".mp-field", { hasText: "Questions" }).locator("select").selectOption("10");
    await host.getByRole("button", { name: /^create room$/i }).click();
    await expect(host.locator(".mp-code")).toBeVisible({ timeout: 15_000 });
    const code = (await host.locator(".mp-code").innerText()).trim();

    const guestCtx = await browser.newContext({ storageState: CONSENT_DENIED_STATE });
    const guest = await guestCtx.newPage();
    await gotoApp(guest, `/?room=${code}`);
    await expect(guest.getByRole("heading", { name: "Join room" })).toBeVisible({
      timeout: 15_000,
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

    // --- host triggers rematch; BOTH clients must land in the room lobby ---
    await host.getByRole("button", { name: /play again/i }).click();
    for (const p of [host, guest]) {
      // guest reaches the lobby via the server lobby broadcast (or poll
      // fallback) WITHOUT clicking anything — the old results screen must
      // not linger with a dead match payload. 45s covers the degraded-path
      // reconciliation poll.
      await expect(p.locator(".mp-lobby")).toBeVisible({ timeout: 45_000 });
      await expect(p.locator(".mp-member")).toHaveCount(2, { timeout: 45_000 });
      await expect(p.locator(".mp-question__prompt")).toHaveCount(0);
      // readiness fully reset — nobody carries a ready flag into the rematch
      await expect(p.getByText(/0 of 2 ready/)).toBeVisible();
    }
    // permission split: guest sees the waiting hint, host sees the controls
    await expect(guest.getByText(/waiting for the host to start/i)).toBeVisible();
    await expect(host.getByRole("button", { name: /start match/i })).toBeVisible();
    await expect(guest.getByRole("button", { name: /start match/i })).toHaveCount(0);

    // --- host starts match 2: fresh questions, zeroed score, playable ---
    await host.getByRole("button", { name: /start match/i }).click();
    for (const p of [host, guest]) {
      await expect(p.locator(".mp-question__prompt")).toBeVisible({ timeout: 20_000 });
      await expect(p.locator(".mp-match__hud")).toContainText("Q 1/10");
      await expect(p.locator(".mp-match__hud")).toContainText("0 pts");
      await expect(p.locator(".mp-match__hud")).toContainText("0 correct");
    }
    // both clients can actually answer — proves no stale terminal
    // myPlayer.status or old question set survived the rematch
    await Promise.all([
      host.locator(".mp-option").first().click(),
      guest.locator(".mp-option").first().click(),
    ]);
    for (const p of [host, guest]) {
      await expect(p.locator(".mp-feedback")).toBeVisible({ timeout: 20_000 });
    }

    await hostCtx.close();
    await guestCtx.close();
  });

  test("answer pending state is immediate; peer standings arrive via realtime, not polling", async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "desktop chromium only");
    test.setTimeout(240_000);
    const metrics: Record<string, number> = {};
    const note = (k: string, v: number) => {
      metrics[k] = v;
      testInfo.annotations.push({ type: "metric", description: `${k}=${v}ms` });
    };

    const hostCtx = await browser.newContext({ storageState: CONSENT_DENIED_STATE });
    const host = await hostCtx.newPage();
    const guestCtx = await browser.newContext({ storageState: CONSENT_DENIED_STATE });
    const guest = await guestCtx.newPage();

    // instrument the OBSERVER (guest): room_state reconciliation polls can be
    // aborted on demand, and realtime broadcast frames are captured. If peer
    // standings still update while polls are dead, delivery is Realtime-only.
    let blockPolls = false;
    const realtimeFrames: string[] = [];
    await guest.route("**/functions/v1/rooms-api", async (route) => {
      try {
        const body = route.request().postDataJSON() as { action?: string };
        if (body?.action === "room_state" && blockPolls) {
          await route.abort();
          return;
        }
      } catch {
        // non-JSON or unreadable body — let it through
      }
      await route.continue();
    });
    await guest.routeWebSocket(/\/realtime\/v1\/websocket/, (ws) => {
      // routeWebSocket does NOT pass traffic through automatically — must
      // connect to the real server and forward both directions.
      const server = ws.connectToServer();
      ws.onMessage((message) => server.send(message));
      server.onMessage((message) => {
        const s = typeof message === "string" ? message : message.toString("utf8");
        if (s.includes("standings") || s.includes("match_end")) {
          realtimeFrames.push(s.slice(0, 300));
        }
        ws.send(message);
      });
    });

    // --- setup: host creates, guest joins via invite link, host starts ---
    await gotoApp(host);
    await host.getByRole("button", { name: /play with friends/i }).click();
    await host.getByRole("button", { name: /create room/i }).click();
    await host.locator(".mp-field", { hasText: "Questions" }).locator("select").selectOption("10");
    await host.getByRole("button", { name: /^create room$/i }).click();
    await expect(host.locator(".mp-code")).toBeVisible({ timeout: 15_000 });
    const code = (await host.locator(".mp-code").innerText()).trim();

    await gotoApp(guest, `/?room=${code}`);
    await expect(guest.getByRole("heading", { name: "Join room" })).toBeVisible({
      timeout: 15_000,
    });
    await guest.getByRole("button", { name: /^join room$/i }).click();
    await expect(guest.locator(".mp-member")).toHaveCount(2, { timeout: 45_000 });

    await host.getByRole("button", { name: /start match/i }).click();
    for (const p of [host, guest]) {
      await expect(p.locator(".mp-match")).toBeVisible({ timeout: 20_000 });
      await expect(p.locator(".mp-option").first()).toBeVisible();
    }

    // --- guest answers Q1: pending visual must appear fast ---
    // MutationObserver catches even sub-frame flashes that expect-polling
    // could theoretically miss.
    await guest.evaluate(() => {
      const w = window as unknown as {
        __pendingSeen?: boolean;
        __pendingAt?: number;
        __clickAt?: number;
      };
      w.__pendingSeen = false;
      w.__pendingAt = 0;
      w.__clickAt = 0;
      new MutationObserver(() => {
        if (document.querySelector(".mp-option--pending") && !w.__pendingSeen) {
          w.__pendingSeen = true;
          w.__pendingAt = performance.now();
        }
      }).observe(document.body, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ["class"],
      });
    });
    const gOpt = guest.locator(".mp-option").first();
    const g0 = Date.now();
    // stamp click time on the page clock — pending now resolves in ~200ms,
    // too fast for expect-polling to catch reliably; the observer record is
    // the authoritative "pending was shown" signal.
    await guest.evaluate(() => {
      (window as unknown as { __clickAt?: number }).__clickAt = performance.now();
    });
    await gOpt.click();
    // rapid second tap while pending must be ignored (buttons disabled)
    await gOpt.click({ timeout: 300 }).catch(() => {});
    await expect(guest.locator(".mp-feedback")).toBeVisible({ timeout: 20_000 });
    const pending = await guest.evaluate(() => {
      const w = window as unknown as {
        __pendingSeen?: boolean;
        __pendingAt?: number;
        __clickAt?: number;
      };
      return { seen: w.__pendingSeen === true, ms: (w.__pendingAt ?? 0) - (w.__clickAt ?? 0) };
    });
    expect(pending.seen, "pending option state must render after click").toBe(true);
    note("guestClickToPendingMs", Math.round(pending.ms));
    note("guestClickToFeedbackMs", Date.now() - g0);
    expect(pending.ms).toBeLessThan(1_000);

    // --- host answers Q1; guest must see peer progress via broadcast ---
    // Block the guest's reconciliation poll entirely: if standings still
    // update, delivery is proven to come from Realtime, not room_state.
    blockPolls = true;
    try {
      const h0 = Date.now();
      await host.locator(".mp-option").first().click();
      await expect(host.locator(".mp-feedback")).toBeVisible({ timeout: 20_000 });
      note("hostClickToFeedbackMs", Date.now() - h0);
      // host's row (:not(.is-self) — guest's own row is marked is-self) must
      // show answered_count=1 → "1/10" regardless of answer correctness
      await expect(
        guest.locator(".mp-standings li:not(.is-self)", { hasText: "1/10" }),
      ).toBeVisible({ timeout: 15_000 });
      note("peerUpdateAfterHostAnswerMs", Date.now() - h0);
    } finally {
      blockPolls = false;
    }
    expect(
      realtimeFrames.length,
      "expected a standings/match_end broadcast frame on the guest socket",
    ).toBeGreaterThan(0);
    console.log("[mp-perf]", JSON.stringify(metrics));

    await hostCtx.close();
    await guestCtx.close();
  });

  test("type romaji match — both players type answers through results", async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "desktop chromium only");
    test.setTimeout(300_000);

    const hostCtx = await browser.newContext({ storageState: CONSENT_DENIED_STATE });
    const host = await hostCtx.newPage();
    await gotoApp(host);
    await host.getByRole("button", { name: /play with friends/i }).click();
    await host.getByRole("button", { name: /create room/i }).click();
    await host.getByLabel(/room name/i).fill("Type E2E");
    // switch the room to Type Romaji — hiragana deck supports it
    await host
      .locator(".mp-field", { hasText: "Game mode" })
      .locator("select")
      .selectOption("typeRomaji");
    await host.locator(".mp-field", { hasText: "Questions" }).locator("select").selectOption("10");
    await host.getByRole("button", { name: /^create room$/i }).click();
    await expect(host.locator(".mp-code")).toBeVisible({ timeout: 15_000 });
    const code = (await host.locator(".mp-code").innerText()).trim();

    const guestCtx = await browser.newContext({ storageState: CONSENT_DENIED_STATE });
    const guest = await guestCtx.newPage();
    await gotoApp(guest, `/?room=${code}`);
    await expect(guest.getByRole("heading", { name: "Join room" })).toBeVisible({
      timeout: 15_000,
    });
    await guest.getByRole("button", { name: /^join room$/i }).click();
    for (const p of [host, guest]) {
      await expect(p.locator(".mp-member")).toHaveCount(2, { timeout: 45_000 });
    }

    await host.getByRole("button", { name: /start match/i }).click();
    for (const p of [host, guest]) {
      // typed mode renders the romaji form, never MC options
      await expect(p.locator(".mp-type-form input")).toBeVisible({ timeout: 20_000 });
      await expect(p.locator(".mp-option")).toHaveCount(0);
      await expect(p.locator(".mp-type-form input")).toHaveAttribute(
        "placeholder",
        "Type the romaji",
      );
    }

    // both players type the correct romaji for every prompt
    await Promise.all([answerAllTyped(host), answerAllTyped(guest)]);

    for (const p of [host, guest]) {
      await expect(p.locator(".mp-results__title")).toBeVisible({ timeout: 30_000 });
      await expect(p.locator(".mp-results__list li")).toHaveCount(2, { timeout: 45_000 });
      // every typed canonical romaji was accepted — full marks on the card
      await expect(p.locator(".mp-results")).toContainText("10 / 10 answered");
    }
    // learning review shows the typed answers + accepted romaji variants
    const review = host.locator(".mp-review__item");
    await expect(review.first()).toBeVisible({ timeout: 10_000 });
    await expect(review.first()).toContainText("Answer:");

    await hostCtx.close();
    await guestCtx.close();
  });

  test("host force-end marks idle player did-not-finish; rematch restores play", async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "desktop chromium only");
    test.setTimeout(300_000);

    const hostCtx = await browser.newContext({ storageState: CONSENT_DENIED_STATE });
    const host = await hostCtx.newPage();
    await gotoApp(host);
    await host.getByRole("button", { name: /play with friends/i }).click();
    await host.getByRole("button", { name: /create room/i }).click();
    await host.getByLabel(/room name/i).fill("Forfeit E2E");
    await host.locator(".mp-field", { hasText: "Questions" }).locator("select").selectOption("10");
    await host.getByRole("button", { name: /^create room$/i }).click();
    await expect(host.locator(".mp-code")).toBeVisible({ timeout: 15_000 });
    const code = (await host.locator(".mp-code").innerText()).trim();

    // guest runs the whole flow at mobile width + dark color-scheme +
    // reduced motion — responsive/a11y QA folded into the lifecycle test
    const guestCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      colorScheme: "dark",
      reducedMotion: "reduce",
      storageState: CONSENT_DENIED_STATE,
    });
    const guest = await guestCtx.newPage();
    await gotoApp(guest, `/?room=${code}`);
    await expect(guest.getByRole("heading", { name: "Join room" })).toBeVisible({
      timeout: 15_000,
    });
    await guest.getByRole("button", { name: /^join room$/i }).click();
    for (const p of [host, guest]) {
      await expect(p.locator(".mp-member")).toHaveCount(2, { timeout: 45_000 });
    }
    await expectNoHorizontalOverflow(guest);

    await host.getByRole("button", { name: /start match/i }).click();
    for (const p of [host, guest]) {
      await expect(p.locator(".mp-question__prompt")).toBeVisible({ timeout: 20_000 });
    }
    await expect(guest.locator("html")).toHaveAttribute("data-theme", "dark");
    await expectNoHorizontalOverflow(guest);

    // guest idles the whole match; host answers all 10 and finishes
    await answerAllQuestions(host);
    await expect(host.getByText("Finished — waiting for others")).toBeVisible({
      timeout: 15_000,
    });
    // match cannot auto-complete — guest is still active
    await expect(guest.locator(".mp-question__prompt")).toBeVisible();

    // host force-ends: guest's still-active row becomes forfeited
    await host.getByRole("button", { name: /^end match$/i }).click();
    await host.getByRole("button", { name: /yes, end match/i }).click();
    for (const p of [host, guest]) {
      await expect(p.locator(".mp-results__title")).toBeVisible({ timeout: 30_000 });
    }
    await expectNoHorizontalOverflow(guest);
    // guest's saved status is forfeited — the header is status-driven, so a
    // DNF player can never be shown a podium placement
    await expect(guest.locator(".mp-results__title")).toHaveText("You Forfeited");

    // rematch: the forfeited player is still a room member and returns to
    // the lobby with everyone else, then plays the next match
    await host.getByRole("button", { name: /play again/i }).click();
    for (const p of [host, guest]) {
      await expect(p.locator(".mp-lobby")).toBeVisible({ timeout: 45_000 });
      await expect(p.locator(".mp-member")).toHaveCount(2, { timeout: 45_000 });
      await expect(p.getByText(/0 of 2 ready/)).toBeVisible();
    }
    await expectNoHorizontalOverflow(guest);
    await host.getByRole("button", { name: /start match/i }).click();
    for (const p of [host, guest]) {
      await expect(p.locator(".mp-question__prompt")).toBeVisible({ timeout: 20_000 });
      await expect(p.locator(".mp-match__hud")).toContainText("Q 1/10");
    }
    await expectNoHorizontalOverflow(guest);
    // the previously-forfeited guest can answer again — no stale terminal
    // state survived the rematch
    await Promise.all([
      host.locator(".mp-option").first().click(),
      guest.locator(".mp-option").first().click(),
    ]);
    for (const p of [host, guest]) {
      await expect(p.locator(".mp-feedback")).toBeVisible({ timeout: 20_000 });
    }

    await hostCtx.close();
    await guestCtx.close();
  });
});

test.describe("rooms-api security matrix (node-side, disposable rooms)", () => {
  test.skip(!HAS_BACKEND, "Supabase env not configured");

  test("auth + membership + answer-integrity rejections", async ({}, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "desktop chromium only");
    test.setTimeout(180_000);
    // 1. unauthenticated
    {
      const { status } = await api(null, { action: "room_state", roomId: crypto.randomUUID() });
      expect([401, 403]).toContain(status);
    }
    // 2. invalid token
    {
      const res = await fetch(`${SUPABASE_URL}/functions/v1/rooms-api`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: "Bearer not-a-jwt" },
        body: JSON.stringify({ action: "room_state", roomId: crypto.randomUUID() }),
      });
      expect([401, 403]).toContain(res.status);
    }

    const host = await anonClient();
    const guest = await anonClient();
    const room = await createRoom(host, { maxPlayers: 2, questionCount: 10 });
    try {
      // 3. wrong passcode flow on a protected room
      const prot = await createRoom(host, { passcode: "secret1", maxPlayers: 4 });
      try {
        const bad = await joinRoom(guest, prot.code, "wrong1");
        expect(bad.status).not.toBe(200);
        const good = await joinRoom(guest, prot.code, "secret1");
        expect(good.status).toBe(200);
      } finally {
        await cleanup(guest, prot.id);
        await cleanup(host, prot.id);
      }

      // 4. capacity: maxPlayers=2 → third player rejected
      await joinRoom(guest, room.code);
      const third = await anonClient();
      const overflow = await joinRoom(third, room.code);
      expect(overflow.status).not.toBe(200);
      await cleanup(third, room.id);

      // 5. non-member cannot read room state
      {
        const outsider = await anonClient();
        const { status } = await api(outsider, { action: "room_state", roomId: room.id });
        expect(status).toBe(403);
      }

      // 6. guest cannot start match (host-only)
      {
        const { status } = await api(guest, { action: "start_match", roomId: room.id });
        expect(status).toBe(403);
      }

      // 7. host starts; questions payload must not leak answers
      const start = await api<{
        match?: { id: string; seed?: string | null; questions?: Record<string, unknown>[] };
      }>(host, { action: "start_match", roomId: room.id });
      expect(start.status).toBe(200);
      const matchId = start.body.match!.id;
      const questions = start.body.match!.questions ?? [];
      expect(questions.length).toBe(10);
      for (const q of questions) {
        expect(q).not.toHaveProperty("answerIndex");
        expect(q).not.toHaveProperty("answerLabel");
        expect(q).not.toHaveProperty("accepted");
        expect(q).not.toHaveProperty("revealKana");
      }
      // seed must be withheld when server questions exist (post-hardening deploy)
      // — during the compat window it may still be present; only assert shape.
      expect(start.body.match!.seed === null || typeof start.body.match!.seed === "string").toBe(
        true,
      );

      // 8. forged isCorrect + impossible timing must not inflate score
      const before = await api<{ me?: { score?: number } }>(host, {
        action: "match_state",
        roomId: room.id,
      });
      const prevScore = Number(before.body.me?.score ?? 0);
      const forged = await api<{
        isCorrect?: boolean;
        player?: { score?: number };
      }>(guest, {
        action: "submit_answer",
        matchId,
        questionIndex: 0,
        optionIndex: 0,
        isCorrect: true, // FORGED — server must ignore
        responseMs: 1, // FORGED — below scoring floor
      });
      expect(forged.status).toBe(200);
      expect(typeof forged.body.isCorrect).toBe("boolean"); // server verdict, not echo
      const delta = Number(forged.body.player?.score ?? 0) - prevScore;
      // max legit delta: correct answer at the 250ms scoring floor
      // speedrunPoints(250) = 100 + round(50 * (1 - 250/8000)) = 148
      const maxDelta = 148;
      expect(delta).toBeLessThanOrEqual(maxDelta);
      if (forged.body.isCorrect !== true) expect(delta).toBe(0);

      // 9. out-of-order + replay rejection
      const skip = await api(guest, {
        action: "submit_answer",
        matchId,
        questionIndex: 5,
        optionIndex: 0,
        responseMs: 500,
      });
      expect(skip.status).toBe(409);
      expect((skip.body as { error?: string }).error).toBe("out_of_order");

      // 10. duplicate submission on the same question index
      const dup = await api(guest, {
        action: "submit_answer",
        matchId,
        questionIndex: 0,
        optionIndex: 1,
        responseMs: 500,
      });
      expect(dup.status).toBe(409);

      // 11. non-member cannot submit answers
      {
        const outsider = await anonClient();
        const { status } = await api(outsider, {
          action: "submit_answer",
          matchId,
          questionIndex: 1,
          optionIndex: 0,
          responseMs: 500,
        });
        expect([403, 404]).toContain(status);
      }

      // 12. drive match to completion with timeout answers; then verify
      //     post-completion submissions are rejected and results are ranked.
      const count = 10;
      for (let qi = 1; qi < count; qi++) {
        await api(guest, {
          action: "submit_answer",
          matchId,
          questionIndex: qi,
          optionIndex: null,
          responseMs: 100,
        });
      }
      for (let qi = 0; qi < count; qi++) {
        await api(host, {
          action: "submit_answer",
          matchId,
          questionIndex: qi,
          optionIndex: null,
          responseMs: 100,
        });
      }
      // guest may already be finished (answered 0..9 above? guest did 0 then 1..9 = all 10)
      // host did all 10 → match auto-finalizes when everyone is done.
      const final = await api<{
        match?: { status?: string };
        standings?: { rank?: number | null; score?: number }[];
      }>(host, { action: "match_state", roomId: room.id });
      const standings = final.body.standings ?? [];
      expect(standings.length).toBe(2);
      const ranks = standings.map((s) => s.rank).sort();
      expect(ranks).toEqual([1, 2]);

      const afterEnd = await api(guest, {
        action: "submit_answer",
        matchId,
        questionIndex: 0,
        optionIndex: 0,
        responseMs: 100,
      });
      expect(afterEnd.status).toBe(409);

      // 13. when the compat seed is exposed, verify the server verdict matches
      //     the locally rebuilt canonical key exactly (forgery impossible).
      //     Uses a fresh probe room — its match has its own seed.
      const probe = await createRoom(host, { maxPlayers: 4, questionCount: 10 });
      try {
        await joinRoom(guest, probe.code);
        const ps = await api<{ match?: { id: string; seed?: string | null } }>(host, {
          action: "start_match",
          roomId: probe.id,
        });
        const pmid = ps.body.match!.id;
        const probeSeed = ps.body.match!.seed;
        if (typeof probeSeed === "string" && probeSeed) {
          const expected = buildMpQuestions("hiragana", probeSeed, 10);
          // deliberately wrong option for q0
          const wrongIdx = (expected[0].answerIndex + 1) % expected[0].options.length;
          const wrong = await api<{ isCorrect?: boolean }>(guest, {
            action: "submit_answer",
            matchId: pmid,
            questionIndex: 0,
            optionIndex: wrongIdx,
            isCorrect: true, // forged
            responseMs: 500,
          });
          expect(wrong.status).toBe(200);
          expect(wrong.body.isCorrect).toBe(false);
          const right = await api<{ isCorrect?: boolean }>(host, {
            action: "submit_answer",
            matchId: pmid,
            questionIndex: 0,
            optionIndex: expected[0].answerIndex,
            responseMs: 900,
          });
          expect(right.body.isCorrect).toBe(true);
        }
      } finally {
        await cleanup(guest, probe.id);
        await cleanup(host, probe.id);
      }
    } finally {
      await cleanup(guest, room.id);
      await cleanup(host, room.id);
    }
  });
});

test.describe("rooms-api lifecycle (node-side, disposable rooms)", () => {
  test.skip(!HAS_BACKEND, "Supabase env not configured");

  test("ready gate blocks start until everyone readies — including after rematch", async ({},
    testInfo,
  ) => {
    test.skip(testInfo.project.name !== "chromium", "desktop chromium only");
    test.setTimeout(120_000);

    const host = await anonClient();
    const guest = await anonClient();
    const room = await createRoom(host, {
      maxPlayers: 2,
      questionCount: 10,
      requireReady: true,
    });
    try {
      expect((await joinRoom(guest, room.code)).status).toBe(200);

      // nobody is ready → host start is rejected
      const early = await api(host, { action: "start_match", roomId: room.id });
      expect(early.status).toBe(409);
      expect((early.body as { error?: string }).error).toBe("not_ready");

      // both ready → start succeeds
      await api(host, { action: "set_ready", roomId: room.id, ready: true });
      await api(guest, { action: "set_ready", roomId: room.id, ready: true });
      const start = await api<{ match?: { id: string } }>(host, {
        action: "start_match",
        roomId: room.id,
      });
      expect(start.status, JSON.stringify(start.body)).toBe(200);
      const matchId = start.body.match!.id;

      // play the match out with timeout answers → auto-finalizes
      for (let qi = 0; qi < 10; qi++) {
        for (const c of [host, guest]) {
          const r = await api(c, {
            action: "submit_answer",
            matchId,
            questionIndex: qi,
            optionIndex: null,
            responseMs: 100,
          });
          expect(r.status).toBe(200);
        }
      }
      const done = await api<{ match?: { status?: string } }>(host, {
        action: "match_state",
        roomId: room.id,
      });
      expect(done.body.match?.status).toBe("completed");

      // rematch resets readiness — the gate must bite again
      const rematch = await api(host, { action: "rematch", roomId: room.id });
      expect(rematch.status, JSON.stringify(rematch.body)).toBe(200);
      const restart = await api(host, { action: "start_match", roomId: room.id });
      expect(restart.status).toBe(409);
      expect((restart.body as { error?: string }).error).toBe("not_ready");

      // re-ready → second match starts as a fresh match row
      await api(host, { action: "set_ready", roomId: room.id, ready: true });
      await api(guest, { action: "set_ready", roomId: room.id, ready: true });
      const start2 = await api<{ match?: { id: string } }>(host, {
        action: "start_match",
        roomId: room.id,
      });
      expect(start2.status, JSON.stringify(start2.body)).toBe(200);
      expect(start2.body.match!.id).not.toBe(matchId);

      // first match's results are untouched by the rematch
      const hist = await api<{
        matches?: { matchId?: string; status?: string }[];
      }>(host, { action: "room_history", roomId: room.id });
      const ids = (hist.body.matches ?? []).map((m) => m.matchId);
      expect(ids).toContain(matchId);
      expect(ids).toContain(start2.body.match!.id);
    } finally {
      await cleanup(guest, room.id);
      await cleanup(host, room.id);
    }
  });
});

test.describe("registered test account (MP_E2E_*)", () => {
  test.skip(!HAS_BACKEND, "Supabase env not configured");

  test("account joins a room, plays a full match, and gets a history row", async ({}, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "desktop chromium only");
    test.setTimeout(120_000);
    const account = await accountClient();
    test.skip(!account, "MP_E2E_EMAIL/MP_E2E_PASSWORD not configured");

    const host = await anonClient();
    const room = await createRoom(host, { maxPlayers: 4, questionCount: 10 });
    try {
      // join as the registered account — display name falls back to profile/metadata
      const join = await joinRoom(account!, room.code);
      expect(join.status, JSON.stringify(join.body)).toBe(200);

      const start = await api<{ match?: { id: string } }>(host, {
        action: "start_match",
        roomId: room.id,
      });
      expect(start.status).toBe(200);
      const matchId = start.body.match!.id;

      // both players answer all 10 questions (timeouts — fastest deterministic path)
      for (let qi = 0; qi < 10; qi++) {
        for (const c of [account!, host]) {
          const r = await api(c, {
            action: "submit_answer",
            matchId,
            questionIndex: qi,
            optionIndex: null,
            responseMs: 100,
          });
          expect(r.status).toBe(200);
        }
      }

      const final = await api<{
        match?: { status?: string };
        standings?: { rank?: number | null; userId?: string }[];
      }>(host, { action: "match_state", roomId: room.id });
      expect(final.body.match?.status).toBe("completed");
      expect(final.body.standings?.length).toBe(2);
      expect(final.body.standings?.every((s) => typeof s.rank === "number")).toBe(true);

      // registered (non-anonymous) players get a solo game_sessions history row
      const { data: sessions, error } = await account!
        .from("game_sessions")
        .select("id, game_mode, result");
      expect(error).toBeNull();
      const row = (sessions ?? []).find(
        (s) =>
          s.game_mode === "multiplayer" &&
          (s.result as { matchId?: string } | null)?.matchId === matchId,
      );
      expect(row, "expected a multiplayer game_sessions row for this match").toBeTruthy();
      expect((row!.result as { kind?: string; rank?: number }).kind).toBe("multiplayer");
      expect(typeof (row!.result as { rank?: number }).rank).toBe("number");
    } finally {
      await cleanup(account!, room.id).catch(() => {});
      await cleanup(host, room.id);
    }
  });
});
