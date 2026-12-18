import type {
  AnswerRecord,
  AppState,
  DeckId,
  FlashcardConfig,
  PackQuizKind,
  QuestionKind,
  QuizQuestion,
  RoundConfig,
  SurvivalPrefs,
  TypeRomajiEntry,
} from "../types";
import { SURVIVAL_TARGET_CORRECT } from "../data/decks";
import { currentHistoryKey } from "./owner";

/* ------------------------------------------------------------------ */
/* Types — local and cloud share this exact shape (Decision H)          */
/* ------------------------------------------------------------------ */

export const HISTORY_VERSION = 1;
export const HISTORY_KEY = "pekok-history-v1";
export const MAX_HISTORY_SESSIONS = 200;
export const MAX_HISTORY_FEEDBACK = 5000;

export type HistoryGameMode = "speedrun" | "survival" | "flashcards" | "typeRomaji" | "multiplayer";

/** Whether the session ran to its natural end. Gameplay outcome is
 *  `endReason`, not `status` (Decision C). */
export type SessionStatus = "completed" | "abandoned";

export type SessionEndReason =
  | "completed"
  | "target_reached"
  | "out_of_lives"
  | "pool_exhausted"
  | "timed_out"
  | "gave_up"
  | "explicit_exit";

/** Negative learning events are NOT all objective errors (Decision A). */
export type FeedbackKind = "incorrect_answer" | "timeout" | "self_grade_again";

/** Compact question snapshot — enough to re-render the item later without
 *  depending on the live dataset. */
export interface QuestionSnapshot {
  prompt?: string;
  promptHint?: string;
  options?: readonly string[];
  answerIndex?: number;
  answerLabel?: string;
  kind?: QuestionKind;
  revealKana?: string;
  speak?: string;
  listen?: boolean;
  typePrompt?: string;
  card?: QuizQuestion["card"];
}

export interface SessionItemFeedback {
  /** client-generated UUID — idempotency key for cloud sync */
  id: string;
  kind: FeedbackKind;
  itemId: string;
  itemLabel: string;
  originDeckId?: DeckId;
  questionKind?: QuestionKind | null;
  /** 0-based position in the dealt round */
  questionIndex: number;
  /** submitted answer — null for timeout/self_grade_again (never fabricated) */
  chosen: string | null;
  /** expected answer label — null only if the source lacked it */
  correctAnswer: string | null;
  responseMs: number | null;
  occurredAt: number;
  snapshot: QuestionSnapshot;
}

/** Pool descriptor — compact stand-in for raw poolIds arrays. */
export interface PoolDescriptor {
  kind: "all" | "pack" | "customSet" | "weak" | "restricted" | "survival";
  /** number of items in the dealt pool when known */
  count: number | null;
  /** selected pack index (kanji packs), when applicable */
  packIndex?: number | null;
  /** raw ids only when the pool is small enough to be useful */
  ids?: readonly string[];
}

export interface SessionConfigSnapshot {
  origin: string;
  pool: PoolDescriptor | null;
  questionKind: PackQuizKind | null;
  choiceCount: number | null;
  includeDakuten: boolean | null;
  /** kana pool categories selected for the round (new sessions) */
  kanaTypes?: readonly string[] | null;
  challenge: string | null;
  listenKind: string | null;
  selectedPack: number | null;
  packSize: number | null;
  roundConfig: RoundConfig | null;
  survivalPrefs: SurvivalPrefs | null;
  flashcardConfig: FlashcardConfig | null;
}

export type SessionResult =
  | {
      kind: "quiz";
      questionKind: PackQuizKind | null;
      choiceCount: number;
      challenge: string | null;
      listenKind: string | null;
      includeDakuten: boolean;
      kanaTypes?: readonly string[];
      pool: PoolDescriptor | null;
    }
  | {
      kind: "survival";
      endReason: SessionEndReason;
      targetCorrect: number;
      livesConfigured: number;
      ramp: RoundConfig["ramp"];
      timerMs: number;
      pool: PoolDescriptor | null;
      questionKind: PackQuizKind | null;
    }
  | {
      kind: "flashcards";
      config: FlashcardConfig;
      cardsDealt: number;
      againCount: number;
    }
  | {
      kind: "typeRomaji";
      endReason: SessionEndReason;
      totalSeconds: number;
      timeUsedSeconds: number;
      answeredIds: readonly string[];
      unanswered: readonly { id: string; glyph: string; canonical: string; hint?: string }[];
    }
  | {
      kind: "multiplayer";
      rank: number | null;
      matchId: string | null;
    };

