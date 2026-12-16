import { afterEach, describe, expect, it } from "vitest";
import {
  addMpSaved,
  clearMpPracticeStash,
  loadMpSaved,
  mistakeToQuestion,
  practiceSetsFromDetail,
  readMpPracticeStash,
  removeMpSaved,
  stashMpPractice,
  toPracticeQuestion,
  type MpSavedItem,
} from "./mpPractice";
import type { MpMatchInfo, MpMistakeItem, MpReviewQuestion } from "./mpApi";
import type { MpPublicQuestion, MpDeckId } from "./mpQuestions";
import type { DeckId } from "../types";

/**
 * Practice-set derivation — the bridge between historical match data and the
 * solo quiz engine. These tests pin: only the caller's own wrong picks become
 * "missed", questions without a canonical answer are excluded, and the
 * session stash round-trips safely.
 */

function mockStorage() {
  const make = () => {
    const store = new Map<string, string>();
    return {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
      clear: () => store.clear(),
      key: () => null,
      get length() {
        return store.size;
      },
    };
  };
  (globalThis as { window?: unknown }).window = {
    localStorage: make(),
    sessionStorage: make(),
  };
}

afterEach(() => {
  delete (globalThis as { window?: unknown }).window;
});

function pubQ(itemId: string, prompt: string): MpPublicQuestion {
  return { itemId, prompt, options: ["a", "i", "u", "e"], itemLabel: itemId };
}

function review(
  index: number,
  picks: { name: string; isCorrect: boolean; isSelf?: boolean }[],
  answerIndex: number | null = 0,
): MpReviewQuestion {
  return {
    index,
    prompt: `q${index}`,
    itemLabel: `item${index}`,
    options: ["a", "i", "u", "e"],
    answerIndex,
    answerLabel: answerIndex === null ? null : ["a", "i", "u", "e"][answerIndex],
    picks: picks.map((p, i) => ({
      name: p.name,
      optionIndex: i,
      optionLabel: `opt${i}`,
      isCorrect: p.isCorrect,
      ...(p.isSelf !== undefined ? { isSelf: p.isSelf } : {}),
      responseMs: 1000,
    })),
  };
}

function match(overrides: Partial<MpMatchInfo> = {}): MpMatchInfo {
  return {
    id: "m1",
    status: "completed",
    seed: null,
    questionCount: 3,
    startedAt: "2026-12-01T10:00:00Z",
    endedAt: "2026-12-01T10:05:00Z",
    settings: { mode: "speedrun", deckId: "hiragana", questionCount: 3, maxPlayers: 4 },
    questions: [pubQ("i1", "あ"), pubQ("i2", "い"), pubQ("i3", "う")],
    review: [
      review(0, [
        { name: "Me", isCorrect: true, isSelf: true },
        { name: "Foe", isCorrect: false, isSelf: false },
      ]),
      review(1, [
        { name: "Me", isCorrect: false, isSelf: true },
        { name: "Foe", isCorrect: true, isSelf: false },
      ]),
      review(2, [{ name: "Foe", isCorrect: false, isSelf: false }]),
    ],
    ...overrides,
  };
}

