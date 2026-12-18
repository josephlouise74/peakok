import { afterEach, describe, expect, it } from "vitest";
import {
  aggregateFeedback,
  appendSession,
  buildRoundSession,
  buildTyperSession,
  clearHistory,
  computeStats,
  computeStreak,
  HISTORY_KEY,
  loadHistory,
  MAX_HISTORY_SESSIONS,
  type GameSessionRecord,
} from "./history";
import { initialAppState } from "./reducer";
import { defaultSave } from "./save";
import type { AppState, FlashcardConfig, QuizQuestion } from "../types";

function mockLocalStorage(initial: Record<string, string> = {}) {
  const store = new Map(Object.entries(initial));
  const localStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
    clear: () => store.clear(),
    key: () => null,
    get length() {
      return store.size;
    },
  };
  (globalThis as { window?: unknown }).window = { localStorage };
  return store;
}

afterEach(() => {
  delete (globalThis as { window?: unknown }).window;
});

function question(overrides: Partial<QuizQuestion> = {}): QuizQuestion {
  return {
    itemId: "hira-a",
    itemLabel: "あ",
    prompt: "あ",
    options: ["a", "i", "u", "e"],
    answerIndex: 0,
    answerLabel: "a",
    ...overrides,
  };
}

function roundState(overrides: Partial<AppState> = {}): AppState {
  return {
    ...initialAppState(),
    mode: "speedrun",
    deckId: "hiragana",
    roundStartedAt: 1_000_000,
    questions: [
      question(),
      question({ itemId: "hira-ka", itemLabel: "か", prompt: "か", answerLabel: "ka" }),
    ],
    answeredCount: 2,
    correctCount: 1,
    score: 200,
    bestCombo: 1,
    elapsedMs: 4_000,
    answers: [
      {
        itemId: "hira-a",
        itemLabel: "あ",
        chosen: "a",
        correct: "a",
        isCorrect: true,
        responseMs: 1_000,
      },
      {
        itemId: "hira-ka",
        itemLabel: "か",
        chosen: "ki",
        correct: "ka",
        isCorrect: false,
        responseMs: 2_000,
      },
    ],
    mistakes: [
      {
        itemId: "hira-ka",
        itemLabel: "か",
        chosen: "ki",
        correct: "ka",
        isCorrect: false,
        responseMs: 2_000,
      },
    ],
    roundConfig: {
      poolIds: null,
      questionKind: null,
      choiceCount: 4,
      lives: 3,
      timerMs: 0,
      ramp: null,
      origin: "deck",
    },
    ...overrides,
  };
}

describe("buildRoundSession — speedrun", () => {
  it("records a completed quiz session with objective feedback", () => {
    const record = buildRoundSession(roundState(), { status: "completed", endedAt: 1_005_000 });
    expect(record).not.toBeNull();
    expect(record!.gameMode).toBe("speedrun");
    expect(record!.status).toBe("completed");
    expect(record!.endReason).toBe("completed");
    expect(record!.deckId).toBe("hiragana");
    expect(record!.variant).toBe("deck");
    expect(record!.score).toBe(200);
    expect(record!.answeredCount).toBe(2);
    expect(record!.correctCount).toBe(1);
    expect(record!.incorrectCount).toBe(1);
    expect(record!.accuracy).toBeCloseTo(0.5);
    expect(record!.questionsTotal).toBe(2);
    expect(record!.durationMs).toBe(5_000);
    expect(record!.feedback).toHaveLength(1);
    const fb = record!.feedback[0];
    expect(fb.kind).toBe("incorrect_answer");
    expect(fb.itemId).toBe("hira-ka");
    expect(fb.chosen).toBe("ki");
    expect(fb.correctAnswer).toBe("ka");
    expect(fb.questionIndex).toBe(1);
    expect(fb.snapshot.answerLabel).toBe("ka");
  });

  it("returns null for non-round modes", () => {
    expect(buildRoundSession(roundState({ mode: "study" }), { status: "completed" })).toBeNull();
    expect(
      buildRoundSession(roundState({ roundStartedAt: null }), { status: "completed" }),
    ).toBeNull();
  });
});

