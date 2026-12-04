export type DeckId = "hiragana" | "katakana" | "kanji-n5";
export type GameMode = "study" | "speedrun" | "survival" | "typeRomaji";
export type RoundMode = "speedrun" | "survival";
export type KanjiChallenge = "meaning" | "reading" | "listening";
export type QuestionKind = "meaning" | "reading";
export type PackQuizKind = QuestionKind | "mixed";
export type Screen = "lobby" | "deck" | "study" | "quiz" | "survival" | "typer" | "summary" | "packs" | "learn" | "survivalSetup" | "customSet";
export type ThemePref = "light" | "dark" | "system";
export type PackSize = 10 | 20 | 25;
export type SurvivalPoolChoice = "currentPack" | "allUnlocked" | "custom" | "weak" | "mySet";
export type SurvivalTimerChoice = "off" | "10s" | "5s";

/** A named, hand-picked set of kanji characters for custom study/quizzes. */
export interface CustomStudySet {
  id: string;
  name: string;
  /** kanji characters (KANJI_N5), deduped, in dataset order */
  characters: string[];
  createdAt: number;
  updatedAt: number;
}

/** Learn-screen session configuration, persisted in the save. */
export type LearnSessionSize = 15 | 30 | 50 | "all";
export type LearnCardOrder = "shuffled" | "inOrder";

export interface LearnPrefs {
  sessionSize: LearnSessionSize;
  order: LearnCardOrder;
}

export interface SurvivalPrefs {
  pool: SurvivalPoolChoice;
  customFrom: number;
  customTo: number;
  ramp: boolean;
  questionType: PackQuizKind;
  lives: 1 | 3 | 5;
  choices: 4 | 6;
  timer: SurvivalTimerChoice;
}

/** Immutable snapshot of how the current round was configured. */
export interface RoundConfig {
  /** kanji characters restricting the pool; null = whole deck pool */
  poolIds: readonly string[] | null;
  questionKind: PackQuizKind | null;
  choiceCount: 4 | 6;
  lives: number;
  timerMs: number;
  /** ramp mode: start pool size, then +step every `every` correct */
  ramp: { start: number; step: number; every: number } | null;
  /** when set with a restricted kanji pool, cycle the pool until this many
   *  questions are built (small custom sets still get full rounds) */
  targetCount?: number;
  /** round was built from a custom study set (summary extras) */
  customSet?: boolean;
}

/** Leitner-style mastery for one kanji, tracked per question kind. */
export interface KanjiKindMastery {
  level: number;
  correct: number;
  wrong: number;
  lastSeen: number;
}

export interface KanjiItemMastery {
  meaning: KanjiKindMastery;
  reading: KanjiKindMastery;
}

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
  /** true for kanji outside the core JLPT Sensei N5 80 — kept for study/typer
   *  but excluded from the beginner pack ordering unless appended later */
  extra?: boolean;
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
  /** kanji questions only: which challenge produced this question */
  kind?: QuestionKind;
  /** kanji reading questions: all acceptable romaji variants */
  accepted?: readonly string[];
  /** kana reading revealed only after the answer is committed */
  revealKana?: string;
  /** audio-only prompt (listening challenge): auto-plays `speak`, kanji hidden */
  listen?: boolean;
}

export interface AnswerRecord {
  itemId: string;
  itemLabel: string;
  chosen: string;
  correct: string;
  isCorrect: boolean;
  responseMs: number;
  kind?: QuestionKind;
}

export interface AppState {
  screen: Screen;
  deckId: DeckId | null;
  mode: GameMode | null;
  challenge: KanjiChallenge | null;
  /** what a listening question asks for: meaning or romaji options */
  listenKind: "meaning" | "reading";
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
  // packs / progression
  /** selected pack index for kanji packs; null = "all unlocked" */
  selectedPack: number | null;
  /** kanji characters for the learn screen */
  learnIds: readonly string[] | null;
  /** where the current learn session was launched from */
  learnSource: "pack" | "custom" | null;
  /** explicit learn sets (e.g. missed review) bypass the session-size cap */
  learnForceAll: boolean;
  /** configured round options for pack quizzes / flexible survival */
  roundConfig: RoundConfig | null;
  /** ramp mode: how many leading questions are currently unlocked */
  rampSize: number;
  /** per-question timer deadline (epoch ms); null = no timer */
  questionDeadline: number | null;
  /** pack mastered-count snapshot at round start, for summary deltas */
  packStartMastered: number;
  /** mirrors of persisted save fields, kept fresh via `syncSave` so the
   *  pure reducer can resolve pools without touching localStorage */
  packSize: PackSize;
  kanjiMastery: Record<string, KanjiItemMastery>;
  survivalPrefs: SurvivalPrefs;
  seenCorrect: Record<DeckId, string[]>;
  /** saved custom study sets + the live picker selection */
  customSets: CustomStudySet[];
  customSelection: readonly string[];
  learnPrefs: LearnPrefs;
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
  /** per-kanji mastery, keyed by character, for kanji-n5 */
  kanjiMastery: Record<string, KanjiItemMastery>;
  survivalPrefs: SurvivalPrefs;
  packSize: PackSize;
  /** saved custom study sets + last used picker selection */
  customSets: CustomStudySet[];
  customSelection: string[];
  learnPrefs: LearnPrefs;
}

export type AppAction =
  | { type: "hydrate"; save: SaveData }
  | { type: "navigate"; screen: Screen }
  | { type: "openDeck"; deckId: DeckId }
  | { type: "selectMode"; mode: GameMode }
  | { type: "selectChallenge"; challenge: KanjiChallenge }
  | { type: "setListenKind"; kind: "meaning" | "reading" }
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
  | { type: "openPacks" }
  | { type: "selectPack"; index: number | null }
  | { type: "setPackSize"; size: PackSize }
  | { type: "startLearn"; now: number }
  | { type: "startPackQuiz"; kind: PackQuizKind; now: number }
  | { type: "openSurvivalSetup" }
  | { type: "updateSurvivalPref"; patch: Partial<SurvivalPrefs> }
  | { type: "startSurvival"; now: number }
  | { type: "startWeakRound"; now: number }
  | { type: "openCustomSet" }
  | { type: "toggleCustomChar"; character: string }
  | { type: "setCustomSelection"; characters: readonly string[] }
  | { type: "saveCustomSet"; name: string; now: number }
  | { type: "renameCustomSet"; id: string; name: string; now: number }
  | { type: "duplicateCustomSet"; id: string; now: number }
  | { type: "deleteCustomSet"; id: string }
  | { type: "loadCustomSet"; id: string }
  | { type: "startCustomLearn"; now: number; ids?: readonly string[] }
  | { type: "startCustomSetQuiz"; kind: PackQuizKind; now: number }
  | { type: "updateLearnPref"; patch: Partial<LearnPrefs> }
  | { type: "markMastery"; itemId: string; kind: QuestionKind; correct: boolean }
  | { type: "timeout"; now: number }
  | { type: "syncSave"; save: SaveData }
  | { type: "exitToLobby" };
