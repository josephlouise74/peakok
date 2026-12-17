import type { SupabaseClient } from "@supabase/supabase-js";
import {
  isMpDeckId,
  isMpPlayMode,
  normalizeMpContent,
  normalizeMpQuestions,
  type MpContentConfig,
  type MpDeckId,
  type MpPlayMode,
  type MpPublicQuestion,
} from "./mpQuestions";

/**
 * Typed client for the rooms-api Edge Function.
 * The Supabase client passed in determines identity: the main app client for
 * signed-in users, or a dedicated anonymous-auth client for guests.
 */

export interface MpRoomSettings {
  mode: MpPlayMode;
  deckId: MpDeckId;
  /** kana/kanji sub-selection; absent = full deck pool */
  content?: MpContentConfig;
  questionCount: number;
  maxPlayers: number;
  /** opt-in: host can only start once every active member is ready */
  requireReady?: boolean;
}

export interface MpRoom {
  id: string;
  code: string;
  name: string;
  status: "waiting" | "starting" | "in_progress" | "completed" | "cancelled" | "expired";
  settings: MpRoomSettings;
  hasPasscode: boolean;
  hostUserId: string;
  seed: string | null;
  startsAt: string | null;
  createdAt: string;
  expiresAt: string;
}

export interface MpMember {
  id: string;
  displayName: string;
  role: "host" | "member";
  status: string;
  isReady: boolean;
  isSelf: boolean;
  joinedAt: string;
  lastSeenAt: string;
}

export interface MpMatchPlayer {
  id: string;
  match_id?: string;
  room_player_id?: string;
  user_id?: string;
  display_name?: string;
  displayName?: string;
  score: number;
  correct_count?: number;
  correctCount?: number;
  answered_count?: number;
  answeredCount?: number;
  duration_ms?: number | null;
  rank: number | null;
  status: string;
  finished_at?: string | null;
}

export interface MpReviewPick {
  name: string;
  optionIndex: number | null;
  optionLabel: string;
  isCorrect: boolean;
  /** true when this pick belongs to the caller (match_detail / room_state) */
  isSelf?: boolean;
  responseMs: number;
}

export interface MpReviewQuestion {
  index: number;
  prompt: string;
  itemLabel: string;
  options: string[];
  answerIndex: number | null;
  answerLabel: string | null;
  /** typed questions only: every accepted romaji reading (post-match reveal) */
  acceptedAnswers?: string[] | null;
  /** typed questions only: the "type the romaji" instruction shown in play */
  typePrompt?: string | null;
  picks: MpReviewPick[];
}

export interface MpMatchInfo {
  id: string;
  status: string;
  /** 1-based match number within the room. Present on match_detail; added to
   *  room_state/match_state payloads in v2 — absent until rooms-api redeploys. */
  matchIndex?: number | null;
  /** Null for server-driven matches — the generation seed is secret and the
   *  client renders `questions` instead. Only legacy matches expose a seed. */
  seed: string | null;
  questionCount: number;
  startedAt: string;
  endedAt: string | null;
  settings: MpRoomSettings;
  /** Server-sanitized question payloads (no answers). Null for legacy matches. */
  questions?: MpPublicQuestion[] | null;
  standings?: MpMatchPlayer[];
  me?: MpMatchPlayer | null;
  /** per-question review — only present on completed matches */
  review?: MpReviewQuestion[] | null;
}

export interface MpRoomState {
  room: MpRoom;
  member: MpMember;
  members: MpMember[];
  match: MpMatchInfo | null;
  serverTime: string;
}

export interface MpRoomPreview {
  name: string;
  status: string;
  hasPasscode: boolean;
  playerCount: number;
  maxPlayers: number;
  deckId: string | null;
  mode?: string;
  joinable: boolean;
}

/* --------------------------- match history ------------------------------- */

/** Caller's own row inside a historical match (from my_matches / room_history). */
export interface MpHistoryMe {
  rank: number | null;
  score: number;
  correctCount: number;
  answeredCount: number;
  durationMs: number | null;
  status: string;
}