describe("buildRoundSession — survival", () => {
  const survivalConfig: AppState["roundConfig"] & object = {
    poolIds: null,
    questionKind: null,
    choiceCount: 4 as const,
    lives: 3,
    timerMs: 10_000,
    ramp: { start: 10, step: 5, every: 10 },
    origin: "survival" as const,
  };

  it("records out_of_lives as a completed session", () => {
    const record = buildRoundSession(
      roundState({
        mode: "survival",
        lives: 0,
        correctCount: 4,
        roundConfig: survivalConfig,
        survivalPrefs: defaultSave().survivalPrefs,
      }),
      { status: "completed" },
    );
    expect(record!.endReason).toBe("out_of_lives");
    expect(record!.status).toBe("completed");
    expect(record!.livesRemaining).toBe(0);
    expect(record!.result.kind).toBe("survival");
    if (record!.result.kind === "survival") {
      expect(record!.result.livesConfigured).toBe(3);
      expect(record!.result.timerMs).toBe(10_000);
    }
  });

  it("records target_reached", () => {
    const record = buildRoundSession(
      roundState({
        mode: "survival",
        lives: 2,
        correctCount: 15,
        answeredCount: 18,
        roundConfig: survivalConfig,
      }),
      { status: "completed" },
    );
    expect(record!.endReason).toBe("target_reached");
  });

  it("records pool_exhausted", () => {
    const record = buildRoundSession(
      roundState({
        mode: "survival",
        lives: 3,
        correctCount: 4,
        roundConfig: survivalConfig,
      }),
      { status: "completed" },
    );
    expect(record!.endReason).toBe("pool_exhausted");
  });
});

describe("buildRoundSession — feedback kinds", () => {
  it("maps timeout answers to the timeout kind with null chosen", () => {
    const state = roundState({
      answers: [
        {
          itemId: "hira-a",
          itemLabel: "あ",
          chosen: "Time's up!",
          correct: "a",
          isCorrect: false,
          responseMs: 10_000,
        },
      ],
      mistakes: [
        {
          itemId: "hira-a",
          itemLabel: "あ",
          chosen: "Time's up!",
          correct: "a",
          isCorrect: false,
          responseMs: 10_000,
        },
      ],
      answeredCount: 1,
      correctCount: 0,
    });
    const record = buildRoundSession(state, { status: "completed" });
    expect(record!.feedback[0].kind).toBe("timeout");
    expect(record!.feedback[0].chosen).toBeNull();
    expect(record!.feedback[0].correctAnswer).toBe("a");
  });

  it("maps flashcard flip Again to self_grade_again with null chosen", () => {
    const flashcardConfig: FlashcardConfig = {
      deckId: "hiragana",
      poolFilter: "all",
      customSetId: null,
      questionKind: null,
      challengeMode: "flip",
      direction: "standard",
      sessionSize: "all",
      autoSpeak: true,
      itemIds: null,
    };
    const state = roundState({
      mode: "flashcards",
      deckId: "hiragana",
      flashcardConfig,
      flashcardFrom: "lobby",
      answers: [
        {
          itemId: "hira-a",
          itemLabel: "あ",
          chosen: "Again",
          correct: "a",
          isCorrect: false,
          responseMs: 3_000,
        },
      ],
      mistakes: [
        {
          itemId: "hira-a",
          itemLabel: "あ",
          chosen: "Again",
          correct: "a",
          isCorrect: false,
          responseMs: 3_000,
        },
      ],
      answeredCount: 1,
      correctCount: 0,
    });
    const record = buildRoundSession(state, { status: "completed" });
    expect(record!.gameMode).toBe("flashcards");
    expect(record!.variant).toBe("flashcards:lobby");
    expect(record!.deckId).toBe("hiragana");
    expect(record!.feedback[0].kind).toBe("self_grade_again");
    expect(record!.feedback[0].chosen).toBeNull();
    if (record!.result.kind === "flashcards") {
      expect(record!.result.againCount).toBe(1);
      expect(record!.result.config.challengeMode).toBe("flip");
    }
  });

  it("maps flashcard type-mode failures to incorrect_answer with typed text", () => {
    const flashcardConfig: FlashcardConfig = {
      deckId: "hiragana",
      poolFilter: "all",
      customSetId: null,
      questionKind: null,
      challengeMode: "type",
      direction: "standard",
      sessionSize: "all",
      autoSpeak: true,
      itemIds: null,
    };
    const state = roundState({
      mode: "flashcards",
      flashcardConfig,
      answers: [
        {
          itemId: "hira-a",
          itemLabel: "あ",
          chosen: "i",
          correct: "a",
          isCorrect: false,
          responseMs: 2_500,
          kind: "meaning",
        },
      ],
      mistakes: [
        {
          itemId: "hira-a",
          itemLabel: "あ",
          chosen: "i",
          correct: "a",
          isCorrect: false,
          responseMs: 2_500,
          kind: "meaning",
        },
      ],
      answeredCount: 1,
      correctCount: 0,
    });
    const record = buildRoundSession(state, { status: "completed" });
    expect(record!.feedback[0].kind).toBe("incorrect_answer");
    expect(record!.feedback[0].chosen).toBe("i");
  });

  it("records abandoned sessions with partial feedback", () => {
    const record = buildRoundSession(roundState(), {
      status: "abandoned",
      endReason: "explicit_exit",
      endedAt: 1_003_000,
    });
    expect(record!.status).toBe("abandoned");
    expect(record!.endReason).toBe("explicit_exit");
    expect(record!.feedback).toHaveLength(1);
  });
});

