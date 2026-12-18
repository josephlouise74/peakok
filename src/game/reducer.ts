import {
  ALL_KANA_TYPES,
  buildQuestions,
  getDeckEntries,
  sanitizeKanaTypes,
  SURVIVAL_MAX_LIVES,
  SURVIVAL_TARGET_CORRECT,
} from "../data/decks";
import { VOCAB_OPPOSITES } from "../data/vocabOpposites";
import {
  buildPacks,
  isPackUnlockedByLevels,
  resolveSurvivalPool,
  unlockedKanjiIdsByLevels,
} from "../data/packs";
import {
  customSetTargetCount,
  duplicateCustomSet,
  isKanjiCharacter,
  removeCustomSet,
  renameCustomSet,
  sanitizeKanjiIds,
  toggleKanjiId,
  upsertCustomSet,
} from "../data/customSets";
import {
  masteryLevelMap,
  MASTERED_LEVEL,
  vocabMasteryLevelMap,
  weakKanaIds,
  weakKanjiIds,
  weakVocabOppositeIds,
} from "../game/mastery";
import {
  buildFlashcardQuestions,
  checkRecallText,
  recallTextKind,
  resolveFlashcardPool,
  type FlashcardContext,
} from "./flashcards";
import { pointsFor } from "./scoring";
import { defaultSave } from "./save";
import type {
  AppAction,
  AppState,
  AnswerRecord,
  DeckId,
  FlashcardConfig,
  GameMode,
  KanaPoolType,
  RoundConfig,
  RoundMode,
  Screen,
  SurvivalTimerChoice,
} from "../types";

const TIMER_MS: Record<SurvivalTimerChoice, number> = { off: 0, "10s": 10_000, "5s": 5_000 };
const RAMP_DEFAULT = { start: 10, step: 5, every: 10 } as const;

export function defaultFlashcardConfig(deckId: FlashcardConfig["deckId"]): FlashcardConfig {
  return {
    deckId,
    poolFilter: "all",
    customSetId: null,
    questionKind: null,
    challengeMode: "flip",
    direction: "standard",
    sessionSize: "all",
    autoSpeak: true,
    itemIds: null,
  };
}

function initialState(): AppState {
  const defaults = defaultSave();
  return {
    screen: "lobby",
    deckId: null,
    mode: null,
    challenge: null,
    listenKind: "meaning",
    kanaTypes: [...ALL_KANA_TYPES],
    studyFilter: null,
    studyIds: null,
    selectedEntryId: null,
    selectedPack: null,
    learnIds: null,
    learnSource: null,
    learnForceAll: false,
    roundConfig: null,
    rampSize: 0,
    questionDeadline: null,
    packStartMastered: 0,
    roundId: 0,
    questions: [],
    currentIndex: 0,
    questionShownAt: null,
    committed: false,
    lastPick: null,
    score: 0,
    combo: 0,
    bestCombo: 0,
    lives: SURVIVAL_MAX_LIVES,
    correctCount: 0,
    answeredCount: 0,
    roundStartedAt: null,
    elapsedMs: 0,
    answers: [],
    mistakes: [],
    roundEnded: false,
    soundOn: true,
    theme: "system",
    saveLoaded: false,
    packSize: defaults.packSize,
    kanjiMastery: {},
    survivalPrefs: defaults.survivalPrefs,
    seenCorrect: { hiragana: [], katakana: [], "kanji-n5": [], "vocab-opposites": [] },
    customSets: defaults.customSets,
    customSelection: defaults.customSelection,
    learnPrefs: defaults.learnPrefs,
    flashcardConfig: null,
    flashcardFrom: null,
    kanaMastery: {},
    vocabMastery: {},
    reviewSchedule: {},
    historySessionId: null,
    adminUserId: null,
    adminSessionId: null,
  };
}

export function initialAppState(): AppState {
  return initialState();
}

function roundScreenFor(mode: GameMode | null): Screen {
  if (mode === "survival") return "survival";
  if (mode === "flashcards") return "flashcards";
  if (mode === "mpPractice") return "mpPractice";
  return "quiz";
}

