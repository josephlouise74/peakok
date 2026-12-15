// Screenshot harness for the multiplayer history UI. Mocks rooms-api
// responses so every level (matches / room / match detail) renders with
// fixture data at multiple viewport sizes. Not part of the test suite.
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";

const BASE = "http://localhost:3000";
const OUT = "test-results/mp-history-shots";
mkdirSync(OUT, { recursive: true });

const MATCHES = [
  {
    matchId: "11111111-1111-4111-8111-111111111111",
    matchIndex: 3,
    roomId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    roomName: "Japanese Buddies",
    roomCode: "BUDDIES1",
    roomStatus: "in_progress",
    status: "completed",
    startedAt: "2026-12-14T18:00:00Z",
    endedAt: "2026-12-14T18:04:32Z",
    questionCount: 20,
    deckId: "hiragana",
    playerCount: 3,
    me: { rank: 1, score: 1840, correctCount: 19, answeredCount: 20, durationMs: 272000, status: "finished" },
  },
  {
    matchId: "22222222-2222-4222-8222-222222222222",
    matchIndex: 2,
    roomId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    roomName: "Japanese Buddies",
    roomCode: "BUDDIES1",
    roomStatus: "in_progress",
    status: "completed",
    startedAt: "2026-12-12T09:30:00Z",
    endedAt: "2026-12-12T09:35:10Z",
    questionCount: 20,
    deckId: "hiragana",
    playerCount: 4,
    me: { rank: 3, score: 1210, correctCount: 14, answeredCount: 20, durationMs: 310000, status: "finished" },
  },
  {
    matchId: "33333333-3333-4333-8333-333333333333",
    matchIndex: 1,
    roomId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    roomName: "A Very Long Room Name That Should Truncate Gracefully On Narrow Screens",
    roomCode: "LONGROOM",
    roomStatus: "completed",
    status: "in_progress",
    startedAt: "2026-12-10T12:00:00Z",
    endedAt: null,
    questionCount: 15,
    deckId: "katakana",
    playerCount: 2,
    me: { rank: null, score: 640, correctCount: 8, answeredCount: 12, durationMs: null, status: "active" },
  },
];

const STANDINGS = [
  { id: "p1", user_id: "u1", display_name: "AlexanderWithAVeryLongDisplayName", score: 1840, correct_count: 19, answered_count: 20, duration_ms: 272000, rank: 1, status: "finished" },
  { id: "p2", user_id: "u2", display_name: "Yuki", score: 1790, correct_count: 18, answered_count: 20, duration_ms: 281000, rank: 2, status: "finished" },
  { id: "p3", user_id: "u3", display_name: "Me", score: 1210, correct_count: 14, answered_count: 20, duration_ms: 310000, rank: 3, status: "finished" },
];

const REVIEW = Array.from({ length: 4 }, (_, i) => ({
  index: i,
  prompt: ["あ", "い", "う", "え"][i],
  itemLabel: ["a", "i", "u", "e"][i],
  options: ["a", "i", "u", "e", "o"],
  answerIndex: i,
  answerLabel: ["a", "i", "u", "e"][i],
  picks: [
    { name: "AlexanderWithAVeryLongDisplayName", optionIndex: i, optionLabel: ["a", "i", "u", "e"][i], isCorrect: true, responseMs: 900 },
    { name: "Me", optionIndex: i === 2 ? 4 : i, optionLabel: i === 2 ? "o" : ["a", "i", "u", "e"][i], isCorrect: i !== 2, responseMs: 1400 },
  ],
}));

function matchDetail(matchId) {
  const m = MATCHES.find((x) => x.matchId === matchId) ?? MATCHES[0];
  return {
    match: {
      id: m.matchId,
      status: m.status,
      matchIndex: m.matchIndex,
      seed: null,
      questionCount: m.questionCount,
      startedAt: m.startedAt,
      endedAt: m.endedAt,
      settings: { mode: "speedrun", deckId: m.deckId ?? "hiragana", questionCount: m.questionCount, maxPlayers: 4 },
      questions: null,
      standings: STANDINGS,
      me: { ...STANDINGS[2], user_id: "me" },
      review: m.status === "completed" ? REVIEW : null,
    },
    room: { id: m.roomId, name: m.roomName, code: m.roomCode, status: m.roomStatus },
  };
}