export interface GameSessionRecord {
  sessionId: string;
  status: SessionStatus;
  endReason: SessionEndReason | null;
  gameMode: HistoryGameMode;
  /** deck id, "mixed" for mixed flashcards, null when not applicable */
  deckId: DeckId | "mixed" | null;
  variant: string;
  config: SessionConfigSnapshot;
  result: SessionResult;
  score: number | null;
  answeredCount: number;
  correctCount: number;
  incorrectCount: number;
  /** correct/answered — null when nothing was objectively answered */
  accuracy: number | null;
  bestCombo: number | null;
  questionsTotal: number | null;
  livesRemaining: number | null;
  durationMs: number | null;
  startedAt: number;
  endedAt: number | null;
  feedback: SessionItemFeedback[];
  /** cloud sync bookkeeping — null until confirmed uploaded (Decision H) */
  syncedAt: number | null;
  cloudSessionId: string | null;
  appVersion: string | null;
}

export interface HistoryBlob {
  version: number;
  sessions: GameSessionRecord[];
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

/** RFC-4122 v4 uuid — required because cloud columns are `uuid` type. */
function randomUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function newSessionId(): string {
  return randomUuid();
}

function newFeedbackId(): string {
  return randomUuid();
}

/** Pool ids are stored raw only when small; large pools get a descriptor. */
const RAW_POOL_ID_LIMIT = 60;

function poolDescriptor(
  poolIds: readonly string[] | null,
  kind: PoolDescriptor["kind"],
  packIndex: number | null,
): PoolDescriptor | null {
  if (poolIds === null) {
    return kind === "all" || kind === "survival" ? { kind, count: null, packIndex } : null;
  }
  const base: PoolDescriptor = {
    kind,
    count: poolIds.length,
    packIndex,
    ...(poolIds.length <= RAW_POOL_ID_LIMIT ? { ids: [...poolIds] } : {}),
  };
  return base;
}

function survivalEndReason(state: AppState): SessionEndReason {
  if (state.lives <= 0) return "out_of_lives";
  if (state.correctCount >= SURVIVAL_TARGET_CORRECT) return "target_reached";
  return "pool_exhausted";
}

function feedbackKindFor(record: AnswerRecord, state: AppState): FeedbackKind {
  if (record.chosen === "Time's up!") return "timeout";
  if (
    state.mode === "flashcards" &&
    state.flashcardConfig?.challengeMode === "flip" &&
    record.chosen === "Again"
  ) {
    return "self_grade_again";
  }
  return "incorrect_answer";
}

function questionSnapshot(question: QuizQuestion | undefined): QuestionSnapshot {
  if (!question) return {};
  return {
    prompt: question.prompt,
    promptHint: question.promptHint,
    options: question.options.length > 0 ? [...question.options] : undefined,
    answerIndex: question.answerIndex >= 0 ? question.answerIndex : undefined,
    answerLabel: question.answerLabel,
    kind: question.kind,
    revealKana: question.revealKana,
    speak: question.speak,
    listen: question.listen || undefined,
    typePrompt: question.typePrompt,
    card: question.card,
  };
}

/** Build feedback records from a round's committed answers. Only negative
 *  events are stored; `questionIndex` is the position in `state.answers`,
 *  which equals the dealt-question index because commits are sequential. */
function buildFeedback(state: AppState, startedAt: number): SessionItemFeedback[] {
  const out: SessionItemFeedback[] = [];
  let elapsedOffset = 0;
  state.answers.forEach((record, index) => {
    elapsedOffset += Math.max(0, record.responseMs);
    if (record.isCorrect) return;
    const kind = feedbackKindFor(record, state);
    out.push({
      id: newFeedbackId(),
      kind,
      itemId: record.itemId,
      itemLabel: record.itemLabel,
      originDeckId: record.originDeckId ?? state.deckId ?? undefined,
      questionKind: record.kind ?? null,
      questionIndex: index,
      chosen: kind === "incorrect_answer" ? record.chosen : null,
      correctAnswer: record.correct || null,
      responseMs: record.responseMs,
      occurredAt: startedAt + elapsedOffset,
      snapshot: questionSnapshot(state.questions[index]),
    });
  });
  return out;
}

function roundPoolDescriptor(state: AppState): PoolDescriptor | null {
  const config = state.roundConfig;
  if (!config) return null;
  const origin = config.origin ?? "deck";
  if (state.mode === "survival") {
    return poolDescriptor(config.poolIds, "survival", state.selectedPack);
  }
  const kind: PoolDescriptor["kind"] =
    origin === "pack"
      ? "pack"
      : origin === "customSet" || config.customSet
        ? "customSet"
        : origin === "weak"
          ? "weak"
          : config.poolIds === null
            ? "all"
            : "restricted";
  return poolDescriptor(config.poolIds, kind, state.selectedPack);
}

function roundVariant(state: AppState): string {
  if (state.mode === "survival") return "survival";
  if (state.mode === "flashcards") {
    return `flashcards:${state.flashcardFrom ?? "deck"}`;
  }
  return state.roundConfig?.origin ?? "deck";
}

function roundDeckId(state: AppState): DeckId | "mixed" | null {
  if (state.mode === "flashcards") {
    return state.flashcardConfig?.deckId ?? state.deckId;
  }
  return state.deckId;
}

function roundResult(state: AppState, endReason: SessionEndReason): SessionResult {
  const config = state.roundConfig;
  const pool = roundPoolDescriptor(state);
  if (state.mode === "survival") {
    return {
      kind: "survival",
      endReason,
      targetCorrect: SURVIVAL_TARGET_CORRECT,
      livesConfigured: config?.lives ?? 0,
      ramp: config?.ramp ?? null,
      timerMs: config?.timerMs ?? 0,
      pool,
      questionKind: config?.questionKind ?? null,
    };
  }
  if (state.mode === "flashcards" && state.flashcardConfig) {
    const againCount = state.answers.filter(
      (a) =>
        !a.isCorrect && state.flashcardConfig?.challengeMode === "flip" && a.chosen === "Again",
    ).length;
    return {
      kind: "flashcards",
      config: state.flashcardConfig,
      cardsDealt: state.questions.length,
      againCount,
    };
  }
  return {
    kind: "quiz",
    questionKind: config?.questionKind ?? null,
    choiceCount: config?.choiceCount ?? 4,
    challenge: state.challenge,
    listenKind: state.listenKind,
    includeDakuten: state.kanaTypes.some((t) => t !== "basic"),
    kanaTypes: [...state.kanaTypes],
    pool,
  };
}

export interface RoundSessionOptions {
  status: SessionStatus;
  /** override; defaults derived from state for completed rounds */
  endReason?: SessionEndReason;
  endedAt?: number;
}

/** Build a session record from a round-mode AppState snapshot. Returns null
 *  when the state does not describe a recordable round. */
export function buildRoundSession(
  state: AppState,
  options: RoundSessionOptions,
): GameSessionRecord | null {
  const mode = state.mode;
  if (
    (mode !== "speedrun" && mode !== "survival" && mode !== "flashcards") ||
    state.roundStartedAt === null ||
    state.questions.length === 0
  ) {
    return null;
  }
  const endedAt = options.endedAt ?? Date.now();
  const startedAt = state.roundStartedAt;
  const durationMs = Math.max(0, endedAt - startedAt);
  const endReason =
    options.endReason ??
    (options.status === "abandoned"
      ? "explicit_exit"
      : mode === "survival"
        ? survivalEndReason(state)
        : "completed");
  const feedback = buildFeedback(state, startedAt);
  const answeredCount = state.answeredCount;
  const accuracy = answeredCount > 0 ? state.correctCount / answeredCount : null;
  const config = state.roundConfig;

  return {
    sessionId: newSessionId(),
    status: options.status,
    endReason,
    gameMode: mode,
    deckId: roundDeckId(state),
    variant: roundVariant(state),
    config: {
      origin: config?.origin ?? (state.mode === "flashcards" ? "flashcards" : "deck"),
      pool: roundPoolDescriptor(state),
      questionKind: config?.questionKind ?? null,
      choiceCount: config?.choiceCount ?? null,
      includeDakuten: state.kanaTypes.some((t) => t !== "basic"),
      kanaTypes: [...state.kanaTypes],
      challenge: state.challenge,
      listenKind: state.mode === "survival" ? null : state.listenKind,
      selectedPack: state.selectedPack,
      packSize: state.packSize,
      roundConfig: config
        ? { ...config, poolIds: config.poolIds ? [...config.poolIds] : null }
        : null,
      survivalPrefs: state.mode === "survival" ? state.survivalPrefs : null,
      flashcardConfig: state.flashcardConfig,
    },
    result: roundResult(state, endReason),
    score: state.score,
    answeredCount,
    correctCount: state.correctCount,
    incorrectCount: answeredCount - state.correctCount,
    accuracy,
    bestCombo: state.bestCombo > 0 ? state.bestCombo : null,
    questionsTotal: state.questions.length,
    livesRemaining: mode === "survival" ? state.lives : null,
    durationMs,
    startedAt,
    endedAt,
    feedback,
    syncedAt: null,
    cloudSessionId: null,
    appVersion: null,
  };
}

/* ------------------------- Type the Romaji ------------------------- */

export interface TyperSessionInput {
  deckId: DeckId;
  kanaTypes: readonly string[];
  startedAt: number;
  endedAt: number;
  status: SessionStatus;
  endReason: SessionEndReason;
  totalSeconds: number;
  order: readonly TypeRomajiEntry[];
  answers: Record<string, string>;
}

/** Typer sessions record completion data only — wrong keystrokes are
 *  rejected by the engine and are never fabricated as mistakes (Decision B). */
export function buildTyperSession(input: TyperSessionInput): GameSessionRecord {
  const answeredIds: string[] = [];
  const unanswered: { id: string; glyph: string; canonical: string; hint?: string }[] = [];
  for (const entry of input.order) {
    if (input.answers[entry.id]) {
      answeredIds.push(entry.id);
    } else {
      unanswered.push({
        id: entry.id,
        glyph: entry.glyph,
        canonical: entry.canonical,
        ...(entry.hint ? { hint: entry.hint } : {}),
      });
    }
  }
  const answeredCount = answeredIds.length;
  return {
    sessionId: newSessionId(),
    status: input.status,
    endReason: input.endReason,
    gameMode: "typeRomaji",
    deckId: input.deckId,
    variant: "deck",
    config: {
      origin: "deck",
      pool: null,
      questionKind: null,
      choiceCount: null,
      includeDakuten: input.kanaTypes.some((t) => t !== "basic"),
      kanaTypes: [...input.kanaTypes],
      challenge: null,
      listenKind: null,
      selectedPack: null,
      packSize: null,
      roundConfig: null,
      survivalPrefs: null,
      flashcardConfig: null,
    },
    result: {
      kind: "typeRomaji",
      endReason: input.endReason,
      totalSeconds: input.totalSeconds,
      timeUsedSeconds: Math.max(0, Math.round((input.endedAt - input.startedAt) / 1000)),
      answeredIds,
      unanswered,
    },
    score: answeredCount,
    answeredCount,
    correctCount: answeredCount,
    incorrectCount: 0,
    accuracy: null, // binary completion data — no objective accuracy claim
    bestCombo: null,
    questionsTotal: input.order.length,
    livesRemaining: null,
    durationMs: Math.max(0, input.endedAt - input.startedAt),
    startedAt: input.startedAt,
    endedAt: input.endedAt,
    feedback: [],
    syncedAt: null,
    cloudSessionId: null,
    appVersion: null,
  };
}

/* ------------------------------------------------------------------ */
/* Local store — pekok-history-v1                                      */
/* ------------------------------------------------------------------ */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const GAME_MODES: readonly string[] = [
  "speedrun",
  "survival",
  "flashcards",
  "typeRomaji",
  "multiplayer",
];
const STATUSES: readonly string[] = ["completed", "abandoned"];
const END_REASONS: readonly string[] = [
  "completed",
  "target_reached",
  "out_of_lives",
  "pool_exhausted",
  "timed_out",
  "gave_up",
  "explicit_exit",
];
const FEEDBACK_KINDS: readonly string[] = ["incorrect_answer", "timeout", "self_grade_again"];

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function str(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function sanitizeFeedback(raw: unknown): SessionItemFeedback | null {
  if (!isRecord(raw)) return null;
  const id = str(raw.id);
  const kind = str(raw.kind);
  const itemId = str(raw.itemId);
  if (!id || !kind || !FEEDBACK_KINDS.includes(kind) || !itemId) return null;
  return {
    id,
    kind: kind as FeedbackKind,
    itemId,
    itemLabel: str(raw.itemLabel) ?? itemId,
    originDeckId: (str(raw.originDeckId) as DeckId | null) ?? undefined,
    questionKind: (str(raw.questionKind) as QuestionKind | null) ?? null,
    questionIndex: num(raw.questionIndex) ?? 0,
    chosen: str(raw.chosen),
    correctAnswer: str(raw.correctAnswer),
    responseMs: num(raw.responseMs),
    occurredAt: num(raw.occurredAt) ?? 0,
    snapshot: isRecord(raw.snapshot) ? (raw.snapshot as QuestionSnapshot) : {},
  };
}

function sanitizeSession(raw: unknown): GameSessionRecord | null {
  if (!isRecord(raw)) return null;
  const sessionId = str(raw.sessionId);
  const gameMode = str(raw.gameMode);
  const status = str(raw.status);
  const startedAt = num(raw.startedAt);
  if (
    !sessionId ||
    !gameMode ||
    !GAME_MODES.includes(gameMode) ||
    !status ||
    !STATUSES.includes(status) ||
    startedAt === null
  ) {
    return null;
  }
  const endReason = str(raw.endReason);
  const feedback = Array.isArray(raw.feedback)
    ? raw.feedback.map(sanitizeFeedback).filter((f): f is SessionItemFeedback => f !== null)
    : [];
  return {
    sessionId,
    status: status as SessionStatus,
    endReason:
      endReason && END_REASONS.includes(endReason) ? (endReason as SessionEndReason) : null,
    gameMode: gameMode as HistoryGameMode,
    deckId: (str(raw.deckId) as DeckId | "mixed" | null) ?? null,
    variant: str(raw.variant) ?? "deck",
    config: isRecord(raw.config)
      ? (raw.config as unknown as SessionConfigSnapshot)
      : ({} as SessionConfigSnapshot),
    result: isRecord(raw.result)
      ? (raw.result as SessionResult)
      : ({ kind: "quiz" } as SessionResult),
    score: num(raw.score),
    answeredCount: num(raw.answeredCount) ?? 0,
    correctCount: num(raw.correctCount) ?? 0,
    incorrectCount: num(raw.incorrectCount) ?? 0,
    accuracy: num(raw.accuracy),
    bestCombo: num(raw.bestCombo),
    questionsTotal: num(raw.questionsTotal),
    livesRemaining: num(raw.livesRemaining),
    durationMs: num(raw.durationMs),
    startedAt,
    endedAt: num(raw.endedAt),
    feedback,
    syncedAt: num(raw.syncedAt),
    cloudSessionId: str(raw.cloudSessionId),
    appVersion: str(raw.appVersion),
  };
}

export function defaultHistory(): HistoryBlob {
  return { version: HISTORY_VERSION, sessions: [] };
}

export function loadHistory(): GameSessionRecord[] {
  return readHistoryKey(currentHistoryKey());
}

/** Read + sanitize the session list stored under an explicit storage key.
 *  Used for guest→account migration (reads the guest key while the
 *  account store is already active). */
export function readHistoryKey(key: string): GameSessionRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || !Array.isArray(parsed.sessions)) return [];
    return parsed.sessions
      .map(sanitizeSession)
      .filter((s): s is GameSessionRecord => s !== null)
      .slice(0, MAX_HISTORY_SESSIONS);
  } catch {
    return [];
  }
}

