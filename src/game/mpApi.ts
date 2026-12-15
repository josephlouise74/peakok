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