/** State slice the flashcard pool/card builders need. */
function flashcardContext(state: AppState, now: number): FlashcardContext {
  return {
    kanaTypes: state.kanaTypes,
    kanjiMastery: state.kanjiMastery,
    kanaMastery: state.kanaMastery,
    vocabMastery: state.vocabMastery,
    seenCorrect: state.seenCorrect,
    customSets: state.customSets,
    customSelection: state.customSelection,
    reviewSchedule: state.reviewSchedule,
    now,
  };
}

function kanjiLevels(state: AppState): Record<string, number> {
  return state.deckId === "kanji-n5" ? masteryLevelMap(state.kanjiMastery) : {};
}

/** Per-item mastery levels for the active deck, used for weakest-first
 *  question ordering. */
function deckLevels(state: AppState): Record<string, number> {
  if (state.deckId === "kanji-n5") return masteryLevelMap(state.kanjiMastery);
  if (state.deckId === "vocab-opposites") return vocabMasteryLevelMap(state.vocabMastery);
  return {};
}

function masteredAtStart(state: AppState, poolIds: readonly string[] | null): number {
  if (state.deckId !== "kanji-n5") return 0;
  const levels = kanjiLevels(state);
  const ids = poolIds ?? Object.keys(levels);
  return ids.filter((id) => (levels[id] ?? 0) >= MASTERED_LEVEL).length;
}

function freshRound(state: AppState, now: number): AppState {
  if (!state.mode || state.mode === "study" || state.mode === "typeRomaji") return state;
  const isFlashcards = state.mode === "flashcards";
  if (isFlashcards ? !state.flashcardConfig : !state.deckId) return state;

  let questions;
  if (isFlashcards) {
    const config = state.flashcardConfig;
    if (!config) return state;
    const ctx = flashcardContext(state, now);
    questions = buildFlashcardQuestions(resolveFlashcardPool(config, ctx), config, ctx);
  } else if (state.mode === "mpPractice") {
    // practice rounds carry their own dealt questions (historical match
    // data) — never rebuilt from the deck pool
    questions = state.questions;
  } else {
    const config = state.roundConfig;
    questions = buildQuestions({
      deckId: state.deckId as DeckId,
      mode: state.mode as RoundMode,
      challenge: state.challenge,
      kanaTypes: state.kanaTypes,
      poolIds: config?.poolIds ?? null,
      questionKind: config?.questionKind ?? null,
      choiceCount: config?.choiceCount ?? 4,
      masteryLevels: deckLevels(state),
      targetCount: config?.targetCount,
      listenKind: state.listenKind,
    });
  }
  if (questions.length === 0) return state;
  const config = state.roundConfig;
  const ramp = config?.ramp ?? null;
  const timerMs = config?.timerMs ?? 0;
  return {
    ...state,
    screen: roundScreenFor(state.mode),
    questions,
    roundId: state.roundId + 1,
    currentIndex: 0,
    questionShownAt: now,
    committed: false,
    lastPick: null,
    score: 0,
    combo: 0,
    bestCombo: 0,
    lives: config?.lives ?? SURVIVAL_MAX_LIVES,
    correctCount: 0,
    answeredCount: 0,
    roundStartedAt: now,
    elapsedMs: 0,
    answers: [],
    mistakes: [],
    roundEnded: false,
    rampSize: ramp ? Math.min(questions.length, ramp.start) : questions.length,
    questionDeadline: timerMs > 0 ? now + timerMs : null,
    packStartMastered: masteredAtStart(state, config?.poolIds ?? null),
  };
}

function shouldEndRound(state: AppState): boolean {
  if (state.roundEnded) return true;
  if (state.mode === "survival") {
    return (
      state.lives <= 0 ||
      state.correctCount >= SURVIVAL_TARGET_CORRECT ||
      state.currentIndex >= state.questions.length - 1
    );
  }
  return state.currentIndex >= state.questions.length - 1;
}