function writeHistorySessions(sessions: GameSessionRecord[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      currentHistoryKey(),
      JSON.stringify({ version: HISTORY_VERSION, sessions } satisfies HistoryBlob),
    );
  } catch {
    // storage full or unavailable — history is best-effort, gameplay unaffected
  }
}

/** Append a session (newest first), deduped by sessionId, trimmed to caps.
 *  Feedback is embedded so trimming a session can never orphan records. */
export function appendSession(record: GameSessionRecord): void {
  const sessions = loadHistory().filter((s) => s.sessionId !== record.sessionId);
  sessions.unshift(record);
  let feedbackCount = 0;
  const trimmed: GameSessionRecord[] = [];
  for (const session of sessions) {
    if (trimmed.length >= MAX_HISTORY_SESSIONS) break;
    feedbackCount += session.feedback.length;
    if (feedbackCount > MAX_HISTORY_FEEDBACK) break;
    trimmed.push(session);
  }
  writeHistorySessions(trimmed);
}

/** Mark a local session as uploaded; preserves list order/caps. */
export function markSessionSynced(sessionId: string, cloudSessionId: string): void {
  const sessions = loadHistory().map((s) =>
    s.sessionId === sessionId ? { ...s, syncedAt: Date.now(), cloudSessionId } : s,
  );
  writeHistorySessions(sessions);
}