describe("buildTyperSession", () => {
  const entries = [
    { id: "typer-hira-a", glyph: "あ", accepted: ["a"], canonical: "a" },
    { id: "typer-hira-ka", glyph: "か", accepted: ["ka"], canonical: "ka" },
    { id: "typer-hira-sa", glyph: "さ", accepted: ["sa"], canonical: "sa" },
  ];

  it("records answered/unanswered without fabricating mistakes", () => {
    const record = buildTyperSession({
      deckId: "hiragana",
      kanaTypes: ["basic", "dakuten", "handakuten", "yoon", "extended"],
      startedAt: 5_000,
      endedAt: 65_000,
      status: "completed",
      endReason: "timed_out",
      totalSeconds: 180,
      order: entries,
      answers: { "typer-hira-a": "a" },
    });
    expect(record.gameMode).toBe("typeRomaji");
    expect(record.status).toBe("completed");
    expect(record.endReason).toBe("timed_out");
    expect(record.answeredCount).toBe(1);
    expect(record.correctCount).toBe(1);
    expect(record.score).toBe(1);
    expect(record.questionsTotal).toBe(3);
    expect(record.accuracy).toBeNull();
    expect(record.feedback).toHaveLength(0);
    expect(record.result.kind).toBe("typeRomaji");
    if (record.result.kind === "typeRomaji") {
      expect(record.result.answeredIds).toEqual(["typer-hira-a"]);
      expect(record.result.unanswered.map((u) => u.id)).toEqual(["typer-hira-ka", "typer-hira-sa"]);
      expect(record.result.timeUsedSeconds).toBe(60);
    }
  });
});

function session(id: string, startedAt: number): GameSessionRecord {
  const record = buildRoundSession(roundState({ roundStartedAt: startedAt }), {
    status: "completed",
    endedAt: startedAt + 1000,
  })!;
  return { ...record, sessionId: id };
}