function finishRound(state: AppState, now: number): AppState {
  const elapsedMs =
    state.roundStartedAt !== null
      ? Math.max(state.elapsedMs, now - state.roundStartedAt)
      : state.elapsedMs;
  return {
    ...state,
    screen: state.mode === "mpPractice" ? "mpPracticeDone" : "summary",
    roundEnded: true,
    elapsedMs,
  };
}

function clearRoundFields(state: AppState): AppState {
  return {
    ...state,
    mode: null,
    challenge: null,
    studyIds: null,
    learnIds: null,
    learnSource: null,
    learnForceAll: false,
    roundConfig: null,
    rampSize: 0,
    questionDeadline: null,
    packStartMastered: 0,
    questions: [],
    currentIndex: 0,
    questionShownAt: null,
    committed: false,
    lastPick: null,
    score: 0,
    combo: 0,
    bestCombo: 0,
    lives: SURVIVAL_MAX_LIVES,
    correctCount: 0,
    answeredCount: 0,
    roundStartedAt: null,
    elapsedMs: 0,
    answers: [],
    mistakes: [],
    roundEnded: false,
    flashcardConfig: null,
    flashcardFrom: null,
  };
}

/** Kanji pool for pack-scoped actions (learn / pack quiz): the selected
 *  pack when unlocked, otherwise every unlocked pack. */
function kanjiPackPool(state: AppState): string[] {
  const packs = buildPacks(state.packSize);
  const levels = kanjiLevels(state);
  if (state.selectedPack !== null && isPackUnlockedByLevels(packs, state.selectedPack, levels)) {
    return [...packs[state.selectedPack].characters];
  }
  return unlockedKanjiIdsByLevels(packs, levels);
}

function kanaWeakPool(state: AppState): string[] | null {
  if (!state.deckId || state.deckId === "kanji-n5") return null;
  const seen = new Set(state.seenCorrect[state.deckId] ?? []);
  const weak = getDeckEntries(state.deckId, state.kanaTypes)
    .filter((entry) => !("quiz" in entry) || entry.quiz)
    .map((entry) => ("id" in entry ? entry.id : entry.character))
    .filter((id) => !seen.has(id));
  return weak.length > 0 ? weak : null;
}

function survivalConfig(state: AppState, now: number): RoundConfig | null {
  if (!state.deckId) return null;
  const prefs = state.survivalPrefs;
  const timerMs = TIMER_MS[prefs.timer] ?? 0;
  const ramp = prefs.ramp ? { ...RAMP_DEFAULT } : null;

  if (state.deckId === "kanji-n5") {
    const packs = buildPacks(state.packSize);
    const levels = kanjiLevels(state);
    const poolIds = resolveSurvivalPool(prefs.pool, {
      packs,
      levels,
      selectedPack: state.selectedPack,
      customFrom: prefs.customFrom,
      customTo: prefs.customTo,
      weakIds: weakKanjiIds(state.kanjiMastery, now),
      customSelection: state.customSelection,
    });
    return {
      poolIds,
      questionKind: prefs.questionType,
      choiceCount: prefs.choices,
      lives: prefs.lives,
      timerMs,
      ramp,
      origin: "survival",
      // tiny custom sets would end at pool exhaustion in a couple of
      // questions — cycle them like the custom-set quiz does
      ...(prefs.pool === "mySet" && poolIds.length > 0
        ? { targetCount: customSetTargetCount(poolIds.length), customSet: true }
        : {}),
    };
  }

  if (state.deckId === "vocab-opposites") {
    // mastery-based weak pool, like kanji; empty → full pool
    const weak = prefs.pool === "weak" ? weakVocabOppositeIds(state.vocabMastery, now) : [];
    return {
      poolIds: prefs.pool === "weak" && weak.length > 0 ? weak : null,
      questionKind: null,
      choiceCount: prefs.choices,
      lives: prefs.lives,
      timerMs,
      ramp,
      origin: "survival",
    };
  }

  // kana decks: pool choice maps to all / unseen-only; question type is fixed
  const poolIds = prefs.pool === "weak" ? kanaWeakPool(state) : null;
  return {
    poolIds,
    questionKind: null,
    choiceCount: prefs.choices,
    lives: prefs.lives,
    timerMs,
    ramp,
    origin: "survival",
  };
}