/** Merge cloud-fetched sessions into the local store (union by
 *  sessionId, newest first, caps applied). Local copies win on conflict —
 *  they carry the same data plus embedded feedback. */
export function mergeCloudSessions(incoming: readonly GameSessionRecord[]): void {
  const local = loadHistory();
  const byId = new Map(local.map((s) => [s.sessionId, s]));
  for (const session of incoming) {
    if (!byId.has(session.sessionId)) byId.set(session.sessionId, session);
  }
  const merged = [...byId.values()].sort((a, b) => b.startedAt - a.startedAt);
  writeHistorySessions(merged.slice(0, MAX_HISTORY_SESSIONS));
}

export function clearHistory(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(currentHistoryKey());
  } catch {
    // best-effort
  }
}

/* --------------------------- Aggregations --------------------------- */

export interface HistoryStats {
  sessions: number;
  completedSessions: number;
  abandonedSessions: number;
  totalDurationMs: number;
  answeredCount: number;
  correctCount: number;
  /** Σcorrect/Σanswered over sessions with objective answers (Decision J) */
  objectiveAccuracy: number | null;
}

export function computeStats(sessions: readonly GameSessionRecord[]): HistoryStats {
  let answered = 0;
  let correct = 0;
  let duration = 0;
  let completed = 0;
  let abandoned = 0;
  for (const s of sessions) {
    duration += s.durationMs ?? 0;
    if (s.status === "completed") completed += 1;
    else abandoned += 1;
    // typeRomaji correctCount mirrors answeredCount but is binary
    // completion data, not an objective score — exclude from accuracy.
    if (s.gameMode === "typeRomaji") continue;
    answered += s.answeredCount;
    correct += s.correctCount;
  }
  return {
    sessions: sessions.length,
    completedSessions: completed,
    abandonedSessions: abandoned,
    totalDurationMs: duration,
    answeredCount: answered,
    correctCount: correct,
    objectiveAccuracy: answered > 0 ? correct / answered : null,
  };
}

