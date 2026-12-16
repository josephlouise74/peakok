import { describe, expect, it } from "vitest";
import { appReducer, initialAppState } from "./reducer";
import { defaultSave } from "./save";
import { speedrunPoints } from "./scoring";
import type { AppState, QuizQuestion } from "../types";

const NOW = 1_700_000_000_000;

function reduce(state: AppState, ...actions: Parameters<typeof appReducer>[1][]): AppState {
  return actions.reduce(appReducer, state);
}

function openHiraganaDeck(state = initialAppState()): AppState {
  return reduce(state, { type: "openDeck", deckId: "hiragana" });
}

describe("initialAppState", () => {
  it("starts in the lobby with no round", () => {
    const state = initialAppState();
    expect(state.screen).toBe("lobby");
    expect(state.mode).toBeNull();
    expect(state.deckId).toBeNull();
    expect(state.questions).toEqual([]);
    expect(state.saveLoaded).toBe(false);
    expect(state.lives).toBe(3);
  });
});

describe("hydrate / syncSave", () => {
  it("hydrate applies persisted prefs and marks saveLoaded", () => {
    const save = {
      ...defaultSave(),
      prefs: { theme: "dark" as const, sound: false },
      packSize: 20 as const,
      learnPrefs: { sessionSize: 30 as const, order: "shuffled" as const },
    };
    const state = appReducer(initialAppState(), { type: "hydrate", save });
    expect(state.soundOn).toBe(false);
    expect(state.theme).toBe("dark");
    expect(state.packSize).toBe(20);
    expect(state.learnPrefs.order).toBe("shuffled");
    expect(state.saveLoaded).toBe(true);
  });

  it("syncSave does not set saveLoaded", () => {
    const state = appReducer(initialAppState(), { type: "syncSave", save: defaultSave() });
    expect(state.saveLoaded).toBe(false);
  });
});

describe("deck navigation guards", () => {
  it("openDeck sets the deck and default challenge", () => {
    const hira = openHiraganaDeck();
    expect(hira.screen).toBe("deck");
    expect(hira.deckId).toBe("hiragana");
    expect(hira.challenge).toBeNull();

    const kanji = reduce(initialAppState(), { type: "openDeck", deckId: "kanji-n5" });
    expect(kanji.challenge).toBe("meaning");
  });

  it("selectChallenge only applies to kanji", () => {
    const hira = openHiraganaDeck();
    const unchanged = appReducer(hira, { type: "selectChallenge", challenge: "reading" });
    expect(unchanged).toBe(hira);

    const kanji = reduce(initialAppState(), { type: "openDeck", deckId: "kanji-n5" });
    const next = appReducer(kanji, { type: "selectChallenge", challenge: "listening" });
    expect(next.challenge).toBe("listening");
  });

  it("chooseMode requires a deck", () => {
    const state = initialAppState();
    expect(appReducer(state, { type: "chooseMode", mode: "speedrun", now: NOW })).toBe(state);
  });
});