describe("practiceSetsFromDetail", () => {
  it("splits missed vs all using the caller's own picks only", () => {
    const sets = practiceSetsFromDetail(match());
    expect(sets.deckId).toBe("hiragana");
    expect(sets.all).toHaveLength(3);
    // only q1 has a self incorrect pick — q2's wrong pick belongs to the foe
    expect(sets.missed).toHaveLength(1);
    expect(sets.missed[0].itemId).toBe("i2");
    expect(sets.missed[0].answerIndex).toBe(0);
    expect(sets.missed[0].originDeckId).toBe("hiragana");
  });

  it("returns an empty missed set for a clean sweep", () => {
    const m = match({
      review: [
        review(0, [{ name: "Me", isCorrect: true, isSelf: true }]),
        review(1, [{ name: "Me", isCorrect: true, isSelf: true }]),
        review(2, [{ name: "Me", isCorrect: true, isSelf: true }]),
      ],
    });
    const sets = practiceSetsFromDetail(m);
    expect(sets.missed).toHaveLength(0);
    expect(sets.all).toHaveLength(3);
  });

  it("excludes questions without a canonical answer", () => {
    const m = match({
      review: [
        review(0, [{ name: "Me", isCorrect: false, isSelf: true }], null),
        review(1, [{ name: "Me", isCorrect: false, isSelf: true }], 2),
        review(2, [{ name: "Me", isCorrect: true, isSelf: true }], 1),
      ],
    });
    const sets = practiceSetsFromDetail(m);
    expect(sets.all.map((q) => q.itemId)).toEqual(["i2", "i3"]);
    expect(sets.missed.map((q) => q.itemId)).toEqual(["i2"]);
  });

  it("returns no deck and no questions for a non-mp deck", () => {
    const m = match({
      settings: {
        mode: "speedrun",
        deckId: "not-a-deck" as MpDeckId,
        questionCount: 3,
        maxPlayers: 4,
      },
    });
    const sets = practiceSetsFromDetail(m);
    expect(sets.deckId).toBeNull();
    expect(sets.all).toHaveLength(0);
    expect(sets.missed).toHaveLength(0);
  });

  it("includes typed questions via the review acceptedAnswers list", () => {
    const typedPub: MpPublicQuestion = {
      itemId: "hira-kya",
      prompt: "きゃ",
      options: [],
      itemLabel: "きゃ",
      typePrompt: "Type the romaji",
    };
    const typedReview: MpReviewQuestion = {
      index: 0,
      prompt: "きゃ",
      itemLabel: "きゃ",
      options: [],
      answerIndex: null,
      answerLabel: "kya",
      acceptedAnswers: ["kya"],
      typePrompt: "Type the romaji",
      picks: [
        {
          name: "Me",
          optionIndex: null,
          optionLabel: "kja",
          isCorrect: false,
          isSelf: true,
          responseMs: 900,
        },
      ],
    };
    const m = match({
      settings: {
        mode: "typeRomaji",
        deckId: "hiragana",
        questionCount: 1,
        maxPlayers: 4,
      },
      questionCount: 1,
      questions: [typedPub],
      review: [typedReview],
    });
    const sets = practiceSetsFromDetail(m);
    expect(sets.all).toHaveLength(1);
    expect(sets.missed).toHaveLength(1);
    const q = sets.missed[0];
    expect(q.freeTextAccepted).toEqual(["kya"]);
    expect(q.typePrompt).toBe("Type the romaji");
    expect(q.answerIndex).toBe(-1);
  });
});

describe("toPracticeQuestion", () => {
  it("rejects missing or out-of-range answers", () => {
    expect(toPracticeQuestion(pubQ("x", "x"), null, null, "hiragana")).toBeNull();
    expect(toPracticeQuestion(pubQ("x", "x"), 9, null, "hiragana")).toBeNull();
    expect(toPracticeQuestion(pubQ("x", "x"), -1, null, "hiragana")).toBeNull();
  });

  it("carries optional fields through", () => {
    const q = toPracticeQuestion(
      { ...pubQ("k1", "猫"), promptHint: "ねこ", speak: "ねこ", kind: "meaning", listen: true },
      2,
      "cat",
      "kanji-n5",
    );
    expect(q).not.toBeNull();
    expect(q!.answerIndex).toBe(2);
    expect(q!.answerLabel).toBe("cat");
    expect(q!.promptHint).toBe("ねこ");
    expect(q!.speak).toBe("ねこ");
    expect(q!.kind).toBe("meaning");
    expect(q!.listen).toBe(true);
  });

  it("builds a typed practice question from an accepted-answer set", () => {
    const q = toPracticeQuestion(
      {
        itemId: "hira-kya",
        prompt: "きゃ",
        options: [],
        itemLabel: "きゃ",
        typePrompt: "Type the romaji",
      },
      null,
      "kya",
      "hiragana",
      { accepted: ["KYA", "kya", "kya"], canonical: "kya", typePrompt: "Type the romaji" },
    );
    expect(q).not.toBeNull();
    expect(q!.options).toEqual([]);
    expect(q!.answerIndex).toBe(-1);
    expect(q!.answerLabel).toBe("kya");
    expect(q!.typePrompt).toBe("Type the romaji");
    // accepted set is normalized + deduped for checkRecallText
    expect(q!.freeTextAccepted).toEqual(["kya"]);
    expect(q!.freeTextCanonical).toBe("kya");
  });

  it("rejects typed sources with no usable accepted answers", () => {
    expect(
      toPracticeQuestion(pubQ("x", "x"), null, null, "hiragana", {
        accepted: ["", "  "],
        canonical: null,
      }),
    ).toBeNull();
  });
});