/** One row of My Match History — list-safe (no questions/answers). */
export interface MpHistoryEntry {
  matchId: string;
  matchIndex: number;
  roomId: string;
  roomName: string;
  roomCode: string;
  roomStatus: string;
  status: string;
  startedAt: string;
  endedAt: string | null;
  questionCount: number;
  deckId: string | null;
  mode?: MpPlayMode | null;
  content?: MpContentConfig | null;
  playerCount: number;
  me: MpHistoryMe | null;
}

export interface MpMyMatchesResponse {
  matches: MpHistoryEntry[];
  nextBefore: string | null;
}

/** Per-match row inside a Room History archive (standings are rank-sorted). */
export interface MpRoomArchiveMatch {
  matchId: string;
  matchIndex: number;
  status: string;
  startedAt: string;
  endedAt: string | null;
  questionCount: number;
  deckId: string | null;
  mode?: MpPlayMode | null;
  content?: MpContentConfig | null;
  playerCount: number;
  me: MpHistoryMe | null;
  standings: MpMatchPlayer[];
}

export interface MpRoomArchive {
  room: {
    id: string;
    name: string;
    code: string;
    status: string;
    createdAt: string;
    settings: MpRoomSettings;
  };
  stats: {
    totalMatches: number;
    totalParticipants: number;
    lastMatchAt: string | null;
  };
  matches: MpRoomArchiveMatch[];
}

/** Full historical match detail — same shape as live match info plus
 *  matchIndex and the room it belongs to. */
export interface MpMatchDetail {
  match: MpMatchInfo & { matchIndex: number };
  room: { id: string; name: string; code: string; status: string } | null;
}

