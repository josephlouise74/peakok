export type DeckId = "hiragana" | "katakana" | "kanji-n5";
export type GameMode = "study" | "speedrun" | "survival" | "typeRomaji";
export type RoundMode = "speedrun" | "survival";
export type KanjiChallenge = "meaning" | "reading";
export type Screen = "lobby" | "deck" | "study" | "quiz" | "survival" | "typer" | "summary";
export type ThemePref = "light" | "dark" | "system";

export type KanaScript = "hiragana" | "katakana";
export type KanaType = "basic" | "dakuten" | "handakuten" | "study-only";
export type KanaRow =
  | "a" | "ka" | "sa" | "ta" | "na"
  | "ha" | "ma" | "ya" | "ra" | "wa" | "n";

export interface KanaEntry {
  id: string;
  script: KanaScript;
  kana: string;
  romaji: string;
  type: KanaType;
  row: KanaRow | null;
  /** quiz-eligible: false for study-only entries like ー */
  quiz: boolean;
  accepted: readonly string[];
}

export type KanjiCategory =
  | "numbers"
  | "time"
  | "people"
  | "body"
  | "nature"
  | "places"
  | "verbs-adjectives"
  | "core";

export interface KanjiReading {
  kana: string;
  romaji: string;
}

export interface KanjiExample {
  word: string;
  reading: string;
  meaning: string;
}

export interface KanjiN5Entry {
  character: string;
  category: KanjiCategory;
  onyomi: readonly KanjiReading[];
  kunyomi: readonly KanjiReading[];
  meaning: string;
  example: KanjiExample;
}

export type DeckEntry = KanaEntry | KanjiN5Entry;

/** Unified row for the "Type the Romaji" table game, built per deck by
 *  src/data/typer.ts. `accepted` holds normalized romaji variants;
 *  `canonical` is the display/reveal romaji. */
export interface TypeRomajiEntry {
  id: string;
  /** kana glyph or kanji character shown in the cell/prompt */
  glyph: string;
  /** kanji only: English meaning shown as a small hint */
  hint?: string;
  accepted: readonly string[];
  canonical: string;
  /** text for speechSynthesis, if any (currently unused by the typer UI) */
  speak?: string;
}

export interface Deck {
  id: DeckId;
  name: string;
  nativeName: string;
  /** total study entries (includes study-only) */
  count: number;
  /** quiz-eligible entries */
  quizCount: number;
  colorToken: string;
  modes: readonly GameMode[];
  hasDakutenToggle: boolean;
  hasChallengeChoice: boolean;
}

export interface QuizQuestion {
  /** stable id of the underlying deck item */
  itemId: string;
  /** glyph / kanji shown as the prompt */
  prompt: string;
  /** secondary line under the prompt (e.g. romaji for kanji) */
  promptHint?: string;
  /** text passed to speechSynthesis for the prompt, if any */
  speak?: string;
  /** display strings for the answer options */
  options: readonly string[];
  answerIndex: number;
  /** human-readable correct answer, used in summary/mistakes */
  answerLabel: string;
  /** short label identifying the item in summaries (kana or kanji) */
  itemLabel: string;
}

export interface AnswerRecord {
  itemId: string;
  itemLabel: string;
  chosen: string;
  correct: string;
  isCorrect: boolean;
  responseMs: number;
}

export interface AppState {
  screen: Screen;
  deckId: DeckId | null;
  mode: GameMode | null;
  challenge: KanjiChallenge | null;
  includeDakuten: boolean;
  studyFilter: string | null;
  /** when set, study screen shows only these item ids (e.g. missed items) */
  studyIds: readonly string[] | null;
  selectedEntryId: string | null;
  /** increments each time a round starts — used to apply round results once */
  roundId: number;
  // round state
  questions: readonly QuizQuestion[];
  currentIndex: number;
  questionShownAt: number | null;
  committed: boolean;
  lastPick: { optionIndex: number; isCorrect: boolean } | null;
  score: number;
  combo: number;
  bestCombo: number;
  lives: number;
  correctCount: number;
  answeredCount: number;
  roundStartedAt: number | null;
  elapsedMs: number;
  answers: readonly AnswerRecord[];
  mistakes: readonly AnswerRecord[];
  roundEnded: boolean;
  // prefs
  soundOn: boolean;
  theme: ThemePref;
  saveLoaded: boolean;
}

export interface SaveData {
  prefs: {
    theme: ThemePref;
    sound: boolean;
  };
  mastery: Record<DeckId, number>;
  bests: Record<string, { score: number; timeMs: number }>;
  stats: Record<string, { played: number; correct: number; bestCombo: number }>;
  /** item ids answered correctly at least once, per deck */
  seenCorrect: Record<DeckId, string[]>;
}

export type AppAction =
  | { type: "hydrate"; save: SaveData }
  | { type: "navigate"; screen: Screen }
  | { type: "openDeck"; deckId: DeckId }
  | { type: "selectMode"; mode: GameMode }
  | { type: "selectChallenge"; challenge: KanjiChallenge }
  | { type: "setDakuten"; include: boolean }
  | { type: "setStudyFilter"; filter: string | null }
  | { type: "openMissedStudy" }
  | { type: "selectEntry"; id: string | null }
  | { type: "chooseMode"; mode: GameMode; now: number }
  | { type: "startRound"; now: number }
  | { type: "answer"; optionIndex: number; now: number }
  | { type: "advance"; now: number }
  | { type: "tick"; now: number }
  | { type: "restartRound"; now: number }
  | { type: "toggleSound" }
  | { type: "setTheme"; theme: ThemePref }
  | { type: "exitToLobby" };