function quizConfig(
  poolIds: readonly string[] | null,
  questionKind: RoundConfig["questionKind"],
  origin: NonNullable<RoundConfig["origin"]> = "deck",
): RoundConfig {
  return {
    poolIds,
    questionKind,
    choiceCount: 4,
    lives: SURVIVAL_MAX_LIVES,
    timerMs: 0,
    ramp: null,
    origin,
  };
}

/** Shared commit tail for `answer` (MC pick), `submitRecallText` (typed
 *  challenge) and `gradeFlashcard` (self-grade): combo/score/lives/ramp
 *  bookkeeping plus answers/mistakes append. */
function commitAnswerState(
  state: AppState,
  record: AnswerRecord,
  isCorrect: boolean,
  optionIndex: number,
): AppState {
  const isSurvival = state.mode === "survival";
  const newCombo = isCorrect ? state.combo + 1 : 0;
  const roundMode = state.mode === "survival" ? "survival" : "speedrun";
  const scoreGain = isCorrect ? pointsFor(roundMode, state.combo, record.responseMs) : 0;
  const lives = isSurvival && !isCorrect ? state.lives - 1 : state.lives;

  // ramp: every `every` correct answers deals `step` more questions
  const ramp = state.roundConfig?.ramp ?? null;
  let rampSize = state.rampSize;
  if (isCorrect && ramp) {
    const newCorrect = state.correctCount + 1;
    if (newCorrect % ramp.every === 0) {
      rampSize = Math.min(state.questions.length, rampSize + ramp.step);
    }
  }

  return {
    ...state,
    committed: true,
    lastPick: { optionIndex, isCorrect },
    score: state.score + scoreGain,
    combo: newCombo,
    bestCombo: Math.max(state.bestCombo, newCombo),
    lives,
    correctCount: state.correctCount + (isCorrect ? 1 : 0),
    answeredCount: state.answeredCount + 1,
    answers: [...state.answers, record],
    mistakes: isCorrect ? state.mistakes : [...state.mistakes, record],
    rampSize,
  };
}