describe("history store", () => {
  it("appends newest-first and dedupes by sessionId", () => {
    mockLocalStorage();
    appendSession(session("s1", 100));
    appendSession(session("s2", 200));
    appendSession(session("s1", 100)); // duplicate id → replaced, not doubled
    const sessions = loadHistory();
    expect(sessions.map((s) => s.sessionId)).toEqual(["s1", "s2"]);
  });

  it("survives a reload round-trip", () => {
    const store = mockLocalStorage();
    appendSession(session("s1", 100));
    const raw = store.get(HISTORY_KEY);
    expect(raw).toBeTruthy();
    const sessions = loadHistory();
    expect(sessions).toHaveLength(1);
    expect(sessions[0].feedback).toHaveLength(1);
  });

  it("returns empty on corrupt data", () => {
    mockLocalStorage({ [HISTORY_KEY]: "{not json" });
    expect(loadHistory()).toEqual([]);
    mockLocalStorage({ [HISTORY_KEY]: JSON.stringify({ version: 1, sessions: "junk" }) });
    expect(loadHistory()).toEqual([]);
    mockLocalStorage({
      [HISTORY_KEY]: JSON.stringify({
        version: 1,
        sessions: [{ sessionId: 42, gameMode: "nope", status: "weird", startedAt: "x" }],
      }),
    });
    expect(loadHistory()).toEqual([]);
  });

  it("drops malformed sessions but keeps valid ones", () => {
    const good = session("good", 100);
    mockLocalStorage({
      [HISTORY_KEY]: JSON.stringify({
        version: 1,
        sessions: [good, { garbage: true }, null, "x"],
      }),
    });
    const sessions = loadHistory();
    expect(sessions).toHaveLength(1);
    expect(sessions[0].sessionId).toBe("good");
  });

  it("trims to MAX_HISTORY_SESSIONS", () => {
    mockLocalStorage();
    for (let i = 0; i < MAX_HISTORY_SESSIONS + 10; i++) {
      appendSession(session(`s${i}`, i));
    }
    expect(loadHistory()).toHaveLength(MAX_HISTORY_SESSIONS);
    // newest first → s{MAX+9} … s10 kept, oldest dropped
    expect(loadHistory()[0].sessionId).toBe(`s${MAX_HISTORY_SESSIONS + 9}`);
  });

  it("clearHistory empties the store", () => {
    mockLocalStorage();
    appendSession(session("s1", 100));
    clearHistory();
    expect(loadHistory()).toEqual([]);
  });
});

describe("aggregations", () => {
  function sessionWith(
    id: string,
    startedAt: number,
    mode: GameSessionRecord["gameMode"] = "speedrun",
  ): GameSessionRecord {
    const base = session(id, startedAt);
    if (mode === "typeRomaji") {
      return buildTyperSession({
        deckId: "hiragana",
        kanaTypes: ["basic", "dakuten", "handakuten", "yoon", "extended"],
        startedAt,
        endedAt: startedAt + 30_000,
        status: "completed",
        endReason: "completed",
        totalSeconds: 180,
        order: [{ id: "e1", glyph: "あ", accepted: ["a"], canonical: "a" }],
        answers: { e1: "a" },
      });
    }
    return { ...base, gameMode: mode };
  }

  it("computeStats excludes typer from objective accuracy", () => {
    const sessions = [
      sessionWith("a", 100),
      sessionWith("b", 200, "typeRomaji"),
      sessionWith("c", 300, "survival"),
    ];
    const stats = computeStats(sessions);
    expect(stats.sessions).toBe(3);
    // 2 round sessions × (1 correct / 2 answered) = 2/4 = 0.5
    expect(stats.objectiveAccuracy).toBeCloseTo(0.5);
    expect(stats.totalDurationMs).toBe(1_000 + 30_000 + 1_000);
  });

  it("computeStreak counts consecutive days", () => {
    const day = 86_400_000;
    const now = new Date(2026, 5, 10, 12).getTime(); // local noon Jun 10
    const sessions = [
      { ...sessionWith("a", now - day), status: "completed" as const },
      { ...sessionWith("b", now - 2 * day), status: "completed" as const },
      { ...sessionWith("c", now - 4 * day), status: "abandoned" as const },
    ];
    expect(computeStreak(sessions, now)).toBe(2);
    expect(computeStreak([], now)).toBe(0);
  });

  it("aggregateFeedback groups by item and counts kinds", () => {
    const s1 = sessionWith("a", 100);
    const s2 = sessionWith("b", 200);
    s2.feedback = [
      ...s2.feedback,
      {
        ...s2.feedback[0],
        id: "fb2",
        kind: "self_grade_again",
        chosen: null,
      },
    ];
    const agg = aggregateFeedback([s1, s2]);
    expect(agg).toHaveLength(1);
    expect(agg[0].itemId).toBe("hira-ka");
    expect(agg[0].count).toBe(3);
    expect(agg[0].kinds.incorrect_answer).toBe(2);
    expect(agg[0].kinds.self_grade_again).toBe(1);
  });
});
