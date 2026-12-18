export type DeckId = "hiragana" | "katakana" | "kanji-n5" | "vocab-opposites";
export type GameMode =
  "study" | "speedrun" | "survival" | "typeRomaji" | "flashcards" | "mpPractice";
export type RoundMode = "speedrun" | "survival";
export type KanjiChallenge = "meaning" | "reading" | "listening";
export type QuestionKind = "meaning" | "reading";
export type PackQuizKind = QuestionKind | "mixed";
export type Screen =
  | "lobby"
  | "deck"
  | "study"
  | "quiz"
  | "survival"
  | "typer"
  | "summary"
  | "packs"
  | "learn"
  | "survivalSetup"
  | "customSet"
  | "flashcardSetup"
  | "flashcards"
  | "progress"
  | "history"
  | "session"
  | "mistakes"
  | "account"
  | "multiplayer"
  | "mpHistory"
  | "mpPractice"
  | "mpPracticeDone"
  | "mpStats"
  | "mpMistakes"
  | "admin"
  | "adminUser"
  | "adminSession"
  | "jlptN5";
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

export type FlashcardDeckId = DeckId | "mixed";
export type FlashcardPoolFilter = "all" | "unmastered" | "weak" | "custom" | "due";
export type FlashcardSessionSize = 10 | 20 | "all";
export type FlashcardChallengeMode = "flip" | "type";
/** Which side of the card is asked first. "standard" = item → answer
 *  (kana→romaji, kanji→meaning/reading); "reverse" = answer → item
 *  (romaji→kana, meaning/reading→kanji); "mixed" alternates per card. */
export type FlashcardDirection = "standard" | "reverse" | "mixed";
export type LearnCardOrder = "shuffled" | "inOrder";

export interface LearnPrefs {
  sessionSize: LearnSessionSize;
  order: LearnCardOrder;
}

/** Flashcard session configuration — session-scoped, not persisted. */
export interface FlashcardConfig {
  deckId: FlashcardDeckId;
  poolFilter: FlashcardPoolFilter;
  /** saved custom set id; null = live customSelection */
  customSetId: string | null;
  /** kanji only: which accepted-set the type challenge uses; null → mixed */
  questionKind: PackQuizKind | null;
  /** "flip" = free flip + self-grade; "type" = type-to-check gate */
  challengeMode: FlashcardChallengeMode;
  /** card direction: standard/reverse/mixed (kana decks and kanji) */
  direction: FlashcardDirection;
  sessionSize: FlashcardSessionSize;
  /** speak the card's pronunciation when the back face is revealed */
  autoSpeak: boolean;
  /** restrict the round to these itemIds (missed-card review); null = off */
  itemIds: readonly string[] | null;
}

/** Back-face payload for flashcard questions — the full reference data a
 *  physical card would show. */
export interface FlashcardCardData {
  /** display readings in romaji: kana → [romaji]; kanji → on+kun deduped */
  readings: readonly string[];
  /** kanji only: same readings in kana script (display alongside romaji) */
  readingsKana?: readonly string[];
  /** kanji meaning segments (kana: []) */
  meanings: readonly string[];
  /** kanji only: example word card */
  example?: KanjiExample;
  /** kanji category label, e.g. "Numbers" */
  category?: string;
  /** large glyph rendered on the back face — the kanji character or the
   *  kana glyph being recalled (reverse-direction cards) */
  answerGlyph?: string;
  /** extra context line on the back, e.g. reading-variation disclaimer */
  answerNote?: string;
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
  /** which entry path created this round — recorded into game history so
   *  deck/pack/custom-set/weak variants stay distinguishable */
  origin?: "deck" | "pack" | "customSet" | "weak" | "survival";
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

/** Single-kind mastery for a kana entry or vocab word. Same shape as
 *  KanjiKindMastery so the same level semantics apply. */
export interface KanaItemMastery {
  level: number;
  correct: number;
  wrong: number;
  lastSeen: number;
}

/** Leitner-style review schedule for one flashcard item, persisted in
 *  SaveData.reviewSchedule. `stage` indexes SRS_INTERVALS_DAYS; a wrong
 *  grade resets stage to 0 and counts a lapse. */
export interface ReviewRecord {
  stage: number;
  intervalDays: number;
  /** epoch ms when this card next becomes due */
  dueAt: number;
  lastReviewedAt: number;
  reviews: number;
  lapses: number;
}

export type KanaScript = "hiragana" | "katakana";
export type KanaType =
  | "basic"
  | "dakuten"
  | "handakuten"
  | "yoon"
  | "extended"
  | "study-only";
/** Quiz-eligible kana categories — "study-only" entries are never pooled. */
export type KanaPoolType = Exclude<KanaType, "study-only">;
export type KanaRow = "a" | "ka" | "sa" | "ta" | "na" | "ha" | "ma" | "ya" | "ra" | "wa" | "n";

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
  "numbers" | "time" | "people" | "body" | "nature" | "places" | "verbs-adjectives" | "core";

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

export type VocabOppositeCategory = "adjectives" | "verbs" | "directions-places";

/** One Japanese word in an antonym pair; `oppositeId` points at its partner. */
export interface VocabOppositeEntry {
  id: string;
  /** kanji/kana surface form */
  word: string;
  /** hiragana dictionary reading */
  kana: string;
  /** romaji with doubled long vowels (ookii, chiisai) */
  romaji: string;
  /** English gloss */
  english: string;
  oppositeId: string;
  category: VocabOppositeCategory;
  /** trap/usage note shown in study detail */
  note?: string;
}

export type DeckEntry = KanaEntry | KanjiN5Entry | VocabOppositeEntry;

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
  /** deck this card belongs to — set on flashcard questions so mixed
   *  sessions attribute mastery/seen to the origin deck */
  originDeckId?: DeckId;
  /** flashcard type challenge: what the player should type */
  typePrompt?: string;
  /** type challenge: every accepted normalized answer */
  freeTextAccepted?: readonly string[];
  /** type challenge kanji: subset of freeTextAccepted that counts as a
   *  "reading" answer (drives mastery kind on submit) */
  freeTextReadingAccepted?: readonly string[];
  /** type challenge: canonical reveal string */
  freeTextCanonical?: string;
  /** flashcard questions: back-face payload (readings/meanings/example) */
  card?: FlashcardCardData;
  /** flashcard questions: stable SRS learning objective (e.g. "meaning",
   *  "reading", "recognition", "production", "production-meaning") — keys
   *  the Leitner record as `${deckId}:${itemId}:${objective}` so distinct
   *  recall skills keep independent schedules */
  objective?: string;
}

