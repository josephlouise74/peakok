import { expect, test, type Page } from "@playwright/test";
import { gotoApp } from "./helpers";

/**
 * Guest game-history journeys. History is seeded into `pekok-history-v1`
 * (the guest store) so the dashboard can be verified without playing full
 * rounds; a separate test confirms real gameplay writes a session.
 */

const HISTORY_KEY = "pekok-history-v1";

function seedHistory(page: Page) {
  return page.addInitScript((key) => {
    const now = Date.now();
    const iso = (msAgo: number) => now - msAgo;
    const fb = (over: Record<string, unknown>) => ({
      id: crypto.randomUUID(),
      kind: "incorrect_answer",
      itemId: "x",
      itemLabel: "x",
      questionIndex: 0,
      chosen: null,
      correctAnswer: null,
      responseMs: 1200,
      occurredAt: now,
      snapshot: {},
      ...over,
    });
    const base = {
      status: "completed",
      endReason: "completed",
      variant: "deck",
      config: {},
      result: { kind: "quiz" },
      score: null,
      answeredCount: 0,
      correctCount: 0,
      incorrectCount: 0,
      accuracy: null,
      bestCombo: null,
      questionsTotal: null,
      livesRemaining: null,
      durationMs: null,
      startedAt: iso(3_600_000),
      endedAt: iso(3_500_000),
      syncedAt: null,
      cloudSessionId: null,
      appVersion: null,
    };
    const sessions = [
      {
        ...base,
        sessionId: crypto.randomUUID(),
        gameMode: "speedrun",
        deckId: "hiragana",
        score: 1250,
        answeredCount: 8,
        correctCount: 6,
        incorrectCount: 2,
        accuracy: 0.75,
        bestCombo: 5,
        questionsTotal: 20,
        durationMs: 90_000,
        feedback: [
          fb({
            originDeckId: "hiragana",
            itemId: "k-a",
            itemLabel: "あ",
            chosen: "i",
            correctAnswer: "a",
            questionIndex: 2,
          }),
          fb({
            originDeckId: "hiragana",
            itemId: "k-ka",
            itemLabel: "か",
            chosen: "ki",
            correctAnswer: "ka",
            questionIndex: 5,
          }),
        ],
      },
      {
        ...base,
        sessionId: crypto.randomUUID(),
        gameMode: "survival",
        deckId: "katakana",
        endReason: "out_of_lives",
        result: { kind: "survival", endReason: "out_of_lives" },
        score: 2400,
        answeredCount: 12,
        correctCount: 9,
        incorrectCount: 3,
        accuracy: 0.75,
        bestCombo: 4,
        questionsTotal: 30,
        livesRemaining: 0,
        durationMs: 150_000,
        feedback: [
          fb({
            kind: "timeout",
            originDeckId: "katakana",
            itemId: "k-sa",
            itemLabel: "サ",
            chosen: null,
            correctAnswer: "sa",
            questionIndex: 4,
          }),
          fb({
            originDeckId: "katakana",
            itemId: "k-ta",
            itemLabel: "タ",
            chosen: "chi",
            correctAnswer: "ta",
            questionIndex: 7,
          }),
        ],
      },
      {
        ...base,
        sessionId: crypto.randomUUID(),
        gameMode: "flashcards",
        deckId: "mixed",
        variant: "flashcards:deck",
        answeredCount: 10,
        correctCount: 8,
        incorrectCount: 2,
        accuracy: 0.8,
        questionsTotal: 10,
        durationMs: 120_000,
        feedback: [
          fb({
            kind: "self_grade_again",
            originDeckId: "hiragana",
            itemId: "k-ne",
            itemLabel: "ね",
            chosen: null,
            correctAnswer: "ne",
            questionIndex: 3,
          }),
          fb({
            kind: "incorrect_answer",
            originDeckId: "katakana",
            itemId: "k-ho",
            itemLabel: "ほ",
            chosen: "to",
            correctAnswer: "ho",
            questionIndex: 6,
          }),
        ],
      },
      {
        ...base,
        sessionId: crypto.randomUUID(),
        gameMode: "typeRomaji",
        deckId: "hiragana",
        endReason: "timed_out",
        result: {
          kind: "typeRomaji",
          endReason: "timed_out",
          totalSeconds: 120,
          timeUsedSeconds: 118,
          answeredIds: ["e1", "e2", "e3"],
          unanswered: [
            { id: "e4", glyph: "を", canonical: "o" },
            { id: "e5", glyph: "ん", canonical: "n" },
          ],
        },
        score: 3,
        answeredCount: 3,
        correctCount: 3,
        incorrectCount: 0,
        questionsTotal: 5,
        durationMs: 118_000,
      },
    ];
    window.localStorage.setItem(key, JSON.stringify({ version: 1, sessions }));
  }, HISTORY_KEY);
}

async function openProgress(page: Page) {
  await gotoApp(page);
  await page
    .getByRole("button", { name: /Progress/ })
    .first()
    .click();
  await expect(page.getByRole("heading", { name: "Keep going" })).toBeVisible();
}