export class MpApiError extends Error {
  code: string;
  status: number;
  constructor(code: string, message: string, status: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export async function mpApi<T = unknown>(
  client: SupabaseClient,
  body: Record<string, unknown>,
): Promise<T> {
  const { data, error } = await client.functions.invoke("rooms-api", { body });
  if (error) {
    let code = "request_failed";
    let message = error.message;
    let status = 0;
    try {
      const ctx = (error as { context?: Response }).context;
      if (ctx) {
        status = ctx.status;
        const parsed = (await ctx.json()) as { error?: string; message?: string };
        code = parsed.error ?? code;
        message = parsed.message ?? message;
      }
    } catch {
      // keep defaults
    }
    throw new MpApiError(code, message, status);
  }
  return data as T;
}

/** Voluntary surrender — server-authoritative via rooms-api →
 *  surrender_mp_match RPC. Idempotent; preserves score/progress. */
export function surrenderMatch(client: SupabaseClient, matchId: string) {
  return mpApi<{ ok: boolean; surrendered?: boolean; player?: unknown; standings?: unknown }>(
    client,
    { action: "surrender_match", matchId },
  );
}

/* ------------------------------ normalization ---------------------------- */

/** Normalize a raw settings JSONB object into MpRoomSettings. Absent/invalid
 *  mode defaults to "speedrun"; content is sanitized to known ids/types. */
export function normalizeMpSettings(raw: unknown): MpRoomSettings {
  const settings = (raw ?? {}) as Record<string, unknown>;
  const content = normalizeMpContent(settings.content);
  return {
    mode: isMpPlayMode(settings.mode) ? settings.mode : "speedrun",
    deckId: isMpDeckId(settings.deckId) ? settings.deckId : "hiragana",
    ...(Object.keys(content).length > 0 ? { content } : {}),
    questionCount: Number(settings.questionCount) || 20,
    maxPlayers: Number(settings.maxPlayers) || 4,
    requireReady: settings.requireReady === true,
  };
}

/** Normalize snake_case API rows into the camelCase shapes the UI uses. */
export function normalizeRoom(raw: Record<string, unknown>): MpRoom {
  return {
    id: String(raw.id),
    code: String(raw.code),
    name: String(raw.name),
    status: raw.status as MpRoom["status"],
    settings: normalizeMpSettings(raw.settings),
    hasPasscode: raw.hasPasscode === true,
    hostUserId: String(raw.hostUserId),
    seed: (raw.seed as string | null) ?? null,
    startsAt: (raw.startsAt as string | null) ?? null,
    createdAt: String(raw.createdAt),
    expiresAt: String(raw.expiresAt),
  };
}

export function normalizeMember(raw: Record<string, unknown>): MpMember {
  return {
    id: String(raw.id),
    displayName: String(raw.displayName),
    role: raw.role as MpMember["role"],
    status: String(raw.status),
    isReady: raw.isReady === true,
    isSelf: raw.isSelf === true,
    joinedAt: String(raw.joinedAt),
    lastSeenAt: String(raw.lastSeenAt),
  };
}

export function normalizeMatchPlayer(raw: Record<string, unknown>): MpMatchPlayer {
  return {
    id: String(raw.id),
    match_id: raw.match_id as string | undefined,
    room_player_id: raw.room_player_id as string | undefined,
    display_name: (raw.display_name ?? raw.displayName) as string | undefined,
    displayName: (raw.display_name ?? raw.displayName) as string | undefined,
    score: Number(raw.score) || 0,
    correct_count: Number(raw.correct_count ?? raw.correctCount) || 0,
    answered_count: Number(raw.answered_count ?? raw.answeredCount) || 0,
    duration_ms: (raw.duration_ms ?? raw.durationMs ?? null) as number | null,
    rank: (raw.rank as number | null) ?? null,
    status: String(raw.status),
    finished_at: (raw.finished_at as string | null) ?? null,
  };
}

export function normalizeMatch(raw: Record<string, unknown>): MpMatchInfo {
  return {
    id: String(raw.id),
    status: String(raw.status),
    matchIndex:
      raw.matchIndex === null || raw.matchIndex === undefined
        ? null
        : Number(raw.matchIndex) || null,
    seed: raw.seed == null ? null : String(raw.seed),
    questionCount: Number(raw.questionCount) || 20,
    startedAt: String(raw.startedAt),
    endedAt: (raw.endedAt as string | null) ?? null,
    settings: normalizeMpSettings(raw.settings),
    questions: normalizeMpQuestions(raw.questions) ?? null,
    review: Array.isArray(raw.review) ? (raw.review as MpReviewQuestion[]) : null,
    standings: Array.isArray(raw.standings)
      ? (raw.standings as Record<string, unknown>[]).map(normalizeMatchPlayer)
      : undefined,
    me: raw.me ? normalizeMatchPlayer(raw.me as Record<string, unknown>) : null,
  };
}

function normalizeHistoryMe(raw: unknown): MpHistoryMe | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  return {
    rank: (r.rank as number | null) ?? null,
    score: Number(r.score) || 0,
    correctCount: Number(r.correctCount ?? r.correct_count) || 0,
    answeredCount: Number(r.answeredCount ?? r.answered_count) || 0,
    durationMs: (r.durationMs ?? r.duration_ms ?? null) as number | null,
    status: String(r.status ?? ""),
  };
}

export function normalizeHistoryEntry(raw: Record<string, unknown>): MpHistoryEntry {
  return {
    matchId: String(raw.matchId),
    matchIndex: Number(raw.matchIndex) || 1,
    roomId: String(raw.roomId),
    roomName: String(raw.roomName ?? "Room"),
    roomCode: String(raw.roomCode ?? ""),
    roomStatus: String(raw.roomStatus ?? ""),
    status: String(raw.status),
    startedAt: String(raw.startedAt),
    endedAt: (raw.endedAt as string | null) ?? null,
    questionCount: Number(raw.questionCount) || 0,
    deckId: (raw.deckId as string | null) ?? null,
    mode: isMpPlayMode(raw.mode) ? raw.mode : null,
    content:
      raw.content && typeof raw.content === "object" ? normalizeMpContent(raw.content) : null,
    playerCount: Number(raw.playerCount) || 0,
    me: normalizeHistoryMe(raw.me),
  };
}

export function normalizeMyMatches(raw: Record<string, unknown>): MpMyMatchesResponse {
  return {
    matches: Array.isArray(raw.matches)
      ? (raw.matches as Record<string, unknown>[]).map(normalizeHistoryEntry)
      : [],
    nextBefore: (raw.nextBefore as string | null) ?? null,
  };
}

export function normalizeRoomArchive(raw: Record<string, unknown>): MpRoomArchive {
  const room = (raw.room ?? {}) as Record<string, unknown>;
  const stats = (raw.stats ?? {}) as Record<string, unknown>;
  return {
    room: {
      id: String(room.id),
      name: String(room.name ?? "Room"),
      code: String(room.code ?? ""),
      status: String(room.status ?? ""),
      createdAt: String(room.createdAt ?? ""),
      settings: normalizeMpSettings(room.settings),
    },
    stats: {
      totalMatches: Number(stats.totalMatches) || 0,
      totalParticipants: Number(stats.totalParticipants) || 0,
      lastMatchAt: (stats.lastMatchAt as string | null) ?? null,
    },
    matches: Array.isArray(raw.matches)
      ? (raw.matches as Record<string, unknown>[]).map((m) => ({
          matchId: String(m.matchId),
          matchIndex: Number(m.matchIndex) || 1,
          status: String(m.status),
          startedAt: String(m.startedAt),
          endedAt: (m.endedAt as string | null) ?? null,
          questionCount: Number(m.questionCount) || 0,
          deckId: (m.deckId as string | null) ?? null,
          mode: isMpPlayMode(m.mode) ? m.mode : null,
          content:
            m.content && typeof m.content === "object" ? normalizeMpContent(m.content) : null,
          playerCount: Number(m.playerCount) || 0,
          me: normalizeHistoryMe(m.me),
          standings: Array.isArray(m.standings)
            ? (m.standings as Record<string, unknown>[]).map(normalizeMatchPlayer)
            : [],
        }))
      : [],
  };
}

export function normalizeMatchDetail(raw: Record<string, unknown>): MpMatchDetail {
  const match = normalizeMatch((raw.match ?? {}) as Record<string, unknown>);
  const rm = (raw.match ?? {}) as Record<string, unknown>;
  const room = raw.room as Record<string, unknown> | null;
  return {
    match: { ...match, matchIndex: Number(rm.matchIndex) || 1 },
    room: room
      ? {
          id: String(room.id),
          name: String(room.name ?? "Room"),
          code: String(room.code ?? ""),
          status: String(room.status ?? ""),
        }
      : null,
  };
}

/* --------------------- progress stats & mistakes -------------------------- */

/** Aggregate counters shared by the overall stats and per-deck breakdowns.
 *  Ratio fields are null when their denominator is zero — never fabricated. */
export interface MpStatsAggregate {
  matches: number;
  wins: number;
  podiums: number;
  winRate: number | null;
  avgScore: number | null;
  bestScore: number;
  avgRank: number | null;
  totalCorrect: number;
  totalAnswered: number;
  accuracy: number | null;
  questionsAvailable: number;
}

export interface MpStats extends MpStatsAggregate {
  roomsPlayed: number;
}

export interface MpDeckStats extends MpStatsAggregate {
  deckId: string;
}

export interface MpStatsTrendPoint {
  endedAt: string;
  score: number;
  rank: number | null;
  correct: number;
  answered: number;
  deckId: string;
}

export interface MpMyStatsResponse {
  stats: MpStats | null;
  byDeck: MpDeckStats[];
  trend: MpStatsTrendPoint[];
}

/** One grouped learning item the caller missed across completed matches.
 *  Self-contained: carries everything needed to build a practice question. */
export interface MpMistakeItem {
  key: string;
  deckId: string;
  itemId: string;
  itemLabel: string;
  kind: string | null;
  prompt: string;
  promptHint: string | null;
  speak: string | null;
  /** typed (Type Romaji) questions: instruction + accepted romaji set.
   *  When typeAccepted is non-empty the item practices as a typed question
   *  (answerIndex is -1 and options is empty). */
  typePrompt?: string | null;
  typeAccepted?: string[] | null;
  typeCanonical?: string | null;
  options: string[];
  /** canonical option index; -1 for typed questions */
  answerIndex: number;
  answerLabel: string | null;
  chosenLabel: string | null;
  /** typed questions: the player's most recent submitted text */
  chosenText?: string | null;
  missCount: number;
  lastMissedAt: string;
  lastMatchId: string;
  roomName: string;
  roomCode: string;
}

export interface MpMyMistakesResponse {
  mistakes: MpMistakeItem[];
  total: number;
}

function numOr(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function numOrNull(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function normalizeStatsAggregate(raw: Record<string, unknown>): MpStatsAggregate {
  return {
    matches: numOr(raw.matches),
    wins: numOr(raw.wins),
    podiums: numOr(raw.podiums),
    winRate: numOrNull(raw.winRate),
    avgScore: numOrNull(raw.avgScore),
    bestScore: numOr(raw.bestScore),
    avgRank: numOrNull(raw.avgRank),
    totalCorrect: numOr(raw.totalCorrect),
    totalAnswered: numOr(raw.totalAnswered),
    accuracy: numOrNull(raw.accuracy),
    questionsAvailable: numOr(raw.questionsAvailable),
  };
}

export function normalizeMyStats(raw: Record<string, unknown>): MpMyStatsResponse {
  const stats = raw.stats as Record<string, unknown> | null;
  return {
    stats: stats
      ? { ...normalizeStatsAggregate(stats), roomsPlayed: numOr(stats.roomsPlayed) }
      : null,
    byDeck: Array.isArray(raw.byDeck)
      ? (raw.byDeck as Record<string, unknown>[])
          .filter((d) => d && typeof d === "object")
          .map((d) => ({
            deckId: String(d.deckId ?? ""),
            ...normalizeStatsAggregate(d),
          }))
      : [],
    trend: Array.isArray(raw.trend)
      ? (raw.trend as Record<string, unknown>[])
          .filter((t) => t && typeof t === "object")
          .map((t) => ({
            endedAt: String(t.endedAt ?? ""),
            score: numOr(t.score),
            rank: numOrNull(t.rank),
            correct: numOr(t.correct),
            answered: numOr(t.answered),
            deckId: String(t.deckId ?? ""),
          }))
      : [],
  };
}

export function normalizeMyMistakes(raw: Record<string, unknown>): MpMyMistakesResponse {
  const strList = (v: unknown): string[] | null =>
    Array.isArray(v) && v.every((x) => typeof x === "string") && v.length > 0
      ? (v as string[])
      : null;
  return {
    mistakes: Array.isArray(raw.mistakes)
      ? (raw.mistakes as Record<string, unknown>[])
          .filter((m) => m && typeof m === "object" && Array.isArray(m.options))
          .map((m) => {
            const options = (m.options as unknown[]).map(String);
            const answerIndex = numOr(m.answerIndex, -1);
            const typeAccepted = strList(m.typeAccepted);
            // practiceable = valid MC answer OR a typed question with a
            // non-empty accepted set; anything else is dropped
            const practiceable =
              (answerIndex >= 0 && options.length > answerIndex) || typeAccepted !== null;
            return {
              key: String(m.key ?? ""),
              deckId: String(m.deckId ?? ""),
              itemId: String(m.itemId ?? ""),
              itemLabel: String(m.itemLabel ?? m.itemId ?? ""),
              kind: (m.kind as string | null) ?? null,
              prompt: String(m.prompt ?? ""),
              promptHint: (m.promptHint as string | null) ?? null,
              speak: (m.speak as string | null) ?? null,
              typePrompt: (m.typePrompt as string | null) ?? null,
              typeAccepted,
              typeCanonical: (m.typeCanonical as string | null) ?? null,
              options,
              answerIndex,
              answerLabel: (m.answerLabel as string | null) ?? null,
              chosenLabel: (m.chosenLabel as string | null) ?? null,
              chosenText: (m.chosenText as string | null) ?? null,
              missCount: numOr(m.missCount, 1),
              lastMissedAt: String(m.lastMissedAt ?? ""),
              lastMatchId: String(m.lastMatchId ?? ""),
              roomName: String(m.roomName ?? "Room"),
              roomCode: String(m.roomCode ?? ""),
              practiceable,
            };
          })
          .filter((m) => m.practiceable)
      : [],
    total: numOr(raw.total),
  };
}