function mistake(overrides: Partial<MpMistakeItem> = {}): MpMistakeItem {
  return {
    key: "hiragana|i2|meaning",
    deckId: "hiragana",
    itemId: "i2",
    itemLabel: "い",
    kind: "meaning",
    prompt: "い",
    promptHint: null,
    speak: null,
    options: ["a", "i", "u", "e"],
    answerIndex: 1,
    answerLabel: "i",
    chosenLabel: "a",
    missCount: 3,
    lastMissedAt: "2026-12-01T10:05:00Z",
    lastMatchId: "m1",
    roomName: "Test room",
    roomCode: "TEST",
    ...overrides,
  };
}

describe("mistakeToQuestion", () => {
  it("builds a quiz question from a grouped mistake", () => {
    const q = mistakeToQuestion(mistake());
    expect(q).not.toBeNull();
    expect(q!.itemId).toBe("i2");
    expect(q!.answerIndex).toBe(1);
    expect(q!.answerLabel).toBe("i");
    expect(q!.options).toEqual(["a", "i", "u", "e"]);
    expect(q!.originDeckId).toBe("hiragana");
  });

  it("returns null for an unknown deck or broken answer", () => {
    expect(mistakeToQuestion(mistake({ deckId: "bogus" }))).toBeNull();
    expect(mistakeToQuestion(mistake({ answerIndex: 99 }))).toBeNull();
  });

  it("builds a typed question from a typed mistake", () => {
    const q = mistakeToQuestion(
      mistake({
        key: "hiragana|hira-kya|",
        itemId: "hira-kya",
        prompt: "きゃ",
        options: [],
        answerIndex: -1,
        answerLabel: "kya",
        typePrompt: "Type the romaji",
        typeAccepted: ["kya"],
        typeCanonical: "kya",
        chosenText: "kya!",
        chosenLabel: null,
      }),
    );
    expect(q).not.toBeNull();
    expect(q!.freeTextAccepted).toEqual(["kya"]);
    expect(q!.answerLabel).toBe("kya");
    expect(q!.typePrompt).toBe("Type the romaji");
  });
});

describe("practice stash", () => {
  it("round-trips deck, questions, and return context", () => {
    mockStorage();
    const all = [toPracticeQuestion(pubQ("i1", "あ"), 0, "a", "hiragana")!];
    stashMpPractice({
      deckId: "hiragana",
      all,
      returnScreen: "mpHistory",
      matchId: "m9",
      matchFrom: "room",
    });
    const stash = readMpPracticeStash();
    expect(stash).not.toBeNull();
    expect(stash!.deckId).toBe("hiragana");
    expect(stash!.all).toHaveLength(1);
    expect(stash!.all[0].itemId).toBe("i1");
    expect(stash!.returnScreen).toBe("mpHistory");
    expect(stash!.matchId).toBe("m9");
    expect(stash!.matchFrom).toBe("room");
    clearMpPracticeStash();
    expect(readMpPracticeStash()).toBeNull();
  });

  it("rejects malformed stashes", () => {
    mockStorage();
    window.sessionStorage.setItem("pekok-mp-practice", "{not json");
    expect(readMpPracticeStash()).toBeNull();
    window.sessionStorage.setItem(
      "pekok-mp-practice",
      JSON.stringify({ deckId: "bogus", all: [] }),
    );
    expect(readMpPracticeStash()).toBeNull();
  });
});

describe("saved review collection", () => {
  const item = (key: string): MpSavedItem => ({
    key,
    question: toPracticeQuestion(pubQ(key, key), 0, "a", "hiragana")!,
    itemLabel: key,
    prompt: key,
    deckId: "hiragana" as DeckId,
    savedAt: 1000,
  });

  it("adds, dedupes, loads, and removes per user", () => {
    mockStorage();
    expect(loadMpSaved("u1")).toEqual([]);
    addMpSaved("u1", item("a"));
    addMpSaved("u1", item("b"));
    // re-saving moves to front without duplicating
    addMpSaved("u1", item("a"));
    let items = loadMpSaved("u1");
    expect(items.map((i) => i.key)).toEqual(["a", "b"]);
    // other users are isolated
    expect(loadMpSaved("u2")).toEqual([]);
    items = removeMpSaved("u1", "a");
    expect(items.map((i) => i.key)).toEqual(["b"]);
    expect(loadMpSaved("u1").map((i) => i.key)).toEqual(["b"]);
  });

  it("drops malformed entries instead of crashing", () => {
    mockStorage();
    window.localStorage.setItem(
      "pekok-mp-saved:u1",
      JSON.stringify([{ key: "ok" }, { bogus: true }, null]),
    );
    expect(loadMpSaved("u1")).toEqual([]);
  });
});
