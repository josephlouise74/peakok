// Phase 08 mp-view screenshot QA — simpler approach using e2e pattern
// Runs disposable matches and captures key views at 390/768/1280
import { chromium } from "@playwright/test";
import { config as loadEnv } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
loadEnv({ path: join(__dirname, "../.env.local") });

const BASE = "http://localhost:3000";
const OUT = "test-results/phase08-mp-shots";
const WIDTHS = [390, 768, 1280];

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error("NEXT_PUBLIC_SUPABASE_URL/KEY not configured");
  process.exit(1);
}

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
    name: "Visual QA",
    deckId: "hiragana",
    questionCount: opts.questionCount ?? 10,
    maxPlayers: opts.maxPlayers ?? 4,
    mode: opts.mode ?? "speedrun",
    displayName: "Host",
  });
  if (status !== 200) throw new Error(`create_room failed: ${JSON.stringify(body)}`);
  return body.room;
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

async function dismissConsent(page) {
  const deny = page.getByRole("button", { name: /decline/i });
  if (await deny.count()) await deny.first().click().catch(() => {});
}

async function answerQuestions(page, count = 10) {
  for (let i = 0; i < count; i++) {
    if (await page.locator(".mp-results__title").isVisible().catch(() => false)) return;
    const option = page.locator(".mp-option:not([disabled])").first();
    if (!(await option.isVisible().catch(() => false))) {
      await page.waitForTimeout(400);
      continue;
    }
    await option.click();
    await page.waitForTimeout(900);
  }
}

const browser = await chromium.launch();
const results = [];

// Ensure server up
{
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  try {
    await p.goto(BASE + "/", { waitUntil: "domcontentloaded", timeout: 10000 });
    console.log("Server OK");
  } catch (e) {
    console.error("Server not responding — ensure `npx serve out -l 3000`");
    await browser.close();
    process.exit(1);
  }
  await ctx.close();
}

// VIEW: Active match Speedrun
{
  const client = await anonClient();
  const room = await createRoom(client, { mode: "speedrun" });
  console.log(`Speedrun: room ${room.code}`);

  for (const width of WIDTHS) {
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

      // Join via direct URL
      await page.goto(`${BASE}/?code=${room.code}`, { waitUntil: "domcontentloaded", timeout: 15000 });
      await page.waitForTimeout(800);

      await setReady(client, room.id, true);
      await startMatch(client, room.id);
      await page.waitForTimeout(3500);

      const dir = `${OUT}/match-speedrun-${width}-${theme}`;
      mkdirSync(dir, { recursive: true });
      await page.screenshot({ path: `${dir}/match.png`, fullPage: true });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      results.push({ view: "match-speedrun", width, theme, overflow });
      await ctx.close();
    }
  }
  await leaveRoom(client, room.id);
}

// VIEW: Results
{
  const client = await anonClient();
  const room = await createRoom(client, { mode: "speedrun" });
  console.log(`Results: room ${room.code}`);

  for (const width of WIDTHS) {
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

      await page.goto(`${BASE}/?code=${room.code}`, { waitUntil: "domcontentloaded", timeout: 15000 });
      await page.waitForTimeout(800);

      await setReady(client, room.id, true);
      await startMatch(client, room.id);
      await page.waitForTimeout(3500);

      await answerQuestions(page, 10);
      await page.waitForTimeout(1500);

      const dir = `${OUT}/results-${width}-${theme}`;
      mkdirSync(dir, { recursive: true });
      await page.screenshot({ path: `${dir}/results.png`, fullPage: true });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      results.push({ view: "results", width, theme, overflow });
      await ctx.close();
    }
  }
  await leaveRoom(client, room.id);
}

// VIEW: Lobby
{
  const client = await anonClient();
  const room = await createRoom(client, { mode: "speedrun" });
  console.log(`Lobby: room ${room.code}`);

  for (const width of WIDTHS) {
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

      await page.goto(`${BASE}/?code=${room.code}`, { waitUntil: "domcontentloaded", timeout: 15000 });
      await page.waitForTimeout(800);

      const dir = `${OUT}/lobby-${width}-${theme}`;
      mkdirSync(dir, { recursive: true });
      await page.screenshot({ path: `${dir}/lobby.png`, fullPage: true });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      results.push({ view: "lobby", width, theme, overflow });
      await ctx.close();
    }
  }
  await leaveRoom(client, room.id);
}

await browser.close();
console.log(JSON.stringify(results, null, 1));
