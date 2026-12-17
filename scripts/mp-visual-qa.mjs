// Phase 08 mp-view screenshot QA — disposable rooms/matches via API.
// Usage: node scripts/mp-visual-qa.mjs  (expects `npx serve out -l 3000` running)
import { chromium } from "@playwright/test";
import { config as loadEnv } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
loadEnv({ path: join(__dirname, "../.env.local") });

const BASE = "http://localhost:3000";
const OUT = "test-results/phase08-mp-shots";
const WIDTHS = [320, 360, 375, 390, 412, 430, 768, 1024, 1280, 1440];

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error("NEXT_PUBLIC_SUPABASE_URL/KEY not configured");
  process.exit(1);
}

// ---------------------------- API helpers ----------------------------

async function anonClient() {
  const client = createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await client.auth.signInAnonymously();
  if (error) throw error;
  return client;
}

async function api(client, body) {
  const headers = { "content-type": "application/json" };
  const { data } = await client.auth.getSession();
  if (data.session) headers.authorization = `Bearer ${data.session.access_token}`;
  const res = await fetch(`${SUPABASE_URL}/functions/v1/rooms-api`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

async function createRoom(client, opts = {}) {
  const { status, body } = await api(client, {
    action: "create_room",
    name: "Visual QA Room",
    deckId: "hiragana",
    questionCount: opts.questionCount ?? 10,
    maxPlayers: opts.maxPlayers ?? 4,
    passcode: opts.passcode,
    requireReady: opts.requireReady,
    displayName: "Host",
  });
  if (status !== 200) throw new Error(`create_room failed: ${JSON.stringify(body)}`);
  return body.room;
}

async function joinRoom(client, code, passcode) {
  return api(client, { action: "join_room", code, passcode, displayName: "Guest" });
}

async function startMatch(client, roomId) {
  return api(client, { action: "start_match", roomId });
}

async function setReady(client, roomId, ready) {
  return api(client, { action: "set_ready", roomId, ready });
}

async function leaveRoom(client, roomId) {
  await api(client, { action: "leave_room", roomId }).catch(() => {});
}

// ---------------------------- UI helpers ----------------------------

async function dismissConsent(page) {
  const deny = page.getByRole("button", { name: /decline/i });
  if (await deny.count()) await deny.first().click().catch(() => {});
}

async function answerAllQuestions(page, maxClicks = 40) {
  for (let i = 0; i < maxClicks; i++) {
    if (await page.locator(".mp-results__title").isVisible().catch(() => false)) return;
    if (await page.getByText("Finished — waiting for others").isVisible().catch(() => false)) return;
    const option = page.locator(".mp-option:not([disabled])").first();
    if (!(await option.isVisible().catch(() => false))) {
      await page.waitForTimeout(400);
      continue;
    }
    await option.click();
    await page.waitForTimeout(900);
  }
  throw new Error("answerAllQuestions: did not finish");
}

const HIRAGANA_ENTRIES = [
  { kana: "あ", romaji: "a" },
  { kana: "い", romaji: "i" },
  { kana: "う", romaji: "u" },
  { kana: "え", romaji: "e" },
  { kana: "お", romaji: "o" },
  { kana: "か", romaji: "ka" },
  { kana: "き", romaji: "ki" },
  { kana: "く", romaji: "ku" },
  { kana: "け", romaji: "ke" },
  { kana: "こ", romaji: "ko" },
];
const HIRAGANA_ROMAJI = new Map(HIRAGANA_ENTRIES.map((e) => [e.kana, e.romaji]));

async function answerAllTyped(page, maxClicks = 40) {
  for (let i = 0; i < maxClicks; i++) {
    if (await page.locator(".mp-results__title").isVisible().catch(() => false)) return;
    if (await page.getByText("Finished — waiting for others").isVisible().catch(() => false)) return;
    const form = page.locator(".mp-type-form");
    if (!(await form.isVisible().catch(() => false))) {
      await page.waitForTimeout(400);
      continue;
    }
    const glyph = (await page.locator(".mp-question__prompt").innerText()).trim();
    const romaji = HIRAGANA_ROMAJI.get(glyph);
    if (!romaji) throw new Error(`no romaji for "${glyph}"`);
    await form.locator("input").fill(romaji, { timeout: 3000 }).catch(() => {});
    if (!(await form.isVisible().catch(() => false))) continue;
    await form.getByRole("button", { name: /^answer$/i }).click({ timeout: 3000 }).catch(() => {});
    await page.waitForTimeout(900);
  }
  throw new Error("answerAllTyped: did not finish");
}

async function expectNoHorizontalOverflow(page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  if (overflow > 0) console.warn(`  horizontal overflow: ${overflow}px`);
  return overflow <= 0;
}

// ---------------------------- Screenshot capture ----------------------------

const browser = await chromium.launch();
const results = [];

// Pre-check: server is up and port 3000 is actually bound to serve
{
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  try {
    await p.goto(BASE + "/", { waitUntil: "domcontentloaded", timeout: 10000 });
    await p.waitForLoadState("load", { timeout: 8000 }).catch(() => {});
    console.log("Server OK");
  } catch (e) {
    console.error("Server not responding on :3000 — ensure `npx serve out -l 3000` is running");
    await browser.close();
    process.exit(1);
  }
  await ctx.close();
}

// VIEW 1: Lobby (both widths, themes)
for (const mode of ["speedrun", "typeRomaji"]) {
  const client = await anonClient();
  const room = await createRoom(client, { questionCount: 10, mode });
  console.log(`Lobby (${mode}): room ${room.code}`);

  for (const width of [390, 768, 1280]) {
    for (const theme of ["light", "dark"]) {
      const ctx = await browser.newContext({
        viewport: { width, height: 800 },
        colorScheme: theme,
        reducedMotion: "no-preference",
      });
      const page = await ctx.newPage();
      await page.goto(BASE + "/", { waitUntil: "domcontentloaded", timeout: 20000 });
      await page.waitForLoadState("load", { timeout: 15000 }).catch(() => {});
      await dismissConsent(page);
      const guest = page.getByRole("button", { name: /continue as guest/i });
      if (await guest.count()) await guest.first().click().catch(() => {});
      await page.waitForTimeout(800);

      // Navigate to create flow via lobby
      await page.locator(".lobby-multiplayer").click();
      await page.waitForTimeout(400);
      await page.getByText(/create room/i).click();
      await page.waitForTimeout(800);

      const dir = `${OUT}/lobby-${mode}-${width}-${theme}`;
      mkdirSync(dir, { recursive: true });
      await page.screenshot({ path: `${dir}/lobby.png`, fullPage: true });
      const hOverflow = await expectNoHorizontalOverflow(page);
      results.push({ view: `lobby-${mode}`, width, theme, hOverflow });
      await ctx.close();
    }
  }
  await leaveRoom(client, room.id);
}

// VIEW 2: Active match — Speedrun Quiz
{
  const client = await anonClient();
  const room = await createRoom(client, { questionCount: 10, mode: "speedrun" });
  console.log(`Speedrun match: room ${room.code}`);

  for (const width of [390, 768, 1280]) {
    for (const theme of ["light", "dark"]) {
      const ctx = await browser.newContext({
        viewport: { width, height: 800 },
        colorScheme: theme,
        reducedMotion: "no-preference",
      });
      const page = await ctx.newPage();
      await page.goto(BASE + "/", { waitUntil: "domcontentloaded", timeout: 20000 });
      await page.waitForLoadState("load", { timeout: 15000 }).catch(() => {});
      await dismissConsent(page);
      const guest = page.getByRole("button", { name: /continue as guest/i });
      if (await guest.count()) await guest.first().click().catch(() => {});
      await page.waitForTimeout(800);

      // Join via code
      await page.locator(".lobby-multiplayer").click();
      await page.waitForTimeout(400);
      await page.getByText("Join room").click();
      await page.waitForTimeout(400);
      await page.locator("input[placeholder^='ABCDEFGH']").fill(room.code);
      await page.getByText("Join room").click();
      await page.waitForTimeout(800);

      // Ready and start
      await setReady(client, room.id, true);
      await startMatch(client, room.id);
      await page.waitForTimeout(3000); // countdown

      const dir = `${OUT}/match-speedrun-${width}-${theme}`;
      mkdirSync(dir, { recursive: true });
      await page.screenshot({ path: `${dir}/match.png`, fullPage: true });
      const hOverflow = await expectNoHorizontalOverflow(page);
      results.push({ view: "match-speedrun", width, theme, hOverflow });
      await ctx.close();
    }
  }
  await leaveRoom(client, room.id);
}

// VIEW 3: Active match — Type Romaji
{
  const client = await anonClient();
  const room = await createRoom(client, { questionCount: 10, mode: "typeRomaji" });
  console.log(`Type Romaji match: room ${room.code}`);

  for (const width of [390, 768, 1280]) {
    for (const theme of ["light", "dark"]) {
      const ctx = await browser.newContext({
        viewport: { width, height: 800 },
        colorScheme: theme,
        reducedMotion: "no-preference",
      });
      const page = await ctx.newPage();
      await page.goto(BASE + "/", { waitUntil: "domcontentloaded", timeout: 20000 });
      await page.waitForLoadState("load", { timeout: 15000 }).catch(() => {});
      await dismissConsent(page);
      const guest = page.getByRole("button", { name: /continue as guest/i });
      if (await guest.count()) await guest.first().click().catch(() => {});
      await page.waitForTimeout(800);

      await page.locator(".lobby-multiplayer").click();
      await page.waitForTimeout(400);
      await page.getByText("Room code").locator("input").fill(room.code);
      await page.getByText("Join room").click();
      await page.waitForTimeout(800);

      await setReady(client, room.id, true);
      await startMatch(client, room.id);
      await page.waitForTimeout(3000);

      const dir = `${OUT}/match-typeromaji-${width}-${theme}`;
      mkdirSync(dir, { recursive: true });
      await page.screenshot({ path: `${dir}/match.png`, fullPage: true });
      const hOverflow = await expectNoHorizontalOverflow(page);
      results.push({ view: "match-typeromaji", width, theme, hOverflow });
      await ctx.close();
    }
  }
  await leaveRoom(client, room.id);
}

// VIEW 4: Results — finisher
{
  const client = await anonClient();
  const room = await createRoom(client, { questionCount: 10, mode: "speedrun" });
  console.log(`Results (finisher): room ${room.code}`);

  for (const width of [390, 768, 1280]) {
    for (const theme of ["light", "dark"]) {
      const ctx = await browser.newContext({
        viewport: { width, height: 800 },
        colorScheme: theme,
        reducedMotion: "no-preference",
      });
      const page = await ctx.newPage();
      await page.goto(BASE + "/", { waitUntil: "domcontentloaded", timeout: 20000 });
      await page.waitForLoadState("load", { timeout: 15000 }).catch(() => {});
      await dismissConsent(page);
      const guest = page.getByRole("button", { name: /continue as guest/i });
      if (await guest.count()) await guest.first().click().catch(() => {});
      await page.waitForTimeout(800);

      await page.locator(".lobby-multiplayer").click();
      await page.waitForTimeout(400);
      await page.getByText("Room code").locator("input").fill(room.code);
      await page.getByText("Join room").click();
      await page.waitForTimeout(800);

      await setReady(client, room.id, true);
      await startMatch(client, room.id);
      await page.waitForTimeout(3000);

      // Race to results
      await answerAllQuestions(page);
      await page.waitForTimeout(1000);

      const dir = `${OUT}/results-finisher-${width}-${theme}`;
      mkdirSync(dir, { recursive: true });
      await page.screenshot({ path: `${dir}/results.png`, fullPage: true });
      const hOverflow = await expectNoHorizontalOverflow(page);
      results.push({ view: "results-finisher", width, theme, hOverflow });
      await ctx.close();
    }
  }
  await leaveRoom(client, room.id);
}

// VIEW 5: Surrendered view — FIXTURE (mocked UI, not production path)
// Since Phase 02 isn't deployed, we inject a surrendered state into the UI
// via a temporary fixture page that renders the surrendered panel.
{
  console.log("Surrendered view: using fixture (Phase 02 not deployed)");
  const fixtureHtml = `
<!DOCTYPE html>
<html lang="en" class="variable">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Surrendered View Fixture — Phase 08 QA</title>
  <link rel="stylesheet" href="/_next/static/chunks/2k9nuqdu78-tt.css">
  <link rel="stylesheet" href="/_next/static/chunks/311usicok0u0l.css">
  <link rel="stylesheet" href="/_next/static/chunks/2hu-vgb6lgic5.css">
  <style>
    body { background: var(--surface); color: var(--foreground); padding: 1rem; min-height: 100vh; display: flex; flex-direction: column; align-items: center; justify-content: center; }
    .fixture-banner { background: #f59e0b; color: #000; padding: 0.5rem 1rem; border-radius: 9999px; font-size: 0.75rem; font-weight: 600; margin-bottom: 1rem; }
    .mp-match { width: 100%; max-width: 32rem; padding: 1rem; border-radius: 1rem; background: var(--surface-raised); border: 1px solid var(--border); }
    .mp-match__hud { display: flex; justify-content: space-between; align-items: center; margin-bottom: 1rem; font-size: 0.875rem; }
    .mp-match__status { padding: 0.25rem 0.75rem; border-radius: 9999px; background: var(--surface-muted); }
    .mp-surrendered { text-align: center; padding: 2rem 1rem; }
    .mp-surrendered h2 { font-size: 1.25rem; font-weight: 600; margin-bottom: 0.5rem; }
    .mp-surrendered p { color: var(--muted); margin-bottom: 1.5rem; }
    .mp-surrendered-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0.5rem; margin-bottom: 1.5rem; }
    .stat-box { padding: 0.75rem; border-radius: 0.5rem; background: var(--surface-muted); }
    .stat-label { font-size: 0.75rem; color: var(--muted); }
    .stat-value { font-size: 1.125rem; font-weight: 600; }
    .btn { display: inline-flex; align-items: center; justify-content: center; padding: 0.625rem 1rem; border-radius: 0.5rem; font-weight: 500; font-size: 0.875rem; cursor: pointer; border: none; }
    .btn-primary { background: var(--accent-button); color: var(--accent-foreground); }
    .btn-secondary { background: var(--surface-muted); color: var(--foreground); border: 1px solid var(--border); }
    .btn-secondary:hover { background: var(--surface); }
  </style>
</head>
<body data-theme="light">
  <div class="fixture-banner">FIXTURE — Not production E2E (Phase 02 not deployed)</div>
  <div class="mp-match">
    <div class="mp-match__hud">
      <span class="mp-match__status">Surrendered</span>
      <span>Q 5/10 · 520 pts · 4 correct</span>
    </div>
    <div class="mp-surrendered">
      <h2>You Surrendered</h2>
      <p>You ended this match early. Your score and answers are preserved, but you will not receive an official rank.</p>
      <div class="mp-surrendered-stats">
        <div class="stat-box"><div class="stat-label">Score</div><div class="stat-value">520</div></div>
        <div class="stat-box"><div class="stat-label">Correct</div><div class="stat-value">4/10</div></div>
        <div class="stat-box"><div class="stat-label">Accuracy</div><div class="stat-value">40%</div></div>
      </div>
      <button class="btn btn-primary">View Results</button>
      <button class="btn btn-secondary" style="margin-left: 0.5rem;">Leave Room</button>
    </div>
  </div>
</body>
</html>
`;
  const fixturePath = join(__dirname, "../out/surrendered-fixture.html");
  writeFileSync(fixturePath, fixtureHtml);

  for (const width of [390, 768, 1280]) {
    for (const theme of ["light", "dark"]) {
      const ctx = await browser.newContext({
        viewport: { width, height: 800 },
        colorScheme: theme,
        reducedMotion: "no-preference",
      });
      const page = await ctx.newPage();
      await page.goto(`${BASE}/surrendered-fixture.html`, { waitUntil: "domcontentloaded", timeout: 15000 });
      await page.waitForLoadState("load", { timeout: 8000 }).catch(() => {});

      const dir = `${OUT}/surrendered-fixture-${width}-${theme}`;
      mkdirSync(dir, { recursive: true });
      await page.screenshot({ path: `${dir}/surrendered.png`, fullPage: true });
      const hOverflow = await expectNoHorizontalOverflow(page);
      results.push({ view: "surrendered-fixture", width, theme, hOverflow });
      await ctx.close();
    }
  }
}

// Reduced-motion spot checks at 390px
{
  const client = await anonClient();
  const room = await createRoom(client, { questionCount: 10, mode: "speedrun" });
  console.log(`Reduced-motion spot check: room ${room.code}`);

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
    if (await guest.count()) await guest.first().click().catch(() => {});
    await page.waitForTimeout(800);

    await page.getByRole("button", { name: /multiplayer/i }).click();
    await page.waitForTimeout(400);
    await page.getByRole("textbox", { name: /room code/i }).fill(room.code);
    await page.getByRole("button", { name: /join/i }).click();
    await page.waitForTimeout(800);

    await setReady(client, room.id, true);
    await startMatch(client, room.id);
    await page.waitForTimeout(3000);

    const dir = `${OUT}/match-speedrun-390-${theme}-rm`;
    mkdirSync(dir, { recursive: true });
    await page.screenshot({ path: `${dir}/match.png`, fullPage: true });
    await ctx.close();
  }
  await leaveRoom(client, room.id);
}

await browser.close();
console.log(JSON.stringify(results, null, 1));
