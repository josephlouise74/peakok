import { buildQuestions, SURVIVAL_MAX_LIVES, SURVIVAL_TARGET_CORRECT } from "../data/decks";
import { pointsFor } from "./scoring";
import type { AppAction, AppState, AnswerRecord, RoundMode, Screen } from "../types";

function initialState(): AppState {
  return {
    screen: "lobby",
    deckId: null,
    mode: null,
    challenge: null,
    includeDakuten: true,
    studyFilter: null,
    studyIds: null,
    selectedEntryId: null,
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
  };
}

export function initialAppState(): AppState {
  return initialState();
}

function roundScreenFor(mode: RoundMode | null): Screen {
  return mode === "survival" ? "survival" : "quiz";
}

function freshRound(state: AppState, now: number): AppState {
  if (!state.deckId || !state.mode || state.mode === "study" || state.mode === "typeRomaji") return state;
  const questions = buildQuestions(
    state.deckId,
    state.mode,
    state.challenge,
    state.includeDakuten,
  );
  if (questions.length === 0) return state;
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
    lives: SURVIVAL_MAX_LIVES,
    correctCount: 0,
    answeredCount: 0,
    roundStartedAt: now,
    elapsedMs: 0,
    answers: [],
    mistakes: [],
    roundEnded: false,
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
    state.roundStartedAt !== null ? Math.max(state.elapsedMs, now - state.roundStartedAt) : state.elapsedMs;
  return { ...state, screen: "summary", roundEnded: true, elapsedMs };
}

function clearRoundFields(state: AppState): AppState {
  return {
    ...state,
    mode: null,
    challenge: null,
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
  };
}

export function appReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case "hydrate":
      return {
        ...state,
        soundOn: action.save.prefs.sound,
        theme: action.save.prefs.theme,
        saveLoaded: true,
      };

    case "navigate":
      return { ...state, screen: action.screen };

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

    case "setDakuten":
      return { ...state, includeDakuten: action.include };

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
        if (state.deckId !== "hiragana") return state;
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
      return freshRound({ ...state, mode: action.mode }, action.now);
    }

    case "startRound":
      return freshRound(state, action.now);

    case "answer": {
      const question = state.questions[state.currentIndex];
      if (
        (state.screen !== "quiz" && state.screen !== "survival") ||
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
      const chosen = question.options[action.optionIndex];
      const record: AnswerRecord = {
        itemId: question.itemId,
        itemLabel: question.itemLabel,
        chosen,
        correct: question.answerLabel,
        isCorrect,
        responseMs,
      };

      const isSurvival = state.mode === "survival";
      const newCombo = isCorrect ? state.combo + 1 : 0;
      const roundMode = state.mode === "survival" ? "survival" : "speedrun";
      const scoreGain = isCorrect ? pointsFor(roundMode, state.combo, responseMs) : 0;
      const lives = isSurvival && !isCorrect ? state.lives - 1 : state.lives;

      return {
        ...state,
        committed: true,
        lastPick: { optionIndex: action.optionIndex, isCorrect },
        score: state.score + scoreGain,
        combo: newCombo,
        bestCombo: Math.max(state.bestCombo, newCombo),
        lives,
        correctCount: state.correctCount + (isCorrect ? 1 : 0),
        answeredCount: state.answeredCount + 1,
        answers: [...state.answers, record],
        mistakes: isCorrect ? state.mistakes : [...state.mistakes, record],
      };
    }

    case "advance": {
      if (!state.committed || (state.screen !== "quiz" && state.screen !== "survival")) return state;
      if (shouldEndRound(state)) return finishRound(state, action.now);
      return {
        ...state,
        currentIndex: state.currentIndex + 1,
        committed: false,
        lastPick: null,
        questionShownAt: action.now,
      };
    }

    case "tick": {
      if (state.screen !== "quiz" && state.screen !== "survival") return state;
      if (state.roundStartedAt === null || state.roundEnded) return state;
      return { ...state, elapsedMs: Math.max(state.elapsedMs, action.now - state.roundStartedAt) };
    }

    case "restartRound":
      return freshRound(state, action.now);

    case "exitToLobby":
      return { ...clearRoundFields(state), screen: "lobby", deckId: null, studyFilter: null, studyIds: null, selectedEntryId: null };

    case "toggleSound":
      return { ...state, soundOn: !state.soundOn };

    case "setTheme":
      return { ...state, theme: action.theme };

    default:
      return state;
  }
}
