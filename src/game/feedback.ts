import type { AppAction, AppState } from "../types";
import { checkRecallText } from "./flashcards";
import { playSfx, type SfxName } from "./sfx";

export interface AnswerFeedback {
  action: AppAction;
  sfx: SfxName | null;
  sfxCombo: number;
  isCorrect: boolean;
  vibrate: boolean;
}

/** Build the answer action plus its feedback (sfx + haptics) for a pick.
 *  Returns null when the pick should be ignored (already committed, invalid). */
export function answerFeedback(state: AppState, optionIndex: number): AnswerFeedback | null {
  const question = state.questions[state.currentIndex];
  if (
    (state.screen !== "quiz" &&
      state.screen !== "survival" &&
      state.screen !== "flashcards" &&
      state.screen !== "mpPractice") ||
    state.roundEnded ||
    state.committed ||
    !question ||
    optionIndex < 0 ||
    optionIndex >= question.options.length
  ) {
    return null;
  }
  const isCorrect = optionIndex === question.answerIndex;
  const now = Date.now();
  const newCombo = isCorrect ? state.combo + 1 : 0;
  const sfx: SfxName = isCorrect ? (newCombo >= 3 ? "combo" : "correct") : "wrong";
  return {
    action: { type: "answer", optionIndex, now },
    sfx,
    sfxCombo: newCombo,
    isCorrect,
    vibrate: true,
  };
}

/** Same as answerFeedback but for flashcard self-grades and type-challenge
 *  submits. Returns null when the action should be ignored. */
export function cardGradeFeedback(state: AppState, correct: boolean): AnswerFeedback | null {
  const question = state.questions[state.currentIndex];
  if (
    state.screen !== "flashcards" ||
    state.mode !== "flashcards" ||
    state.roundEnded ||
    state.committed ||
    !question?.card
  ) {
    return null;
  }
  const now = Date.now();
  const newCombo = correct ? state.combo + 1 : 0;
  const sfx: SfxName = correct ? (newCombo >= 3 ? "combo" : "correct") : "wrong";
  return {
    action: { type: "gradeFlashcard", correct, now },
    sfx,
    sfxCombo: newCombo,
    isCorrect: correct,
    vibrate: true,
  };
}

/** Feedback for type-challenge submits (flashcards screen). Returns null
 *  when the submit should be ignored. */
export function recallTextFeedback(state: AppState, value: string): AnswerFeedback | null {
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
    return null;
  }
  const isCorrect = checkRecallText(question, value);
  const newCombo = isCorrect ? state.combo + 1 : 0;
  const sfx: SfxName = isCorrect ? (newCombo >= 3 ? "combo" : "correct") : "wrong";
  return {
    action: { type: "submitRecallText", value, now: Date.now() },
    sfx,
    sfxCombo: newCombo,
    isCorrect,
    vibrate: true,
  };
}

export function applyFeedback(feedback: AnswerFeedback, dispatch: (a: AppAction) => void): void {
  dispatch(feedback.action);
  if (feedback.sfx) playSfx(feedback.sfx, feedback.sfxCombo);
  if (feedback.vibrate) {
    // semantic patterns: single tick = correct, double-pulse = wrong,
    // escalating buzz = combo milestone (sfx already escalates the same way)
    const pattern = feedback.isCorrect
      ? feedback.sfx === "combo"
        ? [15, 30, 15, 30, 60]
        : [12]
      : [20, 40, 20];
    navigator.vibrate?.(pattern);
  }
}