describe("speedrun quiz flow", () => {
  function startQuiz(): AppState {
    return reduce(openHiraganaDeck(), { type: "chooseMode", mode: "speedrun", now: NOW });
  }

  it("builds a question round and resets scoring", () => {
    const state = startQuiz();
    expect(state.screen).toBe("quiz");
    expect(state.mode).toBe("speedrun");
    expect(state.questions.length).toBeGreaterThan(0);
    expect(state.currentIndex).toBe(0);
    expect(state.score).toBe(0);
    expect(state.roundStartedAt).toBe(NOW);
  });

  it("correct answer scores speedrun points and builds combo", () => {
    const state = startQuiz();
    const question = state.questions[0];
    const next = appReducer(state, {
      type: "answer",
      optionIndex: question.answerIndex,
      now: NOW + 500,
    });
    expect(next.committed).toBe(true);
    expect(next.combo).toBe(1);
    expect(next.bestCombo).toBe(1);
    expect(next.correctCount).toBe(1);
    expect(next.score).toBe(speedrunPoints(500));
    expect(next.answers).toHaveLength(1);
    expect(next.mistakes).toHaveLength(0);
    expect(next.lastPick).toEqual({ optionIndex: question.answerIndex, isCorrect: true });
  });

  it("wrong answer resets combo and records a mistake", () => {
    const state = startQuiz();
    const question = state.questions[0];
    const wrongIndex = question.options.findIndex((_, i) => i !== question.answerIndex);
    const next = appReducer(state, { type: "answer", optionIndex: wrongIndex, now: NOW + 100 });
    expect(next.combo).toBe(0);
    expect(next.score).toBe(0);
    expect(next.mistakes).toHaveLength(1);
    expect(next.answers[0].isCorrect).toBe(false);
  });

  it("ignores answers before commit, after commit, and out of range", () => {
    const state = startQuiz();
    const before = appReducer(state, { type: "answer", optionIndex: 0, now: NOW });
    // optionIndex 0 may or may not be correct — just verify a second answer is ignored
    const question = state.questions[0];
    const committed = appReducer(before, {
      type: "answer",
      optionIndex: question.answerIndex,
      now: NOW + 10,
    });
    expect(committed).toBe(before);
    const outOfRange = appReducer(state, { type: "answer", optionIndex: 999, now: NOW });
    expect(outOfRange).toBe(state);
  });

  it("advance moves to the next question and resets commit", () => {
    const state = startQuiz();
    const answered = appReducer(state, {
      type: "answer",
      optionIndex: state.questions[0].answerIndex,
      now: NOW + 200,
    });
    const next = appReducer(answered, { type: "advance", now: NOW + 300 });
    expect(next.currentIndex).toBe(1);
    expect(next.committed).toBe(false);
    expect(next.questionShownAt).toBe(NOW + 300);
  });

  it("advance without commit is a no-op", () => {
    const state = startQuiz();
    expect(appReducer(state, { type: "advance", now: NOW + 1 })).toBe(state);
  });

  it("finishes to summary after the last question", () => {
    let state = startQuiz();
    // answer every question
    while (!state.roundEnded) {
      const q = state.questions[state.currentIndex];
      state = appReducer(state, {
        type: "answer",
        optionIndex: q.answerIndex,
        now: NOW + state.answeredCount,
      });
      state = appReducer(state, { type: "advance", now: NOW + state.answeredCount + 1 });
    }
    expect(state.screen).toBe("summary");
    expect(state.roundEnded).toBe(true);
    expect(state.elapsedMs).toBeGreaterThanOrEqual(0);
  });

  it("timeout is a no-op without a question deadline", () => {
    const state = startQuiz();
    expect(appReducer(state, { type: "timeout", now: NOW + 999_999 })).toBe(state);
  });
});

describe("survival round", () => {
  function startSurvival(): AppState {
    let state = reduce(openHiraganaDeck(), { type: "chooseMode", mode: "survival", now: NOW });
    expect(state.screen).toBe("survivalSetup");
    state = appReducer(state, { type: "updateSurvivalPref", patch: { timer: "5s" } });
    return appReducer(state, { type: "startSurvival", now: NOW });
  }

  it("builds a survival round with lives and a deadline", () => {
    const state = startSurvival();
    expect(state.screen).toBe("survival");
    expect(state.mode).toBe("survival");
    expect(state.lives).toBe(3);
    expect(state.questionDeadline).toBe(NOW + 5000);
  });

  it("wrong answers cost a life", () => {
    const state = startSurvival();
    const question = state.questions[0];
    const wrongIndex = question.options.findIndex((_, i) => i !== question.answerIndex);
    const next = appReducer(state, { type: "answer", optionIndex: wrongIndex, now: NOW + 100 });
    expect(next.lives).toBe(2);
    expect(next.combo).toBe(0);
  });

  it("timeout after the deadline records a miss and loses a life", () => {
    const state = startSurvival();
    const next = appReducer(state, { type: "timeout", now: NOW + 5000 });
    expect(next.committed).toBe(true);
    expect(next.lives).toBe(2);
    expect(next.mistakes).toHaveLength(1);
    expect(next.mistakes[0].chosen).toBe("Time's up!");
    expect(next.questionDeadline).toBeNull();
  });

  it("timeout before the deadline is ignored", () => {
    const state = startSurvival();
    expect(appReducer(state, { type: "timeout", now: NOW + 4999 })).toBe(state);
  });
});