const ROOM_ARCHIVE = {
  room: {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    name: "Japanese Buddies",
    code: "BUDDIES1",
    status: "in_progress",
    createdAt: "2026-12-01T08:00:00Z",
    settings: { mode: "speedrun", deckId: "hiragana", questionCount: 20, maxPlayers: 4 },
  },
  stats: { totalMatches: 3, totalParticipants: 4, lastMatchAt: "2026-12-14T18:04:32Z" },
  matches: MATCHES.filter((m) => m.roomId.startsWith("aaaa")).map((m) => ({
    matchId: m.matchId,
    matchIndex: m.matchIndex,
    status: m.status,
    startedAt: m.startedAt,
    endedAt: m.endedAt,
    questionCount: m.questionCount,
    deckId: m.deckId,
    playerCount: m.playerCount,
    me: m.me,
    standings: STANDINGS,
  })),
};

async function mockRoomsApi(page) {
  await page.route("**/functions/v1/rooms-api", async (route) => {
    const body = route.request().postDataJSON?.() ?? {};
    let payload = { error: "unmocked", message: `unmocked action ${body.action}` };
    let status = 200;
    if (body.action === "my_matches") payload = { matches: MATCHES, nextBefore: null };
    else if (body.action === "room_history") payload = ROOM_ARCHIVE;
    else if (body.action === "match_detail") payload = matchDetail(body.matchId);
    else status = 400;
    await route.fulfill({ status, contentType: "application/json", body: JSON.stringify(payload) });
  });
}

async function gotoHistory(page) {
  await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
  const guest = page.getByRole("button", { name: /continue as guest/i });
  // the auth modal can take a moment to resolve — wait for it, then dismiss
  const appeared = await guest
    .waitFor({ state: "visible", timeout: 10000 })
    .then(() => true)
    .catch(() => false);
  if (appeared) {
    await guest.dispatchEvent("click");
    await page.locator(".auth-dialog").waitFor({ state: "detached", timeout: 8000 }).catch(() => {});
  }
  // cookie-consent banner can overlay bottom cards on narrow screens
  const decline = page.getByRole("button", { name: /^decline$/i });
  if (await decline.isVisible({ timeout: 3000 }).catch(() => false)) {
    await decline.dispatchEvent("click");
  }
  const step = async (name, fn) => {
    try {
      await fn();
    } catch (e) {
      console.log(`  step "${name}" failed: ${e.message.split("\n")[0]}`);
      console.log(
        "  buttons now:",
        (await page.locator("button").allInnerTexts()).filter(Boolean).slice(0, 12),
      );
      throw e;
    }
  };
  // dispatchEvent bypasses overlay hit-testing (consent banner / modal
  // backdrops can intercept pointer events on narrow screens)
  await step("progress", () =>
    page.getByRole("button", { name: /progress/i }).first().dispatchEvent("click"),
  );
  await step("session history", () =>
    page.getByRole("button", { name: /session history/i }).dispatchEvent("click"),
  );
  await step("mp card", () =>
    page.getByRole("button", { name: /multiplayer matches/i }).dispatchEvent("click"),
  );
  await step("heading", () =>
    page.getByRole("heading", { name: "Match history" }).waitFor({ timeout: 15000 }),
  );
}

const viewports = [
  ["desktop-1440", 1440, 900],
  ["desktop-1024", 1024, 800],
  ["tablet-768", 768, 1024],
  ["mobile-430", 430, 932],
  ["mobile-390", 390, 844],
  ["mobile-375", 375, 812],
  ["mobile-360", 360, 800],
  ["mobile-320", 320, 720],
];

const browser = await chromium.launch();
// ONE context for all viewports — anonymous auth is rate-limited, so every
// fresh context would burn a sign-in. localStorage persists the mp session.
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
await mockRoomsApi(page);
for (const [name, width, height] of viewports) {
  await page.setViewportSize({ width, height });
  try {
    await gotoHistory(page);
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${OUT}/${name}-1-my-matches.png`, fullPage: true });

    // room archive
    await page.locator(".mp-hist-card, .mp-hist-state").first().waitFor({ timeout: 30000 });
    await page.getByRole("button", { name: "Japanese Buddies" }).first().dispatchEvent("click");
    await page.getByRole("heading", { name: "Japanese Buddies" }).waitFor({ timeout: 10000 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/${name}-2-room-history.png`, fullPage: true });

    // match detail (match #3 — completed, has review)
    await page.locator(".mp-hist-timeline").first().dispatchEvent("click");
    await page.getByText("Final standings").waitFor({ timeout: 10000 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/${name}-3-match-detail.png`, fullPage: true });

    // horizontal overflow check
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    console.log(`${name}: overflow=${overflow}px`);
  } catch (e) {
    console.log(`${name}: FAILED — ${e.message.split("\n")[0]}`);
    await page.screenshot({ path: `${OUT}/${name}-ERROR.png`, fullPage: true }).catch(() => {});
  }
}
await browser.close();
console.log("done");
