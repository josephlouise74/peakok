import type { SupabaseClient } from "@supabase/supabase-js";
import {
  isMpDeckId,
  normalizeMpQuestions,
  type MpDeckId,
  type MpPublicQuestion,
} from "./mpQuestions";

/**
 * Typed client for the rooms-api Edge Function.
 * The Supabase client passed in determines identity: the main app client for
 * signed-in users, or a dedicated anonymous-auth client for guests.
 */

export interface MpRoomSettings {
  mode: "speedrun";
  deckId: MpDeckId;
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
  responseMs: number;
}

export interface MpReviewQuestion {
  index: number;
  prompt: string;
  itemLabel: string;
  options: string[];
  answerIndex: number | null;
  answerLabel: string | null;
  picks: MpReviewPick[];
}

export interface MpMatchInfo {
  id: string;
  status: string;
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

/* ------------------------------ normalization ---------------------------- */

/** Normalize snake_case API rows into the camelCase shapes the UI uses. */
export function normalizeRoom(raw: Record<string, unknown>): MpRoom {
  const settings = (raw.settings ?? {}) as Record<string, unknown>;
  return {
    id: String(raw.id),
    code: String(raw.code),
    name: String(raw.name),
    status: raw.status as MpRoom["status"],
    settings: {
      mode: "speedrun",
      deckId: isMpDeckId(settings.deckId) ? settings.deckId : "hiragana",
      questionCount: Number(settings.questionCount) || 20,
      maxPlayers: Number(settings.maxPlayers) || 4,
      requireReady: settings.requireReady === true,
    },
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
  const settings = (raw.settings ?? {}) as Record<string, unknown>;
  return {
    id: String(raw.id),
    status: String(raw.status),
    seed: raw.seed == null ? null : String(raw.seed),
    questionCount: Number(raw.questionCount) || 20,
    startedAt: String(raw.startedAt),
    endedAt: (raw.endedAt as string | null) ?? null,
    settings: {
      mode: "speedrun",
      deckId: isMpDeckId(settings.deckId) ? settings.deckId : "hiragana",
      questionCount: Number(settings.questionCount) || 20,
      maxPlayers: Number(settings.maxPlayers) || 4,
      requireReady: settings.requireReady === true,
    },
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
  const settings = (room.settings ?? {}) as Record<string, unknown>;
  return {
    room: {
      id: String(room.id),
      name: String(room.name ?? "Room"),
      code: String(room.code ?? ""),
      status: String(room.status ?? ""),
      createdAt: String(room.createdAt ?? ""),
      settings: {
        mode: "speedrun",
        deckId: isMpDeckId(settings.deckId) ? settings.deckId : "hiragana",
        questionCount: Number(settings.questionCount) || 20,
        maxPlayers: Number(settings.maxPlayers) || 4,
        requireReady: settings.requireReady === true,
      },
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