describe("flashcards", () => {
  function startFlipSession(): AppState {
    let state = appReducer(initialAppState(), { type: "openFlashcardSetup", from: "lobby" });
    state = appReducer(state, {
      type: "updateFlashcardPref",
      patch: { deckId: "hiragana", sessionSize: 10 },
    });
    return appReducer(state, { type: "startFlashcards", now: NOW });
  }

  it("setup → session produces self-graded cards", () => {
    const state = startFlipSession();
    expect(state.screen).toBe("flashcards");
    expect(state.mode).toBe("flashcards");
    expect(state.questions).toHaveLength(10);
    expect(state.questions[0].card).toBeDefined();
  });

  it("gradeFlashcard commits a self-grade and scores points", () => {
    const state = startFlipSession();
    const next = appReducer(state, { type: "gradeFlashcard", correct: true, now: NOW + 1000 });
    expect(next.committed).toBe(true);
    expect(next.correctCount).toBe(1);
    expect(next.score).toBe(speedrunPoints(1000));
    expect(next.answers[0].chosen).toBe("Got it");
    expect(next.lastPick?.optionIndex).toBe(-3);
  });

  it("a second grade is ignored once committed", () => {
    const state = startFlipSession();
    const graded = appReducer(state, { type: "gradeFlashcard", correct: true, now: NOW + 500 });
    expect(appReducer(graded, { type: "gradeFlashcard", correct: false, now: NOW + 600 })).toBe(
      graded,
    );
  });

  it("submitRecallText is ignored on flip-mode cards", () => {
    const state = startFlipSession();
    expect(appReducer(state, { type: "submitRecallText", value: "test", now: NOW })).toBe(state);
  });

  it("type challenge accepts a correct typed answer", () => {
    let state = appReducer(initialAppState(), { type: "openFlashcardSetup", from: "lobby" });
    state = appReducer(state, {
      type: "updateFlashcardPref",
      patch: { deckId: "hiragana", sessionSize: 10, challengeMode: "type" },
    });
    state = appReducer(state, { type: "startFlashcards", now: NOW });
    const canonical = state.questions[0].freeTextCanonical!;
    const next = appReducer(state, {
      type: "submitRecallText",
      value: canonical,
      now: NOW + 250,
    });
    expect(next.committed).toBe(true);
    expect(next.correctCount).toBe(1);
    expect(next.answers[0].isCorrect).toBe(true);
  });

  it("type challenge rejects a wrong typed answer", () => {
    let state = appReducer(initialAppState(), { type: "openFlashcardSetup", from: "lobby" });
    state = appReducer(state, {
      type: "updateFlashcardPref",
      patch: { deckId: "hiragana", sessionSize: 10, challengeMode: "type" },
    });
    state = appReducer(state, { type: "startFlashcards", now: NOW });
    const next = appReducer(state, {
      type: "submitRecallText",
      value: "zzz-definitely-wrong",
      now: NOW + 250,
    });
    expect(next.committed).toBe(true);
    expect(next.correctCount).toBe(0);
    expect(next.mistakes).toHaveLength(1);
  });

  it("startFlashcards with an empty pool stays on setup", () => {
    let state = appReducer(initialAppState(), { type: "openFlashcardSetup", from: "lobby" });
    state = appReducer(state, {
      type: "updateFlashcardPref",
      patch: { deckId: "kanji-n5", poolFilter: "custom", customSetId: null },
    });
    // customSelection is empty → kanji custom pool is empty
    const next = appReducer(state, { type: "startFlashcards", now: NOW });
    expect(next).toBe(state);
    expect(next.screen).toBe("flashcardSetup");
  });
});

describe("exitToLobby / restartRound", () => {
  it("exitToLobby clears the round and returns to lobby", () => {
    let state = reduce(openHiraganaDeck(), { type: "chooseMode", mode: "speedrun", now: NOW });
    state = appReducer(state, {
      type: "answer",
      optionIndex: state.questions[0].answerIndex,
      now: NOW + 1,
    });
    const next = appReducer(state, { type: "exitToLobby" });
    expect(next.screen).toBe("lobby");
    expect(next.mode).toBeNull();
    expect(next.deckId).toBeNull();
    expect(next.questions).toEqual([]);
    expect(next.score).toBe(0);
  });

  it("restartRound rebuilds the round", () => {
    const state = reduce(openHiraganaDeck(), { type: "chooseMode", mode: "speedrun", now: NOW });
    const answered = appReducer(state, {
      type: "answer",
      optionIndex: state.questions[0].answerIndex,
      now: NOW + 100,
    });
    const restarted = appReducer(answered, { type: "restartRound", now: NOW + 200 });
    expect(restarted.score).toBe(0);
    expect(restarted.currentIndex).toBe(0);
    expect(restarted.committed).toBe(false);
    expect(restarted.roundId).toBe(state.roundId + 1);
  });
});