export interface AnswerRecord {
  itemId: string;
  itemLabel: string;
  chosen: string;
  correct: string;
  isCorrect: boolean;
  responseMs: number;
  kind?: QuestionKind;
  /** deck the card belongs to (mixed flashcard sessions) */
  originDeckId?: DeckId;
  /** SRS learning objective copied from the question (flashcard rounds) */
  objective?: string;
}

export interface AppState {
  screen: Screen;
  deckId: DeckId | null;
  mode: GameMode | null;
  challenge: KanjiChallenge | null;
  /** what a listening question asks for: meaning or romaji options */
  listenKind: "meaning" | "reading";
  /** kana decks: which character categories feed study/quizzes */
  kanaTypes: readonly KanaPoolType[];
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
  /** flashcard session: last setup configuration */
  flashcardConfig: FlashcardConfig | null;
  /** where flashcardSetup was opened from (for back navigation) */
  flashcardFrom: "lobby" | "deck" | "jlpt" | null;
  /** per-kana mastery (romaji recall), keyed by KanaEntry.id */
  kanaMastery: Record<string, KanaItemMastery>;
  /** per-word mastery for the opposite-words deck, keyed by entry.id */
  vocabMastery: Record<string, KanaItemMastery>;
  /** Leitner review schedule mirror of SaveData.reviewSchedule — read by
   *  the "due" flashcard pool filter; written via the save blob */
  reviewSchedule: Record<string, ReviewRecord>;
  /** session record being viewed on the session-detail screen */
  historySessionId: string | null;
  /** cloud user id selected on the admin users table */
  adminUserId: string | null;
  /** cloud game_sessions row id being viewed on the admin session screen */
  adminSessionId: string | null;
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
  /** per-kana mastery, keyed by KanaEntry.id */
  kanaMastery: Record<string, KanaItemMastery>;
  /** per-word mastery for the opposite-words deck, keyed by entry.id */
  vocabMastery: Record<string, KanaItemMastery>;
  /** kana pool categories the learner last selected (persisted pref) */
  kanaTypes: KanaPoolType[];
  /** Leitner review schedule for flashcard items, keyed by
   *  `${deckId}:${itemId}` (see src/game/srs.ts) */
  reviewSchedule: Record<string, ReviewRecord>;
}

export type AppAction =
  | { type: "hydrate"; save: SaveData }
  | { type: "navigate"; screen: Screen }
  | { type: "openDeck"; deckId: DeckId }
  | { type: "selectMode"; mode: GameMode }
  | { type: "selectChallenge"; challenge: KanjiChallenge }
  | { type: "setListenKind"; kind: "meaning" | "reading" }
  | { type: "setKanaTypes"; types: readonly KanaPoolType[] }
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
  | {
      type: "openFlashcardSetup";
      from: "lobby" | "deck" | "jlpt";
      deckId?: FlashcardDeckId;
    }
  | { type: "updateFlashcardPref"; patch: Partial<FlashcardConfig> }
  | { type: "startFlashcards"; now: number }
  | {
      type: "startMpPractice";
      deckId: DeckId;
      questions: readonly QuizQuestion[];
      now: number;
    }
  | { type: "gradeFlashcard"; correct: boolean; now: number }
  | { type: "submitRecallText"; value: string; now: number }
  | {
      type: "markMastery";
      itemId: string;
      kind: QuestionKind;
      correct: boolean;
      /** explicit SRS objective; omitted = guided exposure (no schedule write) */
      objective?: string;
    }
  | { type: "reviewMissedFlashcards"; now: number }
  | { type: "timeout"; now: number }
  | { type: "syncSave"; save: SaveData }
  | { type: "openSession"; sessionId: string }
  | { type: "openAdmin" }
  | { type: "openAdminUser"; userId: string }
  | { type: "openAdminSession"; userId: string; sessionId: string }
  | { type: "exitToLobby" };