test.describe("game history — guest", () => {
  test("new guest sees friendly empty states", async ({ page }) => {
    await gotoApp(page);
    await page
      .getByRole("button", { name: /Progress/ })
      .first()
      .click();
    await expect(page.getByText("Play a round and your history will show up here.")).toBeVisible();

    await page.getByRole("button", { name: /Session history/ }).click();
    await expect(page.getByText("No sessions yet")).toBeVisible();

    // Navigate back to Progress to access "Mistakes to review" button
    await page
      .getByRole("button", { name: /Back/ })
      .or(page.getByRole("button", { name: /Progress/ }))
      .click();
    await page.getByRole("button", { name: /Mistakes to review/ }).click();
    await expect(page.getByText("Nothing missed yet")).toBeVisible();
  });

  test("dashboard aggregates sessions and modes", async ({ page }) => {
    await seedHistory(page);
    await openProgress(page);

    // 4 sessions; objective accuracy excludes typeRomaji:
    // (6+9+8 correct) / (8+12+10 answered) = 23/30 ≈ 77%
    await expect(page.getByText("4 sessions recorded on this device.")).toBeVisible();
    await expect(page.getByText("77%")).toBeVisible();
    await expect(page.getByText("Speedrun")).toBeVisible();
    await expect(page.getByText("Survival")).toBeVisible();
    await expect(page.getByText("Type the Romaji")).toBeVisible();
  });

  test("history list opens a mode-aware session detail", async ({ page }) => {
    await seedHistory(page);
    await openProgress(page);
    await page.getByRole("button", { name: /Session history/ }).click();

    await expect(page.getByRole("heading", { name: "Your rounds" })).toBeVisible();
    await expect(page.getByText("Speedrun · Hiragana")).toBeVisible();
    await expect(page.getByText("Survival · Katakana")).toBeVisible();
    await expect(page.getByText("Mixed decks")).toBeVisible();

    // newest-first: typer session is last seeded → appears first? sessions are
    // stored in array order; open the speedrun row explicitly
    await page.getByRole("button", { name: /Speedrun · Hiragana/ }).click();
    await expect(page.getByRole("heading", { name: "Hiragana" })).toBeVisible();
    await expect(page.getByText("Missed (2)")).toBeVisible();
    await expect(page.getByText("you: i → a")).toBeVisible();
    await expect(page.getByText("you: ki → ka")).toBeVisible();
  });

  test("feedback kinds are distinguished (timeout vs self-grade vs wrong)", async ({ page }) => {
    await seedHistory(page);
    await openProgress(page);
    await page.getByRole("button", { name: /Session history/ }).click();

    await page.getByRole("button", { name: /Survival · Katakana/ }).click();
    await expect(page.getByText("Timed out → sa")).toBeVisible();
    await expect(page.getByText("you: chi → ta")).toBeVisible();

    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: /Flashcards · Mixed decks/ }).click();
    await expect(page.getByText("Graded “Again” → ne")).toBeVisible();
    await expect(page.getByText("you: to → ho")).toBeVisible();
  });

  test("typer session detail shows answered vs unanswered, no fake mistakes", async ({ page }) => {
    await seedHistory(page);
    await openProgress(page);
    await page.getByRole("button", { name: /Session history/ }).click();
    await page.getByRole("button", { name: /Type the Romaji · Hiragana/ }).click();

    // Wait for the session detail screen to render - heading shows deck name
    await expect(page.getByRole("heading").filter({ hasText: /Hiragana/ })).toBeVisible();
    await expect(page.getByText("3/5 characters typed in 118s of 120s.")).toBeVisible();
    await expect(page.getByText("を")).toBeVisible();
    await expect(page.getByText("ん")).toBeVisible();
    // no fabricated wrong-answer section for unanswered entries
    await expect(page.getByText(/Missed \(/)).toHaveCount(0);
  });

  test("mistakes review aggregates items and offers practice", async ({ page }) => {
    await seedHistory(page);
    await openProgress(page);
    await page.getByRole("button", { name: /Mistakes to review/ }).click();

    await expect(page.getByRole("heading", { name: "Mistakes to review" })).toBeVisible();
    await expect(page.getByText("6 items you've struggled with")).toBeVisible();
    await expect(page.getByText(/1× wrong/).first()).toBeVisible();
    await expect(page.getByText(/1× timeout/).first()).toBeVisible();
    await expect(page.getByText(/1× again/).first()).toBeVisible();

    // practice action navigates to the item's deck
    await page.getByRole("button", { name: "Practice" }).first().click();
    await expect(page.getByRole("heading", { name: "Hiragana" })).toBeVisible();
  });

  test("account screen offers guest mode and Google sign-in", async ({ page }) => {
    await seedHistory(page);
    await openProgress(page);
    await page.getByRole("button", { name: /My Profile/ }).click();
    await expect(page.getByRole("heading", { name: "Playing as guest" })).toBeVisible();
    // Supabase env is absent in test builds → graceful unavailable state
    await expect(
      page.getByRole("button", { name: /Sign in with Google|Sign-in unavailable/ }),
    ).toBeVisible();
  });
});