describe("mpPractice rounds", () => {
  const practiceQuestions = [
    {
      itemId: "i1",
      prompt: "あ",
      options: ["a", "i"],
      answerIndex: 0,
      answerLabel: "a",
      itemLabel: "a",
      originDeckId: "hiragana" as const,
    },
    {
      itemId: "i2",
      prompt: "い",
      options: ["i", "u"],
      answerIndex: 0,
      answerLabel: "i",
      itemLabel: "i",
      originDeckId: "hiragana" as const,
    },
  ];

  function startPractice(): AppState {
    return appReducer(initialAppState(), {
      type: "startMpPractice",
      deckId: "hiragana",
      questions: practiceQuestions,
      now: NOW,
    });
  }

  it("starts a dealt-question round on the mpPractice screen", () => {
    const state = startPractice();
    expect(state.screen).toBe("mpPractice");
    expect(state.mode).toBe("mpPractice");
    expect(state.deckId).toBe("hiragana");
    // dealt questions are used verbatim — never rebuilt from the deck pool
    expect(state.questions.map((q) => q.itemId)).toEqual(["i1", "i2"]);
    expect(state.questions).toHaveLength(2);
  });

  it("ignores an empty question set", () => {
    const state = initialAppState();
    const next = appReducer(state, {
      type: "startMpPractice",
      deckId: "hiragana",
      questions: [],
      now: NOW,
    });
    expect(next).toBe(state);
  });

  it("answers flow through the normal pipeline and finish on mpPracticeDone", () => {
    let state = startPractice();
    state = appReducer(state, {
      type: "answer",
      optionIndex: 0,
      now: NOW + 100,
    });
    expect(state.committed).toBe(true);
    expect(state.answers).toHaveLength(1);
    state = appReducer(state, { type: "advance", now: NOW + 200 });
    expect(state.currentIndex).toBe(1);
    state = appReducer(state, {
      type: "answer",
      optionIndex: 1,
      now: NOW + 300,
    });
    state = appReducer(state, { type: "advance", now: NOW + 400 });
    expect(state.screen).toBe("mpPracticeDone");
    expect(state.roundEnded).toBe(true);
    expect(state.correctCount).toBe(1);
    expect(state.mistakes).toHaveLength(1);
    expect(state.mistakes[0].itemId).toBe("i2");
  });

  it("restartRound replays the same dealt questions", () => {
    const state = startPractice();
    const restarted = appReducer(state, { type: "restartRound", now: NOW + 500 });
    expect(restarted.screen).toBe("mpPractice");
    expect(restarted.questions.map((q) => q.itemId)).toEqual(["i1", "i2"]);
    expect(restarted.score).toBe(0);
  });

  it("typed practice questions submit via submitRecallText", () => {
    const typed: QuizQuestion[] = [
      {
        itemId: "hira-kya",
        prompt: "きゃ",
        options: [],
        answerIndex: -1,
        answerLabel: "kya",
        itemLabel: "きゃ",
        originDeckId: "hiragana",
        typePrompt: "Type the romaji",
        freeTextAccepted: ["kya"],
        freeTextCanonical: "kya",
      },
    ];
    let state = appReducer(initialAppState(), {
      type: "startMpPractice",
      deckId: "hiragana",
      questions: typed,
      now: NOW,
    });
    expect(state.screen).toBe("mpPractice");
    state = appReducer(state, {
      type: "submitRecallText",
      value: "KYA",
      now: NOW + 100,
    });
    expect(state.committed).toBe(true);
    expect(state.answers[0].isCorrect).toBe(true);
    expect(state.answers[0].chosen).toBe("KYA");
    state = appReducer(state, { type: "advance", now: NOW + 200 });
    expect(state.screen).toBe("mpPracticeDone");
  });

  it("typed practice rejects wrong romaji and non-mpPractice screens", () => {
    const typed: QuizQuestion[] = [
      {
        itemId: "hira-kya",
        prompt: "きゃ",
        options: [],
        answerIndex: -1,
        answerLabel: "kya",
        itemLabel: "きゃ",
        freeTextAccepted: ["kya"],
        freeTextCanonical: "kya",
      },
    ];
    let state = appReducer(initialAppState(), {
      type: "startMpPractice",
      deckId: "hiragana",
      questions: typed,
      now: NOW,
    });
    state = appReducer(state, {
      type: "submitRecallText",
      value: "kwa",
      now: NOW + 100,
    });
    expect(state.committed).toBe(true);
    expect(state.answers[0].isCorrect).toBe(false);
    expect(state.mistakes).toHaveLength(1);
  });
});