/** Consecutive-day streak ending today or yesterday (local timezone). */
export function computeStreak(
  sessions: readonly GameSessionRecord[],
  now: number = Date.now(),
): number {
  const days = new Set<number>();
  for (const s of sessions) {
    if (s.status !== "completed") continue;
    const d = new Date(s.startedAt);
    days.add(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000);
  }
  if (days.size === 0) return 0;
  const today = (() => {
    const d = new Date(now);
    return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000;
  })();
  let streak = 0;
  let cursor = days.has(today) ? today : today - 1;
  while (days.has(cursor)) {
    streak += 1;
    cursor -= 1;
  }
  return streak;
}

export interface AggregatedFeedback {
  itemId: string;
  itemLabel: string;
  originDeckId?: DeckId;
  count: number;
  kinds: Record<FeedbackKind, number>;
  lastOccurredAt: number;
  /** most recent correct answer seen for this item, when known */
  lastCorrectAnswer: string | null;
}

/** Aggregate feedback across sessions — powers the mistakes review. */
export function aggregateFeedback(sessions: readonly GameSessionRecord[]): AggregatedFeedback[] {
  const map = new Map<string, AggregatedFeedback>();
  const sorted = [...sessions].sort((a, b) => b.startedAt - a.startedAt);
  for (const session of sorted) {
    for (const fb of session.feedback) {
      const key = `${fb.originDeckId ?? ""}:${fb.itemId}`;
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
        existing.kinds[fb.kind] += 1;
        existing.lastOccurredAt = Math.max(existing.lastOccurredAt, fb.occurredAt);
      } else {
        map.set(key, {
          itemId: fb.itemId,
          itemLabel: fb.itemLabel,
          originDeckId: fb.originDeckId,
          count: 1,
          kinds: {
            incorrect_answer: fb.kind === "incorrect_answer" ? 1 : 0,
            timeout: fb.kind === "timeout" ? 1 : 0,
            self_grade_again: fb.kind === "self_grade_again" ? 1 : 0,
          },
          lastOccurredAt: fb.occurredAt,
          lastCorrectAnswer: fb.correctAnswer,
        });
      }
    }
  }
  return [...map.values()].sort((a, b) => b.count - a.count || b.lastOccurredAt - a.lastOccurredAt);
}
