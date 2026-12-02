export type GameMode = "basic" | "dakuten" | "combos" | "all";
export type PromptOrder = "forced" | "random";
export type TimerOption = "practice" | "five" | "ten";
export type ThemePreference = "system" | "light" | "dark";
export type GamePhase = "ready" | "playing" | "finished";
export type FinishReason = "completed" | "gaveUp" | "timedOut";
export type KanaScript = "hiragana" | "katakana";
export type ScriptChoice = KanaScript | "both";
export type KanaSet = "basic" | "dakuten" | "combo";
export type KanaRow =
  | "a" | "ka" | "sa" | "ta" | "na" | "ha" | "ma" | "ya" | "ra" | "wa" | "n"
  | "ga" | "za" | "da" | "ba" | "pa"
  | "kya" | "sha" | "cha" | "nya" | "hya" | "mya" | "rya" | "gya" | "ja" | "bya" | "pya";

export interface KanaEntry {
  kana: string;
  romaji: string;
  script: KanaScript;
  set: KanaSet;
  row: KanaRow;
}

export interface GameSettings {
  mode: GameMode;
  script: ScriptChoice;
  order: PromptOrder;
  timer: TimerOption;
  showHints: boolean;
  reverse: boolean;
}

export interface BestScore {
  correct: number;
  total: number;
  percentage: number;
  elapsedMs: number;
  updatedAt: number;
}

export interface PersistedState {
  version: 1;
  settings: GameSettings;
  bestScores: Partial<Record<string, BestScore>>;
  theme: ThemePreference;
}

export interface TileState {
  key: string;
  entry: KanaEntry;
  status: "idle" | "correct" | "wrong" | "revealed";
  disabled: boolean;
}

export interface GameResult {
  correct: number;
  total: number;
  percentage: number;
  elapsedMs: number;
  finishReason: FinishReason;
  missed: KanaEntry[];
}

export type GameAction =
  | { type: "start"; settings: GameSettings; entries: readonly KanaEntry[]; randomIndex?: () => number }
  | { type: "select"; index: number }
  | { type: "answer"; entryId: string }
  | { type: "wrong"; entryId: string }
  | { type: "tick"; now: number }
  | { type: "giveUp"; now: number }
  | { type: "finish" }
  | { type: "reset" };

export interface GameState {
  phase: GamePhase;
  settings: GameSettings | null;
  sequence: KanaEntry[];
  answered: Record<string, boolean>;
  wrongAttempts: Record<string, string[]>;
  currentIndex: number;
  correct: number;
  wrong: number;
  startedAt: number | null;
  elapsedMs: number;
  remainingMs: number | null;
  finishReason: FinishReason | null;
  pendingFinish: boolean;
}