export function appReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case "hydrate":
      return {
        ...state,
        soundOn: action.save.prefs.sound,
        theme: action.save.prefs.theme,
        packSize: action.save.packSize,
        kanjiMastery: action.save.kanjiMastery,
        survivalPrefs: action.save.survivalPrefs,
        seenCorrect: action.save.seenCorrect,
        customSets: action.save.customSets,
        customSelection: action.save.customSelection,
        learnPrefs: action.save.learnPrefs,
        kanaMastery: action.save.kanaMastery,
        vocabMastery: action.save.vocabMastery,
        kanaTypes: action.save.kanaTypes,
        reviewSchedule: action.save.reviewSchedule,
        saveLoaded: true,
      };

    case "syncSave":
      return {
        ...state,
        packSize: action.save.packSize,
        kanjiMastery: action.save.kanjiMastery,
        survivalPrefs: action.save.survivalPrefs,
        seenCorrect: action.save.seenCorrect,
        customSets: action.save.customSets,
        customSelection: action.save.customSelection,
        learnPrefs: action.save.learnPrefs,
        kanaMastery: action.save.kanaMastery,
        vocabMastery: action.save.vocabMastery,
        kanaTypes: action.save.kanaTypes,
        reviewSchedule: action.save.reviewSchedule,
      };

    case "navigate":
      return { ...state, screen: action.screen };

    case "openSession":
      return { ...state, screen: "session", historySessionId: action.sessionId };

    case "openAdmin":
      return { ...state, screen: "admin" };

    case "openAdminUser":
      return { ...state, screen: "adminUser", adminUserId: action.userId, adminSessionId: null };

    case "openAdminSession":
      return {
        ...state,
        screen: "adminSession",
        adminUserId: action.userId,
        adminSessionId: action.sessionId,
      };

    case "openDeck":
      return {
        ...clearRoundFields(state),
        screen: "deck",
        deckId: action.deckId,
        challenge: action.deckId === "kanji-n5" ? "meaning" : null,
        studyFilter: null,
        studyIds: null,
        selectedEntryId: null,
      };

    case "selectChallenge":
      return state.deckId === "kanji-n5" ? { ...state, challenge: action.challenge } : state;

    case "setListenKind":
      return state.deckId === "kanji-n5" ? { ...state, listenKind: action.kind } : state;

    case "setKanaTypes": {
      // keep at least one pool type — an empty/invalid selection is ignored
      const types = Array.isArray(action.types)
        ? action.types.filter((t): t is KanaPoolType =>
            (ALL_KANA_TYPES as readonly string[]).includes(t),
          )
        : [];
      if (types.length === 0) return state;
      return { ...state, kanaTypes: sanitizeKanaTypes(types) };
    }

    case "setStudyFilter":
      return { ...state, studyFilter: action.filter, studyIds: null };

    case "openMissedStudy": {
      if (state.mistakes.length === 0 || !state.deckId) return state;
      const ids = [...new Set(state.mistakes.map((m) => m.itemId))];
      return {
        ...clearRoundFields(state),
        screen: "study",
        mode: "study",
        deckId: state.deckId,
        studyIds: ids,
      };
    }

    case "selectEntry":
      return { ...state, selectedEntryId: action.id };

    case "chooseMode": {
      if (!state.deckId) return state;
      if (action.mode === "typeRomaji") {
        return {
          ...clearRoundFields(state),
          screen: "typer",
          mode: "typeRomaji",
          deckId: state.deckId,
          studyFilter: null,
          studyIds: null,
          selectedEntryId: null,
        };
      }
      if (action.mode === "study") {
        return {
          ...clearRoundFields(state),
          screen: "study",
          mode: "study",
          deckId: state.deckId,
          studyFilter: null,
          studyIds: null,
        };
      }
      if (action.mode === "survival") {
        // survival always goes through the setup screen now
        return { ...clearRoundFields(state), screen: "survivalSetup" };
      }
      return freshRound({ ...state, mode: action.mode, roundConfig: null }, action.now);
    }

    case "startRound":
      return freshRound(state, action.now);

    case "openPacks":
      return state.deckId === "kanji-n5" ? { ...state, screen: "packs" } : state;

    case "selectPack": {
      if (action.index === null) return { ...state, selectedPack: null };
      const count = buildPacks(state.packSize).length;
      if (action.index < 0 || action.index >= count) return state;
      return { ...state, selectedPack: action.index };
    }

    case "setPackSize": {
      const packCount = buildPacks(action.size).length;
      const selectedPack =
        state.selectedPack !== null && state.selectedPack >= packCount ? null : state.selectedPack;
      return { ...state, packSize: action.size, selectedPack };
    }

    case "startLearn": {
      if (state.deckId !== "kanji-n5") return state;
      const ids = kanjiPackPool(state);
      if (ids.length === 0) return state;
      return {
        ...clearRoundFields(state),
        screen: "learn",
        mode: null,
        deckId: "kanji-n5",
        learnIds: ids,
        learnSource: "pack",
        learnForceAll: false,
      };
    }

    case "startPackQuiz": {
      if (state.deckId !== "kanji-n5") return state;
      const poolIds = kanjiPackPool(state);
      if (poolIds.length === 0) return state;
      return freshRound(
        {
          ...clearRoundFields(state),
          mode: "speedrun",
          deckId: "kanji-n5",
          roundConfig: quizConfig(poolIds, action.kind, "pack"),
        },
        action.now,
      );
    }

    case "openSurvivalSetup":
      return state.deckId ? { ...clearRoundFields(state), screen: "survivalSetup" } : state;

    case "updateSurvivalPref":
      return { ...state, survivalPrefs: { ...state.survivalPrefs, ...action.patch } };

    case "startSurvival": {
      const config = survivalConfig(state, action.now);
      if (!config) return state;
      return freshRound(
        { ...clearRoundFields(state), mode: "survival", roundConfig: config },
        action.now,
      );
    }

    case "startWeakRound": {
      if (!state.deckId) return state;
      if (state.deckId === "kanji-n5") {
        const weak = weakKanjiIds(state.kanjiMastery, action.now);
        const poolIds =
          weak.length > 0
            ? weak
            : unlockedKanjiIdsByLevels(buildPacks(state.packSize), kanjiLevels(state));
        if (poolIds.length === 0) return state;
        return freshRound(
          {
            ...clearRoundFields(state),
            mode: "speedrun",
            deckId: "kanji-n5",
            roundConfig: quizConfig(poolIds, "mixed", "weak"),
          },
          action.now,
        );
      }
      if (state.deckId === "vocab-opposites") {
        const weak = weakVocabOppositeIds(state.vocabMastery, action.now);
        const poolIds = weak.length > 0 ? weak : VOCAB_OPPOSITES.map((e) => e.id);
        return freshRound(
          {
            ...clearRoundFields(state),
            mode: "speedrun",
            deckId: "vocab-opposites",
            roundConfig: quizConfig(poolIds, null, "weak"),
          },
          action.now,
        );
      }
      // hiragana/katakana: mastery-weak ids for this script first, then the
      // legacy unseen-items pool, then the full deck via null poolIds
      const prefix = state.deckId === "katakana" ? "kata-" : "hira-";
      const weakKana = weakKanaIds(state.kanaMastery, action.now).filter((id) =>
        id.startsWith(prefix),
      );
      const poolIds = weakKana.length > 0 ? weakKana : kanaWeakPool(state);
      return freshRound(
        {
          ...clearRoundFields(state),
          mode: "speedrun",
          roundConfig: quizConfig(poolIds, null, "weak"),
        },
        action.now,
      );
    }

    case "openCustomSet":
      return state.deckId === "kanji-n5"
        ? { ...clearRoundFields(state), screen: "customSet" }
        : state;

    case "toggleCustomChar": {
      if (!isKanjiCharacter(action.character)) return state;
      return { ...state, customSelection: toggleKanjiId(state.customSelection, action.character) };
    }

    case "setCustomSelection":
      return { ...state, customSelection: sanitizeKanjiIds(action.characters) };

    case "saveCustomSet":
      return {
        ...state,
        customSets: upsertCustomSet(
          state.customSets,
          action.name,
          state.customSelection,
          action.now,
        ),
      };

    case "renameCustomSet":
      return {
        ...state,
        customSets: renameCustomSet(state.customSets, action.id, action.name, action.now),
      };

    case "duplicateCustomSet":
      return { ...state, customSets: duplicateCustomSet(state.customSets, action.id, action.now) };

    case "deleteCustomSet":
      return { ...state, customSets: removeCustomSet(state.customSets, action.id) };

    case "loadCustomSet": {
      const set = state.customSets.find((entry) => entry.id === action.id);
      if (!set) return state;
      return { ...state, customSelection: sanitizeKanjiIds(set.characters) };
    }

    case "startCustomLearn": {
      if (state.deckId !== "kanji-n5") return state;
      const explicit = action.ids !== undefined;
      const ids = sanitizeKanjiIds(explicit ? (action.ids ?? []) : state.customSelection);
      if (ids.length === 0) return state;
      return {
        ...clearRoundFields(state),
        screen: "learn",
        mode: null,
        deckId: "kanji-n5",
        learnIds: ids,
        learnSource: "custom",
        learnForceAll: explicit,
      };
    }

    case "startCustomSetQuiz": {
      if (state.deckId !== "kanji-n5" || state.customSelection.length === 0) return state;
      const poolIds = [...state.customSelection];
      return freshRound(
        {
          ...clearRoundFields(state),
          mode: "speedrun",
          deckId: "kanji-n5",
          roundConfig: {
            ...quizConfig(poolIds, action.kind, "customSet"),
            targetCount: customSetTargetCount(poolIds.length),
            customSet: true,
          },
        },
        action.now,
      );
    }

    case "updateLearnPref":
      return { ...state, learnPrefs: { ...state.learnPrefs, ...action.patch } };

    case "openFlashcardSetup": {
      // keep an existing config (e.g. returning from the summary screen);
      // otherwise seed defaults — deck opens on that deck, jlpt on kanji,
      // lobby on Mixed. An explicit deckId always wins.
      const deckId: FlashcardConfig["deckId"] =
        action.deckId ??
        (action.from === "deck" && state.deckId
          ? state.deckId
          : action.from === "jlpt"
            ? "kanji-n5"
            : "mixed");
      return {
        ...state,
        screen: "flashcardSetup",
        flashcardFrom: action.from,
        flashcardConfig: state.flashcardConfig ?? defaultFlashcardConfig(deckId),
      };
    }

    case "updateFlashcardPref":
      return {
        ...state,
        flashcardConfig: {
          ...(state.flashcardConfig ?? defaultFlashcardConfig(state.deckId ?? "mixed")),
          ...action.patch,
        },
      };

    case "startFlashcards": {
      if (!state.flashcardConfig) return state;
      const config = state.flashcardConfig;
      const ctx = flashcardContext(state, action.now);
      const pool = resolveFlashcardPool(config, ctx);
      if (pool.length === 0) return state;
      return freshRound(
        {
          ...clearRoundFields(state),
          mode: "flashcards",
          // mixed sessions carry no single deckId — per-card originDeckId
          // on each question drives mastery/seen attribution instead
          deckId: config.deckId === "mixed" ? null : config.deckId,
          flashcardConfig: config,
        },
        action.now,
      );
    }

    case "reviewMissedFlashcards": {
      // restart the flashcard round restricted to this session's missed
      // itemIds — the end-of-batch review pass, not an in-session requeue
      if (state.mode !== "flashcards" || state.mistakes.length === 0) return state;
      const itemIds = [...new Set(state.mistakes.map((m) => m.itemId))];
      const base = state.flashcardConfig ?? defaultFlashcardConfig(state.deckId ?? "mixed");
      const config: FlashcardConfig = { ...base, itemIds, poolFilter: "all" };
      return freshRound(
        {
          ...clearRoundFields(state),
          mode: "flashcards",
          deckId: config.deckId === "mixed" ? null : config.deckId,
          flashcardConfig: config,
        },
        action.now,
      );
    }

    case "startMpPractice": {
      if (action.questions.length === 0) return state;
      return freshRound(
        {
          ...clearRoundFields(state),
          mode: "mpPractice",
          deckId: action.deckId,
          questions: [...action.questions],
        },
        action.now,
      );
    }

    case "gradeFlashcard": {
      const question = state.questions[state.currentIndex];
      if (
        state.screen !== "flashcards" ||
        state.mode !== "flashcards" ||
        state.roundEnded ||
        state.committed ||
        !question?.card
      ) {
        return state;
      }
      const responseMs =
        state.questionShownAt !== null ? Math.max(0, action.now - state.questionShownAt) : 0;
      const record: AnswerRecord = {
        itemId: question.itemId,
        itemLabel: question.itemLabel,
        chosen: action.correct ? "Got it" : "Again",
        correct: question.answerLabel,
        isCorrect: action.correct,
        responseMs,
        kind: question.kind,
        originDeckId: question.originDeckId,
        objective: question.objective,
      };
      return commitAnswerState(state, record, action.correct, -3);
    }

    case "submitRecallText": {
      const question = state.questions[state.currentIndex];
      const recallScreen =
        (state.screen === "flashcards" && state.mode === "flashcards") ||
        (state.screen === "mpPractice" && state.mode === "mpPractice");
      if (
        !recallScreen ||
        state.roundEnded ||
        state.committed ||
        !question ||
        !question.freeTextAccepted ||
        question.freeTextAccepted.length === 0
      ) {
        return state;
      }
      const isCorrect = checkRecallText(question, action.value);
      const responseMs =
        state.questionShownAt !== null ? Math.max(0, action.now - state.questionShownAt) : 0;
      const record: AnswerRecord = {
        itemId: question.itemId,
        itemLabel: question.itemLabel,
        chosen: action.value.trim() || "—",
        correct: question.answerLabel,
        isCorrect,
        responseMs,
        kind: recallTextKind(question, action.value),
        originDeckId: question.originDeckId,
        objective: question.objective,
      };
      return commitAnswerState(state, record, isCorrect, -2);
    }

    case "markMastery":
      // persisted by GameApp into save.kanjiMastery; no reducer state change
      return state;

    case "answer": {
      const question = state.questions[state.currentIndex];
      if (
        (state.screen !== "quiz" &&
          state.screen !== "survival" &&
          state.screen !== "flashcards" &&
          state.screen !== "mpPractice") ||
        state.roundEnded ||
        state.committed ||
        !question ||
        action.optionIndex < 0 ||
        action.optionIndex >= question.options.length
      ) {
        return state;
      }
      const isCorrect = action.optionIndex === question.answerIndex;
      const responseMs =
        state.questionShownAt !== null ? Math.max(0, action.now - state.questionShownAt) : 0;
      const record: AnswerRecord = {
        itemId: question.itemId,
        itemLabel: question.itemLabel,
        chosen: question.options[action.optionIndex],
        correct: question.answerLabel,
        isCorrect,
        responseMs,
        kind: question.kind,
        originDeckId: question.originDeckId,
        objective: question.objective,
      };
      return commitAnswerState(state, record, isCorrect, action.optionIndex);
    }

    case "timeout": {
      const question = state.questions[state.currentIndex];
      if (
        (state.screen !== "quiz" &&
          state.screen !== "survival" &&
          state.screen !== "flashcards" &&
          state.screen !== "mpPractice") ||
        state.roundEnded ||
        state.committed ||
        !question ||
        state.questionDeadline === null ||
        action.now < state.questionDeadline
      ) {
        return state;
      }
      const record: AnswerRecord = {
        itemId: question.itemId,
        itemLabel: question.itemLabel,
        chosen: "Time's up!",
        correct: question.answerLabel,
        isCorrect: false,
        responseMs: state.roundConfig?.timerMs ?? 0,
        kind: question.kind,
        objective: question.objective,
      };
      const isSurvival = state.mode === "survival";
      return {
        ...state,
        committed: true,
        lastPick: { optionIndex: -1, isCorrect: false },
        combo: 0,
        lives: isSurvival ? state.lives - 1 : state.lives,
        answeredCount: state.answeredCount + 1,
        answers: [...state.answers, record],
        mistakes: [...state.mistakes, record],
        questionDeadline: null,
      };
    }

    case "advance": {
      if (
        !state.committed ||
        (state.screen !== "quiz" &&
          state.screen !== "survival" &&
          state.screen !== "flashcards" &&
          state.screen !== "mpPractice")
      ) {
        return state;
      }
      if (shouldEndRound(state)) return finishRound(state, action.now);
      const nextIndex = state.currentIndex + 1;
      const ramp = state.roundConfig?.ramp ?? null;
      let rampSize = state.rampSize;
      // reaching the end of the dealt window deals the next step early so a
      // run of misses can never stall the round
      if (ramp && nextIndex >= rampSize && rampSize < state.questions.length) {
        rampSize = Math.min(state.questions.length, rampSize + ramp.step);
      }
      const timerMs = state.roundConfig?.timerMs ?? 0;
      return {
        ...state,
        currentIndex: nextIndex,
        rampSize,
        committed: false,
        lastPick: null,
        questionShownAt: action.now,
        questionDeadline: timerMs > 0 ? action.now + timerMs : null,
      };
    }

    case "tick": {
      if (
        state.screen !== "quiz" &&
        state.screen !== "survival" &&
        state.screen !== "flashcards" &&
        state.screen !== "mpPractice"
      )
        return state;
      if (state.roundStartedAt === null || state.roundEnded) return state;
      return { ...state, elapsedMs: Math.max(state.elapsedMs, action.now - state.roundStartedAt) };
    }

    case "restartRound":
      return freshRound(state, action.now);

    case "exitToLobby":
      return {
        ...clearRoundFields(state),
        screen: "lobby",
        deckId: null,
        studyFilter: null,
        selectedEntryId: null,
      };

    case "toggleSound":
      return { ...state, soundOn: !state.soundOn };

    case "setTheme":
      return { ...state, theme: action.theme };

    default:
      return state;
  }
}
