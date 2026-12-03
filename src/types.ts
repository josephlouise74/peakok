export type QuizStatus = "idle" | "playing" | "paused" | "ended";
export type QuizEndReason = "completed" | "timedOut" | "gaveUp";

export interface HiraganaEntry {
  id: string;
  kana: string;
  romaji: string;
  accepted: readonly string[];
}

export interface QuizState {
  status: QuizStatus;
  order: readonly HiraganaEntry[];
  answers: Record<string, string>;
  currentIndex: number;
  secondsLeft: number;
  endReason: QuizEndReason | null;
}

export type QuizAction =
  | { type: "start"; random?: () => number }
  | { type: "answer"; value: string }
  | { type: "select"; index: number }
  | { type: "next" }
  | { type: "previous" }
  | { type: "pause" }
  | { type: "resume" }
  | { type: "giveUp" }
  | { type: "tick" };
