import { expect, test, type Page } from "@playwright/test";
import { ALL_KANA_TYPES, buildQuestions } from "../src/data/decks";
import {
  buildFlashcardQuestions,
  resolveFlashcardPool,
  vocabAccepted,
  type FlashcardContext,
} from "../src/game/flashcards";
import {
  getVocabOppositeById,
  VOCAB_OPPOSITE_CATEGORIES,
  VOCAB_OPPOSITES,
} from "../src/data/vocabOpposites";
import type { FlashcardConfig, VocabOppositeEntry } from "../src/types";
import { gotoApp } from "./helpers";

/* ---------- pure logic ---------- */

function label(entry: VocabOppositeEntry): string {
  return `${entry.word} — ${entry.english}`;
}

/** deterministic PRNG so round builds are reproducible */
function lcg(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

test.describe("vocab-opposites — dataset", () => {
  test("has 34 entries with reciprocal oppositeId links", () => {
    expect(VOCAB_OPPOSITES).toHaveLength(34);
    const ids = new Set(VOCAB_OPPOSITES.map((e) => e.id));
    expect(ids.size).toBe(VOCAB_OPPOSITES.length);
    for (const entry of VOCAB_OPPOSITES) {
      const opposite = getVocabOppositeById(entry.oppositeId);
      expect(opposite, `${entry.id} -> ${entry.oppositeId}`).toBeTruthy();
      expect(opposite!.oppositeId).toBe(entry.id);
      expect(VOCAB_OPPOSITE_CATEGORIES).toContain(entry.category);
      expect(entry.kana.length).toBeGreaterThan(0);
      expect(entry.romaji.length).toBeGreaterThan(0);
      expect(entry.english.length).toBeGreaterThan(0);
    }
  });

  test("romaji uses doubled long vowels and the atsui pair is split", () => {
    const byId = new Map(VOCAB_OPPOSITES.map((e) => [e.id, e]));
    expect(byId.get("ookii")?.romaji).toBe("ookii");
    expect(byId.get("chiisai")?.romaji).toBe("chiisai");
    expect(byId.get("atarashii")?.romaji).toBe("atarashii");
    // 暑い (weather) vs 熱い (touch) share romaji but must be distinct ids
    expect(byId.get("atsui")?.word).toBe("暑い");
    expect(byId.get("atsui-touch")?.word).toBe("熱い");
    expect(byId.get("atsui")?.oppositeId).toBe("samui");
    expect(byId.get("atsui-touch")?.oppositeId).toBe("tsumetai");
  });
});

test.describe("vocab-opposites — buildQuestions", () => {
  const base = {
    deckId: "vocab-opposites" as const,
    mode: "speedrun" as const,
    challenge: null,
    kanaTypes: null,
  };

  test("speedrun builds 20 questions alternating JP→JP and EN→JP", () => {
    const questions = buildQuestions({ ...base, random: lcg(42) });
    expect(questions).toHaveLength(20);
    for (const [index, question] of questions.entries()) {
      const entry = VOCAB_OPPOSITES.find((e) => e.id === question.itemId)!;
      if (index % 2 === 0) {
        expect(question.prompt).toBe(entry.word);
      } else {
        expect(question.prompt).toBe(entry.english);
      }
    }
  });

  test("survival builds the full pool", () => {
    const questions = buildQuestions({ ...base, mode: "survival", random: lcg(7) });
    expect(questions).toHaveLength(VOCAB_OPPOSITES.length);
  });

  test("the true opposite is always the answer and never a distractor", () => {
    for (const seed of [1, 2, 3, 99, 1234]) {
      const questions = buildQuestions({
        ...base,
        choiceCount: 6,
        random: lcg(seed),
      });
      for (const question of questions) {
        const entry = VOCAB_OPPOSITES.find((e) => e.id === question.itemId)!;
        const opposite = getVocabOppositeById(entry.oppositeId)!;
        expect(question.options).toHaveLength(6);
        expect(question.options.filter((o) => o === label(opposite))).toHaveLength(1);
        expect(question.answerIndex).toBe(question.options.indexOf(label(opposite)));
        // the prompt entry itself must not appear as an option either
        expect(question.options).not.toContain(label(entry));
      }
    }
  });

  test("restricted poolIds still resolve the opposite from the full dataset", () => {
    const pair = ["ookii", "chiisai"];
    const questions = buildQuestions({
      ...base,
      mode: "survival",
      poolIds: pair,
      random: lcg(5),
    });
    expect(questions).toHaveLength(2);
    for (const question of questions) {
      const entry = VOCAB_OPPOSITES.find((e) => e.id === question.itemId)!;
      const opposite = getVocabOppositeById(entry.oppositeId)!;
      expect(question.options).toContain(label(opposite));
    }
  });
});

test.describe("vocab-opposites — flashcards", () => {
  const flashcardCtx = (): FlashcardContext => ({
    kanaTypes: ALL_KANA_TYPES,
    kanjiMastery: {},
    kanaMastery: {},
    vocabMastery: {},
    seenCorrect: { hiragana: [], katakana: [], "kanji-n5": [], "vocab-opposites": [] },
    customSets: [],
    customSelection: [],
  });

  const vocabConfig = (patch: Partial<FlashcardConfig> = {}): FlashcardConfig => ({
    deckId: "vocab-opposites",
    poolFilter: "all",
    customSetId: null,
    questionKind: null,
    challengeMode: "flip",
    direction: "standard",
    sessionSize: "all",
    autoSpeak: false,
    itemIds: null,
    ...patch,
  });

  test("custom pool filter contributes no vocab cards", () => {
    const pool = resolveFlashcardPool(vocabConfig({ poolFilter: "custom" }), flashcardCtx());
    expect(pool.filter((p) => p.deckId === "vocab-opposites")).toHaveLength(0);
  });

  test("type challenge accepts romaji and English meaning", () => {
    const entry = VOCAB_OPPOSITES.find((e) => e.id === "chiisai")!;
    const accepted = vocabAccepted(entry);
    expect(accepted).toContain("chiisai");
    expect(accepted).toContain("small");
    expect(accepted).toContain("little");

    const questions = buildFlashcardQuestions(
      [{ deckId: "vocab-opposites", entry }],
      vocabConfig({ challengeMode: "type", sessionSize: "all" }),
      flashcardCtx(),
    );
    expect(questions).toHaveLength(1);
    expect(questions[0].typePrompt).toBe("Type the romaji or meaning");
    expect(questions[0].freeTextReadingAccepted).toContain("chiisai");
    expect(questions[0].freeTextAccepted).toContain("small");
  });
});

/* ---------- UI ---------- */

async function openVocabDeck(page: Page) {
  await gotoApp(page);
  await page.getByRole("button", { name: /Opposite Words/ }).click();
  await expect(page.getByRole("heading", { name: "Opposite Words" })).toBeVisible();
}

test.describe("vocab-opposites — UI", () => {
  test("lobby shows the deck and deck screen offers study/speedrun/survival/flashcards", async ({
    page,
  }) => {
    await gotoApp(page);
    await expect(page.getByText("34 words · Antonyms")).toBeVisible();
    await openVocabDeck(page);
    await expect(page.getByRole("button", { name: /Study/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /Speedrun/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /Survival/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /Flashcards/ })).toBeVisible();
  });

  test("study screen shows pair detail and clicking the opposite selects it", async ({ page }) => {
    await openVocabDeck(page);
    await page.getByRole("button", { name: /Study/ }).click();
    const card = page.locator(".study-card").first();
    await card.click();
    await expect(page.locator(".study-detail__body")).toBeVisible();
    const oppositeButton = page.locator(".study-example--button");
    await expect(oppositeButton).toBeVisible();
    await oppositeButton.click();
    // detail now shows the partner word
    await expect(page.locator(".study-detail__glyph")).not.toHaveText("");
  });

  test("speedrun round commits answers into vocabMastery and seenCorrect", async ({ page }) => {
    await openVocabDeck(page);
    await page.getByRole("button", { name: /Speedrun/ }).click();
    await expect(page.locator(".prompt-card__glyph")).toBeVisible();

    // answer the first question correctly: prompt is word (JP) or english (EN);
    // the correct option is always the opposite's "word — english" label
    const prompt = (await page.locator(".prompt-card__glyph").innerText()).trim();
    const entry = VOCAB_OPPOSITES.find((e) => e.word === prompt || e.english === prompt);
    expect(entry).toBeTruthy();
    const opposite = getVocabOppositeById(entry!.oppositeId)!;
    await page
      .locator(".option-btn", { hasText: label(opposite) })
      .first()
      .click();

    await expect(page.getByText("Question 2/20")).toBeVisible({ timeout: 3000 });

    // mastery writes are async (effect → setSave → writeSave) — poll
    await expect
      .poll(async () => {
        const save = await page.evaluate(() =>
          JSON.parse(localStorage.getItem("pekok-save-v1") ?? "{}"),
        );
        return {
          correct: save.vocabMastery?.[entry!.id]?.correct ?? 0,
          seen: (save.seenCorrect?.["vocab-opposites"] ?? []).includes(entry!.id),
        };
      })
      .toEqual({ correct: 1, seen: true });
  });

  test("flashcard session shows the opposite on the card back", async ({ page }) => {
    await gotoApp(page);
    await page
      .getByRole("button", { name: /Flashcards/ })
      .first()
      .click();
    await page.getByRole("button", { name: /反意語 Opposite Words/ }).click();
    await page.getByRole("button", { name: /Start ·/ }).click();
    await expect(page.locator(".flashcard-scene")).toBeVisible();

    await page.locator(".flashcard-scene").click();
    await expect(page.locator(".flashcard-inner.is-flipped")).toHaveCount(1);
    await expect(page.locator(".flashcard-back__example-meaning")).toContainText("Opposite");
    // once flipped, the card is gradeable: grade buttons enabled
    await expect(page.locator(".flashcard-grade__again")).toBeEnabled();
    await expect(page.locator(".flashcard-grade__gotit")).toBeEnabled();

    await page.locator(".flashcard-grade__gotit").click();
    await expect(page.getByText(/Card 2\//)).toBeVisible({ timeout: 3000 });
  });

  test("old saves without vocabMastery load with clean defaults", async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem(
        "pekok-save-v1",
        JSON.stringify({
          prefs: { theme: "light", sound: true },
          mastery: { hiragana: 50 },
          seenCorrect: { hiragana: ["hira-a"] },
        }),
      );
    });
    await gotoApp(page);
    await openVocabDeck(page);
    await page.getByRole("button", { name: /Speedrun/ }).click();
    await expect(page.locator(".prompt-card__glyph")).toBeVisible();
    // mastery write path still works and produces a well-formed save
    const prompt = (await page.locator(".prompt-card__glyph").innerText()).trim();
    const entry = VOCAB_OPPOSITES.find((e) => e.word === prompt || e.english === prompt)!;
    const opposite = getVocabOppositeById(entry.oppositeId)!;
    await page
      .locator(".option-btn", { hasText: label(opposite) })
      .first()
      .click();
    await expect(page.getByText("Question 2/20")).toBeVisible({ timeout: 3000 });
    await expect
      .poll(async () => {
        const save = await page.evaluate(() =>
          JSON.parse(localStorage.getItem("pekok-save-v1") ?? "{}"),
        );
        return {
          mastered: Boolean(save.vocabMastery?.[entry.id]),
          seen: (save.seenCorrect?.["vocab-opposites"] ?? []).includes(entry.id),
          hira: save.mastery?.hiragana ?? 0, // old fields preserved
        };
      })
      .toEqual({ mastered: true, seen: true, hira: 50 });
  });
});
