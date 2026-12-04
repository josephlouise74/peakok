import type { AppAction, AppState } from "../types";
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
    (state.screen !== "quiz" && state.screen !== "survival") ||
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

export function applyFeedback(feedback: AnswerFeedback, dispatch: (a: AppAction) => void): void {
  dispatch(feedback.action);
  if (feedback.sfx) playSfx(feedback.sfx, feedback.sfxCombo);
  if (feedback.vibrate) navigator.vibrate?.(12);
}
