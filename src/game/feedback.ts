import type { AppAction, AppState } from "../types";
import { checkRecallText } from "./flashcards";
import { playSfx, type SfxName } from "./sfx";

export interface AnswerFeedback {
  action: AppAction;
  sfx: SfxName | null;
  sfxCombo: number;
  vibrate: boolean;
}

/** Build the answer action plus its feedback (sfx + haptics) for a pick.
 *  Returns null when the pick should be ignored (already committed, invalid). */
export function answerFeedback(state: AppState, optionIndex: number): AnswerFeedback | null {
  const question = state.questions[state.currentIndex];
  if (
    (state.screen !== "quiz" && state.screen !== "survival" && state.screen !== "flashcards") ||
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
    vibrate: isCorrect,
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
    vibrate: correct,
  };
}

/** Feedback for type-challenge submits (flashcards screen). Returns null
 *  when the submit should be ignored. */
export function recallTextFeedback(state: AppState, value: string): AnswerFeedback | null {
  const question = state.questions[state.currentIndex];
  if (
    state.screen !== "flashcards" ||
    state.mode !== "flashcards" ||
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
    vibrate: isCorrect,
  };
}

export function applyFeedback(feedback: AnswerFeedback, dispatch: (a: AppAction) => void): void {
  dispatch(feedback.action);
  if (feedback.sfx) playSfx(feedback.sfx, feedback.sfxCombo);
  if (feedback.vibrate) navigator.vibrate?.(12);
}
