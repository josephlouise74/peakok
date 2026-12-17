// rooms-api — backend for Osup Nihongo multiplayer rooms.
//
// Authorization model: every request carries the caller's Supabase JWT
// (Google account OR anonymous multiplayer identity). The function re-verifies
// the JWT via auth.getUser() and checks room membership server-side; the
// service-role key never leaves the function. All room/match writes go through
// this function — clients have no table grants (RLS enabled, no policies).
//
// Live events (lobby changes, match start, standings, results) are broadcast
// by clients on the private Realtime channel `room:<uuid>`; durable truth is
// always read back through this function. Private-channel joins are authorized
// by realtime.messages RLS → public.is_room_channel_member().
//
// See docs/MULTIPLAYER_TECHNICAL_ARCHITECTURE.md and
// docs/MULTIPLAYER_DATA_MODEL_AND_SECURITY.md.

import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";
// Generated bundle of src/game/mpQuestions.ts (+ decks data) — lets the
// server rebuild the canonical question sequence and validate answers
// without trusting the client. Regenerate: npx esbuild src/game/mpQuestions.ts
//   --bundle --format=esm --platform=neutral \
//   --outfile=supabase/functions/rooms-api/mp-engine.js
import {
  buildMpQuestions,
  buildMpTypeQuestions,
  isMpDeckId,
  isMpPlayMode,
  mpDeckSupportsTypeRomaji,
  mpPoolSize,
  mpTypeRomajiPoolSize,
  normalizeMpContent,
  resolveMpQuestionCount,
} from "./mp-engine.js";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O/1/I/L
const ROOM_CODE_LENGTH = 8;
const MAX_PLAYERS = 8;
const MIN_PLAYERS = 2;
const MAX_NAME = 40;
const MAX_DISPLAY_NAME = 20;
const PASSCODE_MIN = 4;
const PASSCODE_MAX = 8;
const ROOM_IDLE_MS = 2 * 60 * 60 * 1000; // waiting/starting expiry
const MATCH_HARD_CAP_MS = 30 * 60 * 1000; // in_progress safety cap
const DISCONNECT_GRACE_MS = 120 * 1000; // C11
const PASSCODE_MAX_FAILS = 5;
const PASSCODE_LOCK_MS = 10 * 60 * 1000;
const MAX_RESPONSE_MS = 120_000;
const MIN_SCORE_MS = 250; // scoring floor — see submit_answer comment

const ALLOWED_QUESTION_COUNTS = new Set([10, 20]);

const ACTIONS = new Set([
  "create_room",
  "preview_room",
  "join_room",
  "room_state",
  "leave_room",
  "set_ready",
  "heartbeat",
  "update_settings",
  "start_match",
  "submit_answer",
  "finish_match",
  "surrender_match",
  "end_match",
  "match_state",
  "rematch",
  "my_matches",
  "room_history",
  "match_detail",
  "my_stats",
  "my_mistakes",
]);

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

function isUuid(v: unknown): v is string {
  return typeof v === "string" && UUID_RE.test(v);
}

function err(code: string, message: string, status = 400, extra?: unknown) {
  return json({ error: code, message, ...(extra ? { detail: extra } : {}) }, status);
}

function sanitizeName(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const cleaned = v
    .replace(/[\u0000-\u001f<>]/g, "")
    .trim()
    .slice(0, max);
  return cleaned.length > 0 ? cleaned : null;
}

function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  return (fwd?.split(",")[0] ?? "unknown").trim().slice(0, 64);
}

async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function randomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(ROOM_CODE_LENGTH));
  return [...bytes].map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
}

function randomSeed(): string {
  return crypto.randomUUID().replace(/-/g, "");
}

/* ------------------------------ rate limits ------------------------------ */

async function rateLimit(
  db: SupabaseClient,
  bucket: string,
  max: number,
  windowMs: number,
): Promise<boolean> {
  const now = Date.now();
  const windowStart = new Date(now - (now % windowMs));
  const { data: row } = await db
    .from("multiplayer_rate_limits")
    .select("count, window_started_at")
    .eq("bucket", bucket)
    .maybeSingle();
  if (!row || new Date(row.window_started_at).getTime() < windowStart.getTime()) {
    await db.from("multiplayer_rate_limits").upsert({
      bucket,
      window_started_at: windowStart.toISOString(),
      count: 1,
    });
    return true;
  }
  if (row.count >= max) return false;
  await db
    .from("multiplayer_rate_limits")
    .update({ count: row.count + 1 })
    .eq("bucket", bucket);
  return true;
}

/* ------------------------------ shared helpers --------------------------- */

interface Caller {
  userId: string;
  isAnonymous: boolean;
  /** caller's access token — reused for private-channel broadcast auth so
   *  server-emitted events pass the same realtime.messages RLS checks as a
   *  client-side channel.send() would. */
  token: string;
}

async function authenticate(req: Request, db: SupabaseClient): Promise<Caller | Response> {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return err("unauthorized", "Missing access token", 401);
  // Fast path: verify the JWT locally against the project JWKS — signature,
  // expiry, issuer and audience are all checked without a GoTrue round trip.
  // `sub` and `is_anonymous` are top-level claims (verified on this project).
  // Falls back to auth.getUser() for legacy HS256 projects without JWKS.
  const { data: claims, error: cErr } = await db.auth.getClaims(token);
  const c = claims?.claims as Record<string, unknown> | undefined;
  if (!cErr && c?.sub) {
    return {
      userId: String(c.sub),
      isAnonymous: c.is_anonymous === true,
      token,
    };
  }
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) return err("unauthorized", "Invalid or expired session", 401);
  return {
    userId: data.user.id,
    isAnonymous: data.user.is_anonymous === true,
    token,
  };
}

interface RoomRow {
  id: string;
  code: string;
  name: string;
  passcode_hash: string | null;
  passcode_salt: string | null;
  host_user_id: string;
  status: string;
  settings: Record<string, unknown>;
  seed: string | null;
  starts_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  expires_at: string;
  failed_passcode_attempts: number;
  passcode_locked_until: string | null;
}

interface MemberRow {
  id: string;
  room_id: string;
  user_id: string;
  display_name: string;
  role: string;
  status: string;
  is_ready: boolean;
  joined_at: string;
  last_seen_at: string;
}

function publicMember(m: MemberRow, selfId: string) {
  return {
    id: m.id,
    displayName: m.display_name,
    role: m.role,
    status: m.status,
    isReady: m.is_ready,
    isSelf: m.user_id === selfId,
    joinedAt: m.joined_at,
    lastSeenAt: m.last_seen_at,
  };
}

function publicRoom(r: RoomRow) {
  return {
    id: r.id,
    code: r.code,
    name: r.name,
    status: r.status,
    settings: r.settings,
    hasPasscode: r.passcode_hash !== null,
    hostUserId: r.host_user_id,
    seed: r.seed,
    startsAt: r.starts_at,
    createdAt: r.created_at,
    expiresAt: r.expires_at,
  };
}

async function getRoom(db: SupabaseClient, roomId: string): Promise<RoomRow | null> {
  const { data } = await db.from("multiplayer_rooms").select("*").eq("id", roomId).maybeSingle();
  return (data as RoomRow | null) ?? null;
}

async function getRoomByCode(db: SupabaseClient, code: string): Promise<RoomRow | null> {
  const { data } = await db
    .from("multiplayer_rooms")
    .select("*")
    .eq("code", code.trim().toUpperCase())
    .maybeSingle();
  return (data as RoomRow | null) ?? null;
}

async function getMember(db: SupabaseClient, roomId: string, userId: string) {
  const { data } = await db
    .from("multiplayer_room_players")
    .select("*")
    .eq("room_id", roomId)
    .eq("user_id", userId)
    .neq("status", "left")
    .maybeSingle();
  return (data as MemberRow | null) ?? null;
}

async function listMembers(db: SupabaseClient, roomId: string): Promise<MemberRow[]> {
  const { data } = await db
    .from("multiplayer_room_players")
    .select("*")
    .eq("room_id", roomId)
    .neq("status", "left")
    .order("joined_at", { ascending: true });
  return (data as MemberRow[] | null) ?? [];
}

async function activeMembers(db: SupabaseClient, roomId: string): Promise<MemberRow[]> {
  const members = await listMembers(db, roomId);
  const now = Date.now();
  return members.filter(
    (m) =>
      m.status !== "forfeited" &&
      !(
        m.status === "disconnected" &&
        now - new Date(m.last_seen_at).getTime() > DISCONNECT_GRACE_MS
      ),
  );
}

function effectiveStatus(m: MemberRow): string {
  if (
    (m.status === "joined" || m.status === "ready" || m.status === "active") &&
    Date.now() - new Date(m.last_seen_at).getTime() > DISCONNECT_GRACE_MS
  ) {
    return "disconnected";
  }
  return m.status;
}

/* --------------------------- expiry & host sweep -------------------------- */

async function sweepRoom(db: SupabaseClient, room: RoomRow): Promise<RoomRow> {
  const now = Date.now();
  let current = room;

  // lazy expiry
  if (
    (current.status === "waiting" || current.status === "starting") &&
    now > new Date(current.expires_at).getTime()
  ) {
    await db
      .from("multiplayer_rooms")
      .update({ status: "expired", updated_at: new Date().toISOString() })
      .eq("id", current.id);
    current = { ...current, status: "expired" };
    return current;
  }

  // in_progress hard cap → complete with whatever results exist
  if (current.status === "in_progress" && current.starts_at) {
    const match = await latestMatch(db, current.id);
    if (match && now - new Date(match.started_at).getTime() > MATCH_HARD_CAP_MS) {
      await finalizeMatch(db, match.id);
      current = { ...current, status: "completed" };
      return current;
    }
  }

  // host departure: host stale past grace → promote earliest active member
  if (
    current.status === "waiting" ||
    current.status === "starting" ||
    current.status === "in_progress"
  ) {
    const hostMember = await getMemberByUserId(db, current.id, current.host_user_id);
    const hostGone =
      !hostMember ||
      hostMember.status === "left" ||
      (hostMember.status !== "forfeited" &&
        now - new Date(hostMember.last_seen_at).getTime() > DISCONNECT_GRACE_MS);
    if (hostGone) {
      const members = await listMembers(db, current.id);
      const successor = members
        .filter(
          (m) =>
            m.user_id !== current.host_user_id && m.status !== "left" && m.status !== "forfeited",
        )
        .sort((a, b) => new Date(a.joined_at).getTime() - new Date(b.joined_at).getTime())[0];
      if (successor) {
        await db
          .from("multiplayer_room_players")
          .update({ role: "member" })
          .eq("room_id", current.id)
          .neq("id", successor.id);
        await db.from("multiplayer_room_players").update({ role: "host" }).eq("id", successor.id);
        await db
          .from("multiplayer_rooms")
          .update({ host_user_id: successor.user_id, updated_at: new Date().toISOString() })
          .eq("id", current.id);
        current = { ...current, host_user_id: successor.user_id };
      } else if (current.status !== "in_progress") {
        await db
          .from("multiplayer_rooms")
          .update({ status: "cancelled", updated_at: new Date().toISOString() })
          .eq("id", current.id);
        current = { ...current, status: "cancelled" };
        return current;
      }
    }
  }
  return current;
}

async function getMemberByUserId(db: SupabaseClient, roomId: string, userId: string) {
  const { data } = await db
    .from("multiplayer_room_players")
    .select("*")
    .eq("room_id", roomId)
    .eq("user_id", userId)
    .neq("status", "left")
    .maybeSingle();
  return (data as MemberRow | null) ?? null;
}

interface MatchRow {
  id: string;
  room_id?: string;
  match_index?: number;
  status: string;
  seed: string;
  question_count: number;
  started_at: string;
  ended_at: string | null;
  settings_snapshot: Record<string, unknown>;
  answer_key?: AnswerKeyEntry[] | null;
  questions?: unknown;
}

interface AnswerKeyEntry {
  /** canonical option index of the correct answer (multiple-choice only) */
  i?: number;
  /** display label of the correct answer (revealed after submission) */
  label: string;
  /** acceptable alternates (e.g. romaji variants) — informational for
   *  multiple-choice; the authoritative accepted set for type questions */
  accepted?: string[] | null;
  /** number of options on this question (0 for type questions) */
  options: number;
  /** "type" marks a typeRomaji question — validated via `accepted` romaji
   *  list instead of an option index */
  t?: string;
}

async function latestMatch(db: SupabaseClient, roomId: string) {
  const { data } = await db
    .from("multiplayer_matches")
    .select("*")
    .eq("room_id", roomId)
    .order("match_index", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data as MatchRow | null) ?? null;
}

/** Strip a generated question down to what clients may see: prompt, hint,
 *  speak, options, and display metadata — never answerIndex/answerLabel/
 *  accepted/revealKana/freeTextAccepted. */
function publicQuestion(q: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {
    itemId: q.itemId,
    prompt: q.prompt,
    options: Array.isArray(q.options) ? [...(q.options as unknown[])] : [],
    itemLabel: q.itemLabel,
  };
  for (const k of [
    "promptHint",
    "speak",
    "kind",
    "listen",
    "originDeckId",
    "typePrompt",
  ] as const) {
    if (q[k] !== undefined && q[k] !== null) out[k] = q[k];
  }
  return out;
}

/** Rebuild the canonical answer key for a match. Returns null when the
 *  engine cannot reproduce the sequence (defensive — should not happen). */
function matchAnswerKey(match: MatchRow): AnswerKeyEntry[] | null {
  if (Array.isArray(match.answer_key) && match.answer_key.length > 0) {
    return match.answer_key;
  }
  try {
    const settings = (match.settings_snapshot ?? {}) as Record<string, unknown>;
    const deckId = String(settings.deckId ?? "hiragana");
    if (!isMpDeckId(deckId)) return null;
    const mode = isMpPlayMode(settings.mode) ? settings.mode : "speedrun";
    const content = normalizeMpContent(settings.content);
    const questions =
      mode === "typeRomaji" && mpDeckSupportsTypeRomaji(deckId)
        ? buildMpTypeQuestions(deckId, match.seed, match.question_count, content)
        : buildMpQuestions(deckId, match.seed, match.question_count, content);
    if (questions.length !== match.question_count) return null;
    return questions.map((q) =>
      mode === "typeRomaji" && q.freeTextAccepted && q.freeTextAccepted.length > 0
        ? {
            t: "type",
            label: q.answerLabel,
            accepted: [...q.freeTextAccepted],
            options: 0,
          }
        : {
            i: q.answerIndex,
            label: q.answerLabel,
            accepted: q.accepted ? [...q.accepted] : null,
            options: q.options.length,
          },
    );
  } catch {
    return null;
  }
}

/* ------------------------------- matches --------------------------------- */

/** Display name precedence: explicit arg → user_profiles → auth metadata →
 *  email prefix → generated guest name. Never fails. */
async function resolveDisplayName(
  db: SupabaseClient,
  caller: Caller,
  override?: unknown,
): Promise<string> {
  const explicit = sanitizeName(override, MAX_DISPLAY_NAME);
  if (explicit) return explicit;
  const { data: profile } = await db
    .from("user_profiles")
    .select("display_name")
    .eq("user_id", caller.userId)
    .maybeSingle();
  const { data: authUser } = await db.auth.admin.getUserById(caller.userId);
  const meta = (authUser?.user?.user_metadata ?? {}) as Record<string, unknown>;
  const fallback =
    (typeof meta.full_name === "string" && meta.full_name) ||
    (typeof meta.name === "string" && meta.name) ||
    (authUser?.user?.email ? authUser.user.email.split("@")[0] : null) ||
    (caller.isAnonymous ? `Guest-${caller.userId.slice(0, 4)}` : "Player");
  return sanitizeName(profile?.display_name || fallback, MAX_DISPLAY_NAME) ?? "Player";
}

function speedrunPoints(responseMs: number): number {
  const bonus = Math.max(0, Math.round(50 * (1 - responseMs / 8000)));
  return 100 + bonus;
}

/* ------------------------- server → client broadcast ---------------------- */
// Live events are normally client-broadcast, but answer/match events are
// emitted here AFTER the authoritative DB commit so peers update from the
// server, not from the submitter's browser. Payloads must stay sanitized —
// never include answer keys, passcodes, or PII.

interface PublicStanding {
  id: string;
  room_player_id?: string;
  user_id?: string;
  display_name?: string;
  score?: number;
  correct_count?: number;
  answered_count?: number;
  duration_ms?: number | null;
  rank?: number | null;
  status?: string;
  finished_at?: string | null;
}

function publicStandings(players: Record<string, unknown>[]): PublicStanding[] {
  return players.map((p) => ({
    id: String(p.id),
    room_player_id: p.room_player_id as string | undefined,
    user_id: p.user_id as string | undefined,
    display_name: p.display_name as string | undefined,
    score: Number(p.score) || 0,
    correct_count: Number(p.correct_count) || 0,
    answered_count: Number(p.answered_count) || 0,
    duration_ms: (p.duration_ms as number | null) ?? null,
    rank: (p.rank as number | null) ?? null,
    status: p.status as string | undefined,
    finished_at: (p.finished_at as string | null) ?? null,
  }));
}

async function broadcastRoom(roomId: string, event: string, payload: unknown, callerToken: string) {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!supabaseUrl || !anonKey) return;
  try {
    // private:true + the CALLER's JWT: the realtime server authorizes the
    // broadcast against realtime.messages RLS exactly like a client send —
    // room members may broadcast to their own room topic. The service-role
    // key does NOT pass this check on private channels.
    await fetch(`${supabaseUrl}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        apikey: anonKey,
        authorization: `Bearer ${callerToken}`,
      },
      body: JSON.stringify({
        messages: [{ topic: roomId, event, payload, private: true }],
      }),
    });
  } catch {
    // best-effort — the 10s room_state poll remains the reconciliation path
  }
}

/** Fire-and-forget broadcast: never delays the action's response. Falls back
 *  to awaiting when the Edge runtime doesn't expose waitUntil. */
function scheduleBroadcast(roomId: string, event: string, payload: unknown, callerToken: string) {
  const rt = (globalThis as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } }).EdgeRuntime;
  const p = broadcastRoom(roomId, event, payload, callerToken);
  if (rt?.waitUntil) rt.waitUntil(p);
  else void p;
}

async function standings(db: SupabaseClient, matchId: string) {
  const { data } = await db
    .from("multiplayer_match_players")
    .select(
      "id, room_player_id, user_id, display_name, score, correct_count, answered_count, duration_ms, rank, status, finished_at",
    )
    .eq("match_id", matchId)
    .order("score", { ascending: false });
  return data ?? [];
}

async function finalizeMatch(db: SupabaseClient, matchId: string, callerToken?: string) {
  const { data: match } = await db
    .from("multiplayer_matches")
    .select("*")
    .eq("id", matchId)
    .maybeSingle();
  if (!match || match.status !== "in_progress") return;

  const endedAt = new Date().toISOString();

  // pass 1: atomically forfeit every still-active row. Set-based so a row
  // that finished or surrendered concurrently keeps its committed terminal
  // status — a stale per-row read can never resurrect or mislabel it. Row
  // locks serialize this against the FOR UPDATE-guarded answer/surrender RPCs.
  await db
    .from("multiplayer_match_players")
    .update({ status: "forfeited" })
    .eq("match_id", matchId)
    .eq("status", "active");

  // pass 2: fresh read — after pass 1 no 'active' rows remain and all
  // statuses are terminal/stable, so this snapshot cannot go stale.
  const { data: players } = await db
    .from("multiplayer_match_players")
    .select("*")
    .eq("match_id", matchId);

  // v2 ranking: official placements go to finishers only (status='finished',
  // i.e. answered every question). Surrendered/forfeited players keep
  // rank=null — they appear in results as Did Not Finish, never as winners
  // or podium finishers. Tie-break unchanged: score desc, earlier finish,
  // then name.
  const finishers = [...(players ?? [])]
    .filter((p) => p.status === "finished")
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const fa = a.finished_at ? new Date(a.finished_at).getTime() : Number.MAX_SAFE_INTEGER;
      const fb = b.finished_at ? new Date(b.finished_at).getTime() : Number.MAX_SAFE_INTEGER;
      if (fa !== fb) return fa - fb;
      return a.display_name.localeCompare(b.display_name);
    });
  const rankById = new Map(finishers.map((p, i) => [String(p.id), i + 1]));

  // broadcast/readback ordering stays score-based so live standings keep
  // their familiar shape; rank is now null for non-finishers.
  const sorted = [...(players ?? [])].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const fa = a.finished_at ? new Date(a.finished_at).getTime() : Number.MAX_SAFE_INTEGER;
    const fb = b.finished_at ? new Date(b.finished_at).getTime() : Number.MAX_SAFE_INTEGER;
    if (fa !== fb) return fa - fb;
    return a.display_name.localeCompare(b.display_name);
  });

  for (const p of players ?? []) {
    const rank = rankById.get(String(p.id)) ?? null;
    const duration = p.finished_at
      ? Math.max(0, new Date(p.finished_at).getTime() - new Date(match.started_at).getTime())
      : null;
    await db
      .from("multiplayer_match_players")
      .update({
        rank,
        status: p.status === "active" ? "forfeited" : p.status,
        duration_ms: duration ?? p.duration_ms,
      })
      .eq("id", p.id);

    // write solo-style history row for non-anonymous players — DNF players
    // keep their row (learning history) but with rank=null.
    if (p.status !== "forfeited" || p.answered_count > 0) {
      const { data: authUser } = await db.auth.admin.getUserById(p.user_id);
      const anonymous = authUser?.user?.is_anonymous === true;
      if (!anonymous) {
        const settings = (match.settings_snapshot ?? {}) as Record<string, unknown>;
        await db.from("game_sessions").upsert(
          {
            user_id: p.user_id,
            client_session_id: p.id, // match_player id — unique per player per match
            game_mode: "multiplayer",
            deck_id: (settings.deckId as string) ?? null,
            variant: "multiplayer",
            status: "completed",
            config: {
              ...settings,
              roomId: match.room_id,
              matchId: match.id,
              seed: match.seed,
              rank,
            },
            result: { kind: "multiplayer", rank, matchId: match.id },
            score: p.score,
            answered_count: p.answered_count,
            correct_count: p.correct_count,
            questions_total: match.question_count,
            duration_ms: duration ?? p.duration_ms,
            started_at: match.started_at,
            ended_at: endedAt,
          },
          { onConflict: "user_id,client_session_id" },
        );
      }
    }
  }

  await db
    .from("multiplayer_matches")
    .update({ status: "completed", ended_at: endedAt })
    .eq("id", matchId);
  await db
    .from("multiplayer_rooms")
    .update({ status: "completed", updated_at: endedAt })
    .eq("id", match.room_id);

  // server-authoritative match_end — peers get final standings + endedAt
  // without waiting for the 10s poll or a client-side broadcast. Skipped
  // for tokenless paths (lazy expiry sweep) — poll reconciles those.
  if (callerToken) {
    scheduleBroadcast(
      match.room_id,
      "match_end",
      {
        standings: publicStandings(sorted as unknown as Record<string, unknown>[]),
        match: { id: matchId, status: "completed", endedAt },
        t: endedAt,
      },
      callerToken,
    );
  }
}

/* --------------------------------- actions ------------------------------- */

/** Effective question count for a mode/deck/content combo: requested count
 *  clamped to the deck max AND the configured pool — pools are never padded
 *  with duplicates. Type Romaji uses its own pool size because entries with
 *  empty accepted-answer sets are excluded from that mode. */
function mpEffectiveCount(
  mode: string,
  deckId: string,
  content: Record<string, unknown>,
  requested?: number,
): number {
  if (!isMpDeckId(deckId)) return 0;
  const cfg = normalizeMpContent(content);
  const pool = mode === "typeRomaji" ? mpTypeRomajiPoolSize(deckId, cfg) : mpPoolSize(deckId, cfg);
  return Math.min(resolveMpQuestionCount(deckId, requested), pool);
}

/** Validate a full room-settings candidate (used for create, and for
 *  update_settings after merging the host's patch over stored settings).
 *  Returns the sanitized settings JSONB or a user-facing error. Mode/content
 *  combinations that cannot produce questions are rejected here so bad
 *  configs never reach start_match. */
function validateRoomSettings(
  input: Record<string, unknown>,
): { ok: true; settings: Record<string, unknown> } | { ok: false; code: string; message: string } {
  const rawDeck = typeof input.deckId === "string" ? input.deckId : "hiragana";
  if (!isMpDeckId(rawDeck)) return { ok: false, code: "invalid_deck", message: "Unsupported deck" };
  const deckId = rawDeck;

  const rawMode = input.mode === undefined || input.mode === null ? "speedrun" : input.mode;
  if (!isMpPlayMode(rawMode)) {
    return { ok: false, code: "invalid_mode", message: "Unsupported game mode" };
  }
  const mode = rawMode;
  if (mode === "typeRomaji" && !mpDeckSupportsTypeRomaji(deckId)) {
    return {
      ok: false,
      code: "invalid_mode",
      message: "Type Romaji is not available for this deck",
    };
  }

  // content: reject explicit empty selections; normalize everything else.
  const rawContent = input.content;
  if (rawContent !== undefined && rawContent !== null && typeof rawContent !== "object") {
    return { ok: false, code: "invalid_content", message: "Invalid content selection" };
  }
  const c = (rawContent ?? {}) as Record<string, unknown>;
  if (Array.isArray(c.kanaTypes) && c.kanaTypes.length === 0) {
    return {
      ok: false,
      code: "invalid_content",
      message: "Select at least one kana category",
    };
  }
  if (Array.isArray(c.kanjiIds) && c.kanjiIds.length === 0) {
    return { ok: false, code: "invalid_content", message: "Select at least one kanji" };
  }
  if (Array.isArray(c.kanaRows) && c.kanaRows.length === 0) {
    return {
      ok: false,
      code: "invalid_content",
      message: "Select at least one kana row",
    };
  }
  const normalized = normalizeMpContent(rawContent);
  // keep only the fields that apply to this deck; a non-empty raw selection
  // that normalizes to nothing means every value was invalid → reject.
  const content: Record<string, unknown> = {};
  if (deckId === "hiragana" || deckId === "katakana") {
    if (Array.isArray(c.kanaTypes) && c.kanaTypes.length > 0 && !normalized.kanaTypes) {
      return {
        ok: false,
        code: "invalid_content",
        message: "No valid kana categories selected",
      };
    }
    if (normalized.kanaTypes) content.kanaTypes = [...normalized.kanaTypes];
    if (Array.isArray(c.kanaRows) && c.kanaRows.length > 0 && !normalized.kanaRows) {
      return {
        ok: false,
        code: "invalid_content",
        message: "No valid kana rows selected",
      };
    }
    if (normalized.kanaRows) content.kanaRows = [...normalized.kanaRows];
  } else if (deckId === "kanji-n5") {
    if (Array.isArray(c.kanjiIds) && c.kanjiIds.length > 0 && !normalized.kanjiIds) {
      return {
        ok: false,
        code: "invalid_content",
        message: "No valid kanji selected",
      };
    }
    if (normalized.kanjiIds) content.kanjiIds = [...normalized.kanjiIds];
  }

  // the configured pool must be able to produce at least one question
  const requestedForPool = ALLOWED_QUESTION_COUNTS.has(Number(input.questionCount))
    ? Number(input.questionCount)
    : undefined;
  const effective = mpEffectiveCount(mode, deckId, content, requestedForPool);
  if (effective < 1) {
    return {
      ok: false,
      code: "invalid_content",
      message: "Selected content has no questions",
    };
  }

  const requestedCount = Number(input.questionCount);
  const questionCount = resolveMpQuestionCount(
    deckId,
    ALLOWED_QUESTION_COUNTS.has(requestedCount) ? requestedCount : undefined,
  );

  const settings: Record<string, unknown> = {
    mode,
    deckId,
    questionCount,
  };
  if (Object.keys(content).length > 0) settings.content = content;
  if (typeof input.maxPlayers === "number") {
    settings.maxPlayers = Math.min(
      MAX_PLAYERS,
      Math.max(MIN_PLAYERS, Math.trunc(input.maxPlayers)),
    );
  }
  if (typeof input.requireReady === "boolean") settings.requireReady = input.requireReady;
  return { ok: true, settings };
}

async function handleCreateRoom(db: SupabaseClient, caller: Caller, body: Record<string, unknown>) {
  if (!(await rateLimit(db, `create:${caller.userId}`, 10, 24 * 60 * 60 * 1000))) {
    return err("rate_limited", "Too many rooms created — try again later", 429);
  }
  const name = sanitizeName(body.name, MAX_NAME);
  if (!name) return err("invalid_name", "Room name is required (max 40 chars)");

  const parsed = validateRoomSettings(body);
  if (!parsed.ok) return err(parsed.code, parsed.message);

  let passcodeHash: string | null = null;
  let passcodeSalt: string | null = null;
  if (typeof body.passcode === "string" && body.passcode.length > 0) {
    const pc = body.passcode;
    if (pc.length < PASSCODE_MIN || pc.length > PASSCODE_MAX || !/^[0-9A-Za-z]+$/.test(pc)) {
      return err(
        "invalid_passcode",
        `Passcode must be ${PASSCODE_MIN}-${PASSCODE_MAX} letters/digits`,
      );
    }
    passcodeSalt = crypto.randomUUID();
    passcodeHash = await sha256Hex(`${passcodeSalt}:${pc}`);
  }

  const displayName = await resolveDisplayName(db, caller, body.displayName);

  // room code with collision retry
  let room: RoomRow | null = null;
  for (let attempt = 0; attempt < 5 && !room; attempt++) {
    const code = randomCode();
    const expiresAt = new Date(Date.now() + ROOM_IDLE_MS).toISOString();
    const { data, error } = await db
      .from("multiplayer_rooms")
      .insert({
        code,
        name,
        passcode_hash: passcodeHash,
        passcode_salt: passcodeSalt,
        host_user_id: caller.userId,
        status: "waiting",
        settings: parsed.settings,
        created_by: caller.userId,
        expires_at: expiresAt,
      })
      .select("*")
      .single();
    if (!error) room = data as RoomRow;
    else if (error.code !== "23505") return err("db_error", "Could not create room", 500);
  }
  if (!room) return err("code_collision", "Could not allocate a room code", 500);

  const { data: member, error: mErr } = await db
    .from("multiplayer_room_players")
    .insert({
      room_id: room.id,
      user_id: caller.userId,
      display_name: displayName,
      role: "host",
      status: "joined",
      is_ready: true,
    })
    .select("*")
    .single();
  if (mErr) {
    await db.from("multiplayer_rooms").delete().eq("id", room.id);
    return err("db_error", "Could not join room", 500);
  }

  return json({ room: publicRoom(room), member: publicMember(member as MemberRow, caller.userId) });
}

async function handlePreviewRoom(db: SupabaseClient, body: Record<string, unknown>, req: Request) {
  const ip = clientIp(req);
  if (!(await rateLimit(db, `preview:${ip}`, 60, 60 * 60 * 1000))) {
    return err("rate_limited", "Too many lookups — try again later", 429);
  }
  const code = typeof body.code === "string" ? body.code.trim().toUpperCase() : "";
  if (!/^[A-Z2-9]{8}$/.test(code)) return err("invalid_code", "Room codes are 8 characters");
  const room = await getRoomByCode(db, code);
  if (!room) return err("not_found", "No room with that code", 404);
  const swept = await sweepRoom(db, room);
  const members = await listMembers(db, swept.id);
  const joinable = ["waiting"].includes(swept.status);
  return json({
    room: {
      name: swept.name,
      status: swept.status,
      hasPasscode: swept.passcode_hash !== null,
      playerCount: members.filter((m) => m.status !== "left").length,
      maxPlayers: Number((swept.settings as Record<string, unknown>).maxPlayers) || 4,
      deckId: (swept.settings as Record<string, unknown>).deckId ?? null,
      mode: (swept.settings as Record<string, unknown>).mode ?? "speedrun",
      joinable,
    },
  });
}

async function verifyPasscode(room: RoomRow, passcode: unknown): Promise<boolean> {
  if (!room.passcode_hash || !room.passcode_salt) return true; // no passcode set
  if (typeof passcode !== "string" || passcode.length === 0) return false;
  const hash = await sha256Hex(`${room.passcode_salt}:${passcode}`);
  return hash === room.passcode_hash;
}

async function handleJoinRoom(
  db: SupabaseClient,
  caller: Caller,
  body: Record<string, unknown>,
  req: Request,
) {
  const ip = clientIp(req);
  if (!(await rateLimit(db, `join:${ip}`, 30, 60 * 60 * 1000))) {
    return err("rate_limited", "Too many join attempts — try again later", 429);
  }
  const code = typeof body.code === "string" ? body.code.trim().toUpperCase() : "";
  if (!/^[A-Z2-9]{8}$/.test(code)) return err("invalid_code", "Room codes are 8 characters");

  const room = await getRoomByCode(db, code);
  if (!room) return err("not_found", "No room with that code", 404);
  const swept = await sweepRoom(db, room);

  // idempotent rejoin: already a member → return existing state
  const existing = await getMember(db, swept.id, caller.userId);
  if (existing && existing.status !== "left") {
    await db
      .from("multiplayer_room_players")
      .update({ last_seen_at: new Date().toISOString() })
      .eq("id", existing.id);
    scheduleLobbyBroadcast(db, swept.id, caller);
    return json({
      room: publicRoom(swept),
      member: publicMember(existing, caller.userId),
      rejoined: true,
    });
  }

  if (swept.status !== "waiting") {
    return err("room_closed", `This room is ${swept.status}`, 409);
  }

  const members = await listMembers(db, swept.id);
  const activeCount = members.filter((m) => m.status !== "left").length;
  const maxPlayers = Number((swept.settings as Record<string, unknown>).maxPlayers) || 4;
  if (activeCount >= Math.min(maxPlayers, MAX_PLAYERS)) {
    return err("room_full", "This room is full", 409);
  }

  // passcode check with lockout
  if (swept.passcode_locked_until && new Date(swept.passcode_locked_until).getTime() > Date.now()) {
    return err("passcode_locked", "Too many failed attempts — try again later", 429);
  }
  const ok = await verifyPasscode(swept, body.passcode);
  if (!ok) {
    const fails = swept.failed_passcode_attempts + 1;
    await db
      .from("multiplayer_rooms")
      .update({
        failed_passcode_attempts: fails,
        passcode_locked_until:
          fails >= PASSCODE_MAX_FAILS
            ? new Date(Date.now() + PASSCODE_LOCK_MS).toISOString()
            : null,
      })
      .eq("id", swept.id);
    return err("wrong_passcode", "Incorrect passcode", 403);
  }
  if (swept.failed_passcode_attempts > 0) {
    await db
      .from("multiplayer_rooms")
      .update({ failed_passcode_attempts: 0, passcode_locked_until: null })
      .eq("id", swept.id);
  }

  const displayName = await resolveDisplayName(db, caller, body.displayName);

  const { data: member, error } = await db
    .from("multiplayer_room_players")
    .insert({
      room_id: swept.id,
      user_id: caller.userId,
      display_name: displayName,
      role: "member",
      status: "joined",
      is_ready: false,
    })
    .select("*")
    .single();
  if (error) {
    if (error.code === "23505") {
      const again = await getMember(db, swept.id, caller.userId);
      if (again) {
        scheduleLobbyBroadcast(db, swept.id, caller);
        return json({
          room: publicRoom(swept),
          member: publicMember(again, caller.userId),
          rejoined: true,
        });
      }
    }
    return err("db_error", "Could not join room", 500);
  }
  scheduleLobbyBroadcast(db, swept.id, caller);
  return json({
    room: publicRoom(swept),
    member: publicMember(member as MemberRow, caller.userId),
  });
}

async function requireMembership(db: SupabaseClient, roomId: string, userId: string) {
  if (!isUuid(roomId)) return { error: err("invalid_room", "Invalid room id") } as const;
  const room = await getRoom(db, roomId);
  if (!room) return { error: err("not_found", "Room not found", 404) } as const;
  const swept = await sweepRoom(db, room);
  const member = await getMember(db, roomId, userId);
  if (!member) return { error: err("not_a_member", "You are not in this room", 403) } as const;
  return { room: swept, member } as const;
}

async function handleRoomState(db: SupabaseClient, caller: Caller, body: Record<string, unknown>) {
  const ctx = await requireMembership(db, String(body.roomId ?? ""), caller.userId);
  if ("error" in ctx) return ctx.error;
  const { room, member } = ctx;
  await db
    .from("multiplayer_room_players")
    .update({ last_seen_at: new Date().toISOString() })
    .eq("id", member.id);

  const members = await listMembers(db, room.id);
  const matchInfo = await matchInfoFor(db, room, member.id);
  return json({
    room: publicRoom(room),
    member: publicMember(member, caller.userId),
    members: members.map((m) => ({
      ...publicMember(m, caller.userId),
      status: effectiveStatus(m),
    })),
    match: matchInfo,
    serverTime: new Date().toISOString(),
  });
}

/** Match block embedded in room_state / lobby broadcasts: standings, caller's
 *  match-player row, and (for completed matches) the question review. */
async function matchInfoFor(db: SupabaseClient, room: RoomRow, roomPlayerId: string) {
  const match = await latestMatch(db, room.id);
  if (!match || (room.status !== "in_progress" && room.status !== "completed")) return null;
  const players = await standings(db, match.id);
  const { data: meRow } = await db
    .from("multiplayer_match_players")
    .select("*")
    .eq("match_id", match.id)
    .eq("room_player_id", roomPlayerId)
    .maybeSingle();
  return {
    id: match.id,
    status: match.status,
    matchIndex: match.match_index ?? null,
    seed: match.questions ? null : match.seed,
    questionCount: match.question_count,
    startedAt: match.started_at,
    endedAt: match.ended_at,
    settings: match.settings_snapshot,
    questions: match.questions ?? null,
    standings: players,
    me: meRow ?? null,
    review:
      match.status === "completed" ? await buildMatchReview(db, match, meRow?.id ?? null) : null,
  };
}

/** Fire-and-forget lobby broadcast: DB reads + send run under waitUntil so the
 *  action response isn't delayed but the isolate stays alive until done. */
function scheduleLobbyBroadcast(db: SupabaseClient, roomId: string, caller: Caller) {
  const rt = (globalThis as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } }).EdgeRuntime;
  const p = broadcastLobbyState(db, roomId, caller).catch(() => {});
  if (rt?.waitUntil) rt.waitUntil(p);
  else void p;
}

/** Broadcast the full lobby/match state to the room after a membership or
 *  readiness change — peers no longer depend on the polling interval for
 *  join/leave/ready updates. `member`/`isSelf` are caller-relative; clients
 *  re-derive their own identity from the members list. */
async function broadcastLobbyState(db: SupabaseClient, roomId: string, caller: Caller) {
  const room = await getRoom(db, roomId);
  if (!room) return;
  const members = await listMembers(db, roomId);
  const member = await getMember(db, roomId, caller.userId);
  const matchInfo = member ? await matchInfoFor(db, room, member.id) : null;
  scheduleBroadcast(
    roomId,
    "lobby",
    {
      state: {
        room: publicRoom(room),
        member: member ? publicMember(member, caller.userId) : null,
        members: members.map((m) => ({
          ...publicMember(m, caller.userId),
          status: effectiveStatus(m),
        })),
        match: matchInfo,
        serverTime: new Date().toISOString(),
      },
      t: new Date().toISOString(),
    },
    caller.token,
  );
}

/** Post-match question-by-question review: every player's pick vs the
 *  canonical answer. Only built for completed matches — answer_key stays
 *  server-side; clients receive labels/indexes, never the raw key. */
async function buildMatchReview(
  db: SupabaseClient,
  match: MatchRow,
  selfMatchPlayerId?: string | null,
) {
  const key = matchAnswerKey(match);
  const qs = Array.isArray(match.questions) ? (match.questions as Record<string, unknown>[]) : null;
  if (!key || !qs || qs.length === 0) return null;
  const [{ data: answers }, { data: mps }] = await Promise.all([
    db
      .from("multiplayer_match_answers")
      .select("match_player_id, question_index, option_index, answer_text, is_correct, response_ms")
      .eq("match_id", match.id),
    db.from("multiplayer_match_players").select("id, display_name").eq("match_id", match.id),
  ]);
  const nameById = new Map((mps ?? []).map((p) => [String(p.id), String(p.display_name)]));
  const picksByQ = new Map<number, Record<string, unknown>[]>();
  for (const a of answers ?? []) {
    const qi = Number(a.question_index);
    const q = qs[qi];
    if (!q) continue;
    const opts = Array.isArray(q.options) ? (q.options as unknown[]) : [];
    const oi =
      a.option_index === null || a.option_index === undefined ? null : Number(a.option_index);
    const mpId = String(a.match_player_id);
    const typed =
      a.answer_text === null || a.answer_text === undefined ? null : String(a.answer_text);
    const list = picksByQ.get(qi) ?? [];
    list.push({
      name: nameById.get(mpId) ?? "Player",
      optionIndex: oi,
      optionLabel:
        oi !== null ? String(opts[oi] ?? `#${oi}`) : typed !== null && typed !== "" ? typed : "—",
      isCorrect: a.is_correct === true,
      isSelf: selfMatchPlayerId != null && mpId === selfMatchPlayerId,
      responseMs: Number(a.response_ms) || 0,
    });
    picksByQ.set(qi, list);
  }
  return qs.map((q, i) => ({
    index: i,
    prompt: typeof q.prompt === "string" ? q.prompt : "",
    itemLabel: typeof q.itemLabel === "string" ? q.itemLabel : "",
    options: Array.isArray(q.options) ? q.options : [],
    answerIndex: key[i]?.i ?? null,
    answerLabel: key[i]?.label ?? null,
    // typed questions: the full accepted romaji set, revealed post-match so
    // players see every valid reading — never sent before completion
    acceptedAnswers: key[i]?.t === "type" ? (key[i]?.accepted ?? null) : null,
    typePrompt: typeof q.typePrompt === "string" ? q.typePrompt : null,
    picks: picksByQ.get(i) ?? [],
  }));
}

async function handleLeaveRoom(db: SupabaseClient, caller: Caller, body: Record<string, unknown>) {
  const ctx = await requireMembership(db, String(body.roomId ?? ""), caller.userId);
  if ("error" in ctx) return ctx.error;
  const { room, member } = ctx;
  await db
    .from("multiplayer_room_players")
    .update({ status: "left", last_seen_at: new Date().toISOString() })
    .eq("id", member.id);

  const remaining = await listMembers(db, room.id);
  if (remaining.length === 0 && room.status === "waiting") {
    await db
      .from("multiplayer_rooms")
      .update({ status: "cancelled", updated_at: new Date().toISOString() })
      .eq("id", room.id);
  }
  scheduleLobbyBroadcast(db, room.id, caller);
  return json({ ok: true });
}

async function handleSetReady(db: SupabaseClient, caller: Caller, body: Record<string, unknown>) {
  const ctx = await requireMembership(db, String(body.roomId ?? ""), caller.userId);
  if ("error" in ctx) return ctx.error;
  const { room, member } = ctx;
  if (room.status !== "waiting") return err("room_closed", "Match already started", 409);
  const ready = body.ready === true;
  await db
    .from("multiplayer_room_players")
    .update({ is_ready: ready, status: ready ? "ready" : "joined" })
    .eq("id", member.id);
  scheduleLobbyBroadcast(db, room.id, caller);
  return json({ ok: true });
}

async function handleHeartbeat(db: SupabaseClient, caller: Caller, body: Record<string, unknown>) {
  const ctx = await requireMembership(db, String(body.roomId ?? ""), caller.userId);
  if ("error" in ctx) return ctx.error;
  const { member } = ctx;
  await db
    .from("multiplayer_room_players")
    .update({ last_seen_at: new Date().toISOString() })
    .eq("id", member.id);
  return json({ ok: true });
}

async function handleUpdateSettings(
  db: SupabaseClient,
  caller: Caller,
  body: Record<string, unknown>,
) {
  const ctx = await requireMembership(db, String(body.roomId ?? ""), caller.userId);
  if ("error" in ctx) return ctx.error;
  const { room, member } = ctx;
  if (member.role !== "host") return err("forbidden", "Only the host can change settings", 403);
  if (room.status !== "waiting")
    return err("room_closed", "Settings are locked once the match starts", 409);

  const roomPatch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (typeof body.name === "string") {
    const name = sanitizeName(body.name, MAX_NAME);
    if (!name) return err("invalid_name", "Room name is required (max 40 chars)");
    roomPatch.name = name;
  }
  // gameplay fields are validated as one merged candidate so mode/deck/
  // content combinations that can't produce questions are rejected atomically
  const gameplayTouched =
    body.mode !== undefined ||
    body.deckId !== undefined ||
    body.content !== undefined ||
    body.questionCount !== undefined ||
    body.maxPlayers !== undefined ||
    body.requireReady !== undefined;
  if (gameplayTouched) {
    const current = (room.settings ?? {}) as Record<string, unknown>;
    const candidate: Record<string, unknown> = { ...current };
    for (const k of [
      "mode",
      "deckId",
      "content",
      "questionCount",
      "maxPlayers",
      "requireReady",
    ] as const) {
      if (body[k] !== undefined) candidate[k] = body[k];
    }
    const parsed = validateRoomSettings(candidate);
    if (!parsed.ok) return err(parsed.code, parsed.message);
    roomPatch.settings = parsed.settings;
  }
  if (Object.keys(roomPatch).length === 1)
    return err("nothing_to_update", "No valid settings provided");
  await db.from("multiplayer_rooms").update(roomPatch).eq("id", room.id);
  scheduleLobbyBroadcast(db, room.id, caller);
  const fresh = await getRoom(db, room.id);
  return json({ room: fresh ? publicRoom(fresh) : null });
}

async function handleStartMatch(db: SupabaseClient, caller: Caller, body: Record<string, unknown>) {
  const ctx = await requireMembership(db, String(body.roomId ?? ""), caller.userId);
  if ("error" in ctx) return ctx.error;
  const { room, member } = ctx;
  if (member.role !== "host") return err("forbidden", "Only the host can start the match", 403);
  if (room.status !== "waiting")
    return err("room_closed", "Match already started or finished", 409);

  const members = await activeMembers(db, room.id);
  if (members.length < MIN_PLAYERS) {
    return err("not_enough_players", `Need at least ${MIN_PLAYERS} players`, 409);
  }

  const settings = room.settings as Record<string, unknown>;
  // ready gate (opt-in room setting): everyone active must be ready
  if (settings.requireReady === true && members.some((m) => m.is_ready !== true)) {
    return err("not_ready", "All players must ready up before the match starts", 409);
  }
  const deckId = isMpDeckId(settings.deckId) ? settings.deckId : "hiragana";
  const mode = isMpPlayMode(settings.mode) ? settings.mode : "speedrun";
  const content = normalizeMpContent(settings.content);
  // effective count = requested clamped to deck max AND configured pool —
  // custom pools are never padded with duplicates
  const questionCount = mpEffectiveCount(
    mode,
    deckId,
    content,
    Number(settings.questionCount) || undefined,
  );
  if (questionCount < 1) {
    return err("invalid_content", "Room settings select no questions", 409);
  }
  // engineSeed is SECRET — it is the only input that reproduces the answer
  // key, so it is stored on the match row but NEVER serialized to clients.
  // publicSeed is unrelated cosmetic data safe to expose via publicRoom.
  const engineSeed = randomSeed();
  const publicSeed = randomSeed();
  const now = new Date();

  // canonical answer key + sanitized question payloads — computed
  // server-side. answer_key is NEVER sent to clients; questions strips
  // answerIndex/answerLabel/accepted/revealKana so a modified client cannot
  // reconstruct the key from the public seed + bundled deck data.
  let builtQuestions: Record<string, unknown>[] | null = null;
  let answerKey: AnswerKeyEntry[] | null = null;
  try {
    const isTypeMode = mode === "typeRomaji" && mpDeckSupportsTypeRomaji(deckId);
    const questions = isTypeMode
      ? buildMpTypeQuestions(deckId, engineSeed, questionCount, content)
      : buildMpQuestions(deckId, engineSeed, questionCount, content);
    if (questions.length === questionCount) {
      answerKey = questions.map((q) =>
        isTypeMode && q.freeTextAccepted && q.freeTextAccepted.length > 0
          ? {
              t: "type",
              label: q.answerLabel,
              accepted: [...q.freeTextAccepted],
              options: 0,
            }
          : {
              i: q.answerIndex,
              label: q.answerLabel,
              accepted: q.accepted ? [...q.accepted] : null,
              options: q.options.length,
            },
      );
      builtQuestions = questions.map(publicQuestion);
    }
  } catch {
    answerKey = null;
    builtQuestions = null;
  }
  if (!answerKey || !builtQuestions) {
    return err("engine_error", "Could not initialize match questions", 500);
  }

  // idempotent: if a match already exists for this room+index, return it.
  // match_index increments per match so rematches get fresh rows (answers,
  // standings and review stay isolated per match).
  const prior = await latestMatch(db, room.id);
  const nextIndex = (prior?.match_index ?? 0) + 1;
  const { data: existing } = await db
    .from("multiplayer_matches")
    .select("*")
    .eq("room_id", room.id)
    .eq("match_index", nextIndex)
    .maybeSingle();
  if (existing) {
    return json({
      match: {
        id: existing.id,
        // seed only for legacy matches that predate server-driven questions
        seed: existing.questions ? null : existing.seed,
        questionCount: existing.question_count,
        startedAt: existing.started_at,
        questions: existing.questions ?? null,
      },
      room: publicRoom(room),
    });
  }

  const { data: match, error } = await db
    .from("multiplayer_matches")
    .insert({
      room_id: room.id,
      match_index: nextIndex,
      seed: engineSeed,
      status: "in_progress",
      settings_snapshot: settings,
      question_count: questionCount,
      answer_key: answerKey,
      questions: builtQuestions,
      started_at: now.toISOString(),
    })
    .select("*")
    .single();
  if (error) {
    // concurrent start_match raced on (room_id, match_index) — return the winner
    if (error.code === "23505") {
      const { data: raced } = await db
        .from("multiplayer_matches")
        .select("*")
        .eq("room_id", room.id)
        .eq("match_index", nextIndex)
        .maybeSingle();
      if (raced) {
        return json({
          match: {
            id: raced.id,
            seed: raced.questions ? null : raced.seed,
            questionCount: raced.question_count,
            startedAt: raced.started_at,
            questions: raced.questions ?? null,
          },
          room: publicRoom(room),
        });
      }
    }
    return err("db_error", "Could not start match", 500);
  }

  // create match player rows for all active members
  for (const m of members) {
    await db.from("multiplayer_match_players").insert({
      match_id: match.id,
      room_player_id: m.id,
      user_id: m.user_id,
      display_name: m.display_name,
      status: "active",
    });
    await db.from("multiplayer_room_players").update({ status: "active" }).eq("id", m.id);
  }

  await db
    .from("multiplayer_rooms")
    .update({
      status: "in_progress",
      seed: publicSeed,
      starts_at: now.toISOString(),
      updated_at: now.toISOString(),
      expires_at: new Date(now.getTime() + MATCH_HARD_CAP_MS).toISOString(),
    })
    .eq("id", room.id);

  // server-authoritative match_start — every member enters the match view
  // with the same sanitized question set, even if the host's client broadcast
  // is lost. Match payload mirrors the API response shape.
  scheduleBroadcast(
    room.id,
    "match_start",
    {
      match: {
        id: match.id,
        seed: null,
        questionCount: match.question_count,
        startedAt: match.started_at,
        endedAt: null,
        settings: match.settings_snapshot,
        questions: builtQuestions,
      },
      t: now.toISOString(),
    },
    caller.token,
  );

  return json({
    match: {
      id: match.id,
      seed: builtQuestions ? null : match.seed,
      questionCount: match.question_count,
      startedAt: match.started_at,
      questions: builtQuestions,
    },
    room: publicRoom({
      ...room,
      status: "in_progress",
      seed: publicSeed,
      starts_at: now.toISOString(),
    }),
  });
}

async function handleMatchState(db: SupabaseClient, caller: Caller, body: Record<string, unknown>) {
  const roomId = String(body.roomId ?? "");
  const ctx = await requireMembership(db, roomId, caller.userId);
  if ("error" in ctx) return ctx.error;
  const match = await latestMatch(db, ctx.room.id);
  if (!match) return err("no_match", "No match in this room", 404);
  const players = await standings(db, match.id);
  const { data: meRow } = await db
    .from("multiplayer_match_players")
    .select("*")
    .eq("match_id", match.id)
    .eq("user_id", caller.userId)
    .maybeSingle();
  return json({
    match: {
      id: match.id,
      status: match.status,
      seed: match.questions ? null : match.seed,
      questionCount: match.question_count,
      startedAt: match.started_at,
      endedAt: match.ended_at,
      settings: match.settings_snapshot,
      questions: match.questions ?? null,
    },
    standings: players,
    me: meRow ?? null,
  });
}

interface SubmitAnswerRpcResult {
  ok?: boolean;
  error?: string;
  http?: number;
  player?: Record<string, unknown>;
  finished?: boolean;
  pending_active?: number;
  isCorrect?: boolean;
  answerLabel?: string;
  accepted?: string[] | null;
  room_id?: string;
  match_id?: string;
  standings?: Record<string, unknown>[];
}

const SUBMIT_ERROR_MESSAGES: Record<string, string> = {
  not_found: "Match not found",
  match_over: "Match is not in progress",
  not_a_member: "You are not in this room",
  disconnected: "Rejoin the room to continue",
  not_in_match: "You are not in this match",
  not_active: "Your match entry is closed",
  invalid_question: "Invalid question index",
  out_of_order: "Answers must be submitted in order",
  match_window: "Outside the match window",
  invalid_timing: "Invalid response time",
  engine_error: "Match question data unavailable",
  invalid_option: "Invalid option index",
  invalid_answer: "Invalid typed answer",
  duplicate: "Answer already recorded",
};

async function handleSubmitAnswer(
  db: SupabaseClient,
  caller: Caller,
  body: Record<string, unknown>,
) {
  const t0 = Date.now();
  const matchId = String(body.matchId ?? "");
  if (!isUuid(matchId)) return err("invalid_match", "Invalid match id");
  const qi = Number(body.questionIndex);
  if (!Number.isInteger(qi)) return err("invalid_question", "Invalid question index");
  let optionIndex: number | null;
  if (body.optionIndex === null || body.optionIndex === undefined) {
    optionIndex = null;
  } else {
    const n = Number(body.optionIndex);
    // non-integer input must NOT degrade to a timeout (null) submission
    if (!Number.isInteger(n)) return err("invalid_option", "Invalid option index");
    optionIndex = n;
  }
  const responseMs = Math.round(Number(body.responseMs));

  // typed (Type Romaji) submissions carry answerText instead of optionIndex.
  // Strip control chars + cap length before it reaches the RPC/check constraint.
  const answerText =
    typeof body.answerText === "string"
      ? body.answerText.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 200)
      : null;
  const isTyped = answerText !== null;

  // Fast path: single RPC = one round trip, one transaction (validation,
  // answer insert, player/member updates, standings readback).
  const { data, error } = isTyped
    ? await db.rpc("submit_mp_typed_answer", {
        p_match_id: matchId,
        p_user_id: caller.userId,
        p_question_index: qi,
        p_answer_text: answerText,
        p_response_ms: Number.isFinite(responseMs) ? responseMs : -1,
      })
    : await db.rpc("submit_mp_answer", {
        p_match_id: matchId,
        p_user_id: caller.userId,
        p_question_index: qi,
        p_option_index: optionIndex,
        p_response_ms: Number.isFinite(responseMs) ? responseMs : -1,
      });

  if (error) {
    // function missing (migration not yet applied) → legacy TS path
    if (error.code === "PGRST202" || /could not find the function/i.test(error.message)) {
      return handleSubmitAnswerLegacy(db, caller, body);
    }
    return err("db_error", "Could not record answer", 500);
  }

  const r = (Array.isArray(data) ? data[0] : data) as SubmitAnswerRpcResult | null;
  if (!r) return err("db_error", "Could not record answer", 500);
  if (r.error === "legacy") return handleSubmitAnswerLegacy(db, caller, body);
  if (r.error) {
    const status = r.http && r.http >= 400 && r.http < 600 ? r.http : 400;
    return err(r.error, SUBMIT_ERROR_MESSAGES[r.error] ?? "Answer rejected", status);
  }

  // auto-complete when the last active player finishes
  if (r.finished === true && (r.pending_active ?? 1) === 0 && r.match_id) {
    await finalizeMatch(db, r.match_id, caller.token);
  }

  // broadcast AFTER commit — peers see live standings from the server, not
  // from the submitter's client. Fire-and-forget; never blocks the response.
  if (r.room_id) {
    scheduleBroadcast(
      r.room_id,
      "standings",
      { standings: r.standings ?? [], matchId, t: new Date().toISOString() },
      caller.token,
    );
  }

  return json({
    ok: true,
    player: r.player ?? null,
    finished: r.finished === true,
    standings: r.standings ?? [],
    // authoritative verdict + reveal — safe to show after submission
    isCorrect: r.isCorrect === true,
    answerLabel: r.answerLabel ?? null,
    accepted: r.accepted ?? null,
    durationMs: Date.now() - t0,
  });
}

/** Pre-RPC path: used when the submit_mp_answer migration is absent or the
 *  match predates stored answer keys (seed-rebuild fallback via mp-engine). */
async function handleSubmitAnswerLegacy(
  db: SupabaseClient,
  caller: Caller,
  body: Record<string, unknown>,
) {
  const t0 = Date.now();
  const matchId = String(body.matchId ?? "");
  if (!isUuid(matchId)) return err("invalid_match", "Invalid match id");

  const { data: match } = await db
    .from("multiplayer_matches")
    .select("*")
    .eq("id", matchId)
    .maybeSingle();
  if (!match) return err("not_found", "Match not found", 404);
  if (match.status !== "in_progress") return err("match_over", "Match is not in progress", 409);

  // membership + match entry are independent lookups — fetch in parallel.
  // (The room row itself is not needed: room_players membership is the check.)
  const [member, mpRow] = await Promise.all([
    getMember(db, match.room_id, caller.userId),
    db
      .from("multiplayer_match_players")
      .select("*")
      .eq("match_id", matchId)
      .eq("user_id", caller.userId)
      .maybeSingle()
      .then((r) => r.data as Record<string, unknown> | null),
  ]);
  if (!member) return err("not_a_member", "You are not in this room", 403);
  // disconnected past grace → answers no longer accepted
  if (
    Date.now() - new Date(member.last_seen_at).getTime() > DISCONNECT_GRACE_MS &&
    member.status !== "finished"
  ) {
    return err("disconnected", "Rejoin the room to continue", 409);
  }
  const mp = mpRow as unknown as {
    id: string;
    answered_count: number;
    correct_count: number;
    score: number;
    status: string;
  } | null;
  if (!mp) return err("not_in_match", "You are not in this match", 403);
  if (mp.status !== "active") return err("not_active", "Your match entry is closed", 409);

  const qi = Number(body.questionIndex);
  const optionIndex =
    body.optionIndex === null || body.optionIndex === undefined ? null : Number(body.optionIndex);
  const answerText =
    typeof body.answerText === "string"
      ? body.answerText.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 200)
      : null;
  const responseMs = Math.round(Number(body.responseMs));

  if (!Number.isInteger(qi) || qi < 0 || qi >= match.question_count) {
    return err("invalid_question", "Invalid question index");
  }
  // sequential answering: questionIndex must equal answered_count
  if (qi !== mp.answered_count) {
    return err("out_of_order", "Answers must be submitted in order", 409);
  }
  // match window sanity: cannot answer before start or long after cap
  const elapsed = Date.now() - new Date(match.started_at).getTime();
  if (elapsed < -30_000 || elapsed > MATCH_HARD_CAP_MS + 60_000) {
    return err("match_window", "Outside the match window", 409);
  }
  if (!Number.isFinite(responseMs) || responseMs < 0 || responseMs > MAX_RESPONSE_MS) {
    return err("invalid_timing", "Invalid response time");
  }

  // server-authoritative correctness: the client NEVER reports isCorrect —
  // the canonical answer key (stored at match start, rebuilt from the seeded
  // engine as fallback) decides. optionIndex null = timeout/skip.
  const key = matchAnswerKey(match as MatchRow);
  const expected = key?.[qi];
  if (!expected) return err("engine_error", "Match question data unavailable", 500);

  const isTyped = answerText !== null;
  let isCorrect: boolean;
  let storedAnswerText: string | null = null;
  if (isTyped) {
    // typed submissions only valid for typeRomaji questions — the private
    // answer key's accepted romaji list is authoritative (same rule as the
    // submit_mp_typed_answer RPC: trim + lowercase).
    if (expected.t !== "type" || !Array.isArray(expected.accepted)) {
      return err("invalid_answer", "This match does not accept typed answers");
    }
    // same normalization as normalizeRecallText / submit_mp_typed_answer:
    // lowercase, non-alphanumeric runs collapse to one space, edges trimmed
    const norm = answerText
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .replace(/ +/g, " ")
      .trim();
    // store what the player actually typed (control chars already stripped)
    storedAnswerText = answerText.trim().slice(0, 100) || null;
    isCorrect = norm.length > 0 && expected.accepted.includes(norm);
  } else {
    if (expected.t === "type") {
      return err("invalid_answer", "This match requires a typed answer");
    }
    if (
      optionIndex !== null &&
      (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex >= expected.options)
    ) {
      return err("invalid_option", "Invalid option index");
    }
    isCorrect = optionIndex !== null && optionIndex === expected.i;
  }
  // floor for scoring: sub-250ms "answers" are treated as the floor so
  // scripted instant-submitters cannot max the speed bonus (documented
  // limitation — a modified client can still read the prompt and answer).
  const scoreMs = Math.max(responseMs, MIN_SCORE_MS);

  const points = isCorrect ? speedrunPoints(scoreMs) : 0;
  const answerRow: Record<string, unknown> = {
    match_id: matchId,
    match_player_id: mp.id,
    question_index: qi,
    option_index: isTyped ? null : optionIndex,
    is_correct: isCorrect,
    response_ms: responseMs,
    points,
  };
  if (storedAnswerText !== null) answerRow.answer_text = storedAnswerText;
  let { error: aErr } = await db.from("multiplayer_match_answers").insert(answerRow);
  if (aErr && isTyped && storedAnswerText !== null) {
    // pre-0008 schema has no answer_text column — retry without it rather
    // than losing the verdict entirely
    delete answerRow.answer_text;
    ({ error: aErr } = await db.from("multiplayer_match_answers").insert(answerRow));
  }
  if (aErr) {
    if (aErr.code === "23505") return err("duplicate", "Answer already recorded", 409);
    return err("db_error", "Could not record answer", 500);
  }

  const answered = mp.answered_count + 1;
  const correct = mp.correct_count + (isCorrect ? 1 : 0);
  const score = mp.score + points;
  const finished = answered >= match.question_count;
  const nowIso = new Date().toISOString();

  // player progress + room member mirror are independent writes — parallel.
  const [{ data: updated }] = await Promise.all([
    db
      .from("multiplayer_match_players")
      .update({
        answered_count: answered,
        correct_count: correct,
        score,
        status: finished ? "finished" : "active",
        finished_at: finished ? nowIso : null,
      })
      .eq("id", mp.id)
      .select("*")
      .single(),
    db
      .from("multiplayer_room_players")
      .update({ status: finished ? "finished" : "active", last_seen_at: nowIso })
      .eq("id", member.id),
  ]);

  // auto-complete when everyone active has finished
  if (finished) {
    const { data: all } = await db
      .from("multiplayer_match_players")
      .select("status")
      .eq("match_id", matchId);
    const pending = (all ?? []).filter((p) => p.status === "active").length;
    if (pending === 0) await finalizeMatch(db, matchId, caller.token);
  }

  const board = await standings(db, matchId);

  // broadcast AFTER commit — peers see live standings from the server, not
  // from the submitter's client. Fire-and-forget; never blocks the response.
  scheduleBroadcast(
    match.room_id,
    "standings",
    {
      standings: publicStandings(board as unknown as Record<string, unknown>[]),
      matchId,
      t: new Date().toISOString(),
    },
    caller.token,
  );

  return json({
    ok: true,
    player: updated,
    finished,
    standings: board,
    // authoritative verdict + reveal — safe to show after submission
    isCorrect,
    answerLabel: expected.label,
    accepted: expected.accepted ?? null,
    durationMs: Date.now() - t0,
  });
}

async function handleFinishMatch(
  db: SupabaseClient,
  caller: Caller,
  body: Record<string, unknown>,
) {
  const matchId = String(body.matchId ?? "");
  if (!isUuid(matchId)) return err("invalid_match", "Invalid match id");
  const { data: match } = await db
    .from("multiplayer_matches")
    .select("*")
    .eq("id", matchId)
    .maybeSingle();
  if (!match) return err("not_found", "Match not found", 404);

  const member = await getMember(db, match.room_id, caller.userId);
  if (!member) return err("not_a_member", "You are not in this room", 403);

  // host can force-end; members can only finish their own run early (forfeit rest)
  const { data: mp } = await db
    .from("multiplayer_match_players")
    .select("*")
    .eq("match_id", matchId)
    .eq("user_id", caller.userId)
    .maybeSingle();
  if (!mp) return err("not_in_match", "You are not in this match", 403);

  if (member.role === "host" && body.force === true) {
    await finalizeMatch(db, matchId, caller.token);
    return json({ ok: true, completed: true });
  }

  // members can't "finish early" — an voluntary early exit is a surrender:
  // terminal for the match, score preserved, no official rank. (Before v2
  // this path recorded 'finished', which wrongly awarded a placement.)
  if (mp.status === "active") {
    const nowIso = new Date().toISOString();
    await db
      .from("multiplayer_match_players")
      .update({
        status: "surrendered",
        surrendered_at: nowIso,
        duration_ms: Math.max(0, Date.now() - new Date(match.started_at).getTime()),
      })
      .eq("id", mp.id)
      .eq("status", "active");
    // room membership is unchanged — only refresh presence
    await db.from("multiplayer_room_players").update({ last_seen_at: nowIso }).eq("id", member.id);
    const { data: all } = await db
      .from("multiplayer_match_players")
      .select("status")
      .eq("match_id", matchId);
    if ((all ?? []).every((p) => p.status !== "active"))
      await finalizeMatch(db, matchId, caller.token);
  }
  return json({ ok: true });
}

/** Voluntary match surrender — thin wrapper over the surrender_mp_match RPC
 *  (same atomicity/invariant pattern as submit_answer). The RPC performs the
 *  terminal transition; here we finalize the match if nobody remains active
 *  and broadcast fresh standings. */
async function handleSurrenderMatch(
  db: SupabaseClient,
  caller: Caller,
  body: Record<string, unknown>,
) {
  const matchId = String(body.matchId ?? "");
  if (!isUuid(matchId)) return err("invalid_match", "Invalid match id");

  const { data, error } = await db.rpc("surrender_mp_match", {
    p_match_id: matchId,
    p_user_id: caller.userId,
  });
  if (error) {
    // function missing → migration not yet applied
    if (error.code === "PGRST202" || /could not find the function/i.test(error.message)) {
      return err("unavailable", "Surrender is not available yet", 503);
    }
    return err("db_error", "Could not surrender", 500);
  }

  const r = (Array.isArray(data) ? data[0] : data) as {
    ok?: boolean;
    error?: string;
    http?: number;
    player?: unknown;
    pending_active?: number;
    room_id?: string;
    match_id?: string;
    standings?: unknown;
  } | null;
  if (!r) return err("db_error", "Could not surrender", 500);
  if (r.error) {
    const status = r.http && r.http >= 400 && r.http < 600 ? r.http : 400;
    return err(
      r.error,
      r.error === "not_active" ? "Your match entry is closed" : "Surrender rejected",
      status,
    );
  }

  // last active player terminal → finalize once (finalizeMatch is idempotent
  // on match status, so racing finalizes are safe)
  if ((r.pending_active ?? 1) === 0 && r.match_id) {
    await finalizeMatch(db, r.match_id, caller.token);
  }

  if (r.room_id) {
    scheduleBroadcast(
      r.room_id,
      "standings",
      { standings: r.standings ?? [], matchId, t: new Date().toISOString() },
      caller.token,
    );
  }

  return json({
    ok: true,
    surrendered: true,
    player: r.player ?? null,
    standings: r.standings ?? [],
  });
}

/** "Play again": resets a completed room to the lobby so the same roster can
 *  start a fresh match (new match_index — old answers/standings stay intact).
 *  Any remaining member may trigger it; the host still controls start_match. */
async function handleRematch(db: SupabaseClient, caller: Caller, body: Record<string, unknown>) {
  const ctx = await requireMembership(db, String(body.roomId ?? ""), caller.userId);
  if ("error" in ctx) return ctx.error;
  const { room, member } = ctx;
  if (room.status !== "completed") {
    return err("room_closed", "Only finished rooms can be played again", 409);
  }
  const members = await listMembers(db, room.id);
  const players = members.filter((m) => m.status !== "left" && m.status !== "forfeited");
  if (players.length < MIN_PLAYERS) {
    return err("not_enough_players", `Need at least ${MIN_PLAYERS} players`, 409);
  }

  const now = new Date();
  await db
    .from("multiplayer_rooms")
    .update({
      status: "waiting",
      starts_at: null,
      expires_at: new Date(now.getTime() + ROOM_IDLE_MS).toISOString(),
      updated_at: now.toISOString(),
    })
    .eq("id", room.id);
  for (const m of members) {
    if (m.status === "left") continue;
    await db
      .from("multiplayer_room_players")
      .update({ status: "joined", is_ready: false, last_seen_at: now.toISOString() })
      .eq("id", m.id);
  }

  const freshRoom = await getRoom(db, room.id);
  const freshMembers = await listMembers(db, room.id);
  const callerMember = freshMembers.find((m) => m.id === member.id) ?? member;
  // server-side lobby broadcast — every client returns to the lobby view
  // with reset ready flags, no client round-trip required.
  scheduleBroadcast(
    room.id,
    "lobby",
    {
      state: {
        room: freshRoom ? publicRoom(freshRoom) : null,
        member: publicMember(callerMember, caller.userId),
        members: freshMembers.map((m) => ({
          ...publicMember(m, caller.userId),
          status: effectiveStatus(m),
        })),
        match: null,
        serverTime: now.toISOString(),
      },
      t: now.toISOString(),
    },
    caller.token,
  );
  return json({ room: freshRoom ? publicRoom(freshRoom) : null });
}

/* ----------------------------- match history ------------------------------ */
// Read-only archive endpoints. Durable truth lives in multiplayer_matches /
// multiplayer_match_players / multiplayer_match_answers — every rematch is a
// new match row, so history is immutable by construction. Access is scoped to
// participants: my_matches → caller's own match_players rows; room_history →
// anyone who ever held a room_players row (including left/forfeited members);
// match_detail → caller must have a match_players row for THAT match.

const HISTORY_PAGE_MAX = 100;
const HISTORY_MATCHES_MAX = 500;

/** `.in()` chunking — PostgREST URL length limits make >~100 UUIDs unsafe. */
async function selectIn<T>(
  ids: string[],
  run: (chunk: string[]) => PromiseLike<{ data: T[] | null }>,
): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const { data } = await run(ids.slice(i, i + 100));
    if (data) out.push(...data);
  }
  return out;
}

interface HistoryMe {
  rank: number | null;
  score: number;
  correctCount: number;
  answeredCount: number;
  durationMs: number | null;
  status: string;
}

function historyMe(row: Record<string, unknown> | undefined): HistoryMe | null {
  if (!row) return null;
  return {
    rank: (row.rank as number | null) ?? null,
    score: Number(row.score) || 0,
    correctCount: Number(row.correct_count) || 0,
    answeredCount: Number(row.answered_count) || 0,
    durationMs: (row.duration_ms as number | null) ?? null,
    status: String(row.status ?? ""),
  };
}

/** My Match History: every match the caller participated in, newest first.
 *  `before` is an opaque cursor — the previous page's oldest sort timestamp. */
async function handleMyMatches(db: SupabaseClient, caller: Caller, body: Record<string, unknown>) {
  if (!(await rateLimit(db, `my_matches:${caller.userId}`, 240, 60 * 60 * 1000))) {
    return err("rate_limited", "Too many history requests — try again later", 429);
  }
  const limit = Math.min(Math.max(Number(body.limit) || 50, 1), HISTORY_PAGE_MAX);
  const before = typeof body.before === "string" ? body.before : null;

  const { data: mps } = await db
    .from("multiplayer_match_players")
    .select("match_id, score, correct_count, answered_count, duration_ms, rank, status")
    .eq("user_id", caller.userId)
    .order("created_at", { ascending: false })
    .limit(HISTORY_MATCHES_MAX);
  const mine = (mps ?? []) as Record<string, unknown>[];
  if (mine.length === 0) return json({ matches: [], nextBefore: null });

  const matchIds = [...new Set(mine.map((r) => String(r.match_id)))];
  const matches = await selectIn<Record<string, unknown>>(matchIds, (chunk) =>
    db
      .from("multiplayer_matches")
      .select(
        "id, room_id, match_index, status, question_count, started_at, ended_at, settings_snapshot",
      )
      .in("id", chunk),
  );
  const matchById = new Map(matches.map((m) => [String(m.id), m]));

  const roomIds = [...new Set(matches.map((m) => String(m.room_id)))];
  const rooms = await selectIn<Record<string, unknown>>(roomIds, (chunk) =>
    db.from("multiplayer_rooms").select("id, name, code, status").in("id", chunk),
  );
  const roomById = new Map(rooms.map((r) => [String(r.id), r]));

  const countRows = await selectIn<Record<string, unknown>>(matchIds, (chunk) =>
    db.from("multiplayer_match_players").select("match_id").in("match_id", chunk),
  );
  const playerCount = new Map<string, number>();
  for (const r of countRows) {
    const id = String(r.match_id);
    playerCount.set(id, (playerCount.get(id) ?? 0) + 1);
  }

  const meByMatch = new Map(mine.map((r) => [String(r.match_id), r]));
  const entries = matchIds
    .map((id) => {
      const m = matchById.get(id);
      if (!m) return null;
      const room = roomById.get(String(m.room_id));
      const sortAt = String(m.ended_at ?? m.started_at);
      const settings = (m.settings_snapshot ?? {}) as Record<string, unknown>;
      return {
        matchId: id,
        matchIndex: Number(m.match_index) || 1,
        roomId: String(m.room_id),
        roomName: String(room?.name ?? "Room"),
        roomCode: String(room?.code ?? ""),
        roomStatus: String(room?.status ?? ""),
        status: String(m.status),
        startedAt: String(m.started_at),
        endedAt: (m.ended_at as string | null) ?? null,
        questionCount: Number(m.question_count) || 0,
        deckId: typeof settings.deckId === "string" ? settings.deckId : null,
        mode: typeof settings.mode === "string" ? settings.mode : "speedrun",
        content: settings.content && typeof settings.content === "object" ? settings.content : null,
        playerCount: playerCount.get(id) ?? 0,
        me: historyMe(meByMatch.get(id)),
        sortAt,
      };
    })
    .filter((e): e is NonNullable<typeof e> => e !== null)
    .sort((a, b) => b.sortAt.localeCompare(a.sortAt));

  const filtered = before ? entries.filter((e) => e.sortAt < before) : entries;
  const page = filtered.slice(0, limit);
  const nextBefore = filtered.length > limit ? page[page.length - 1].sortAt : null;
  return json({
    matches: page.map((e) => {
      const { sortAt, ...rest } = e;
      void sortAt;
      return rest;
    }),
    nextBefore,
  });
}

/** Room History: persistent archive of every match played in a room.
 *  Accessible to anyone who ever held a room_players row — past members keep
 *  archive access after leaving; non-members get 403 regardless of room id. */
async function handleRoomHistory(
  db: SupabaseClient,
  caller: Caller,
  body: Record<string, unknown>,
) {
  if (!(await rateLimit(db, `room_history:${caller.userId}`, 240, 60 * 60 * 1000))) {
    return err("rate_limited", "Too many history requests — try again later", 429);
  }
  const roomId = String(body.roomId ?? "");
  if (!isUuid(roomId)) return err("bad_request", "roomId must be a UUID");

  const { data: everMember } = await db
    .from("multiplayer_room_players")
    .select("id")
    .eq("room_id", roomId)
    .eq("user_id", caller.userId)
    .limit(1);
  if (!everMember || everMember.length === 0) {
    return err("not_a_member", "You are not in this room", 403);
  }

  const room = await getRoom(db, roomId);
  if (!room) return err("not_found", "Room not found", 404);
  const swept = await sweepRoom(db, room);

  const { data: matchRows } = await db
    .from("multiplayer_matches")
    .select("id, match_index, status, question_count, started_at, ended_at, settings_snapshot")
    .eq("room_id", roomId)
    .order("match_index", { ascending: true });
  const matches = matchRows ?? [];

  const matchIds = matches.map((m) => String(m.id));
  const mpRows = matchIds.length
    ? await selectIn<Record<string, unknown>>(matchIds, (chunk) =>
        db
          .from("multiplayer_match_players")
          .select(
            "match_id, user_id, display_name, score, correct_count, answered_count, duration_ms, rank, status, finished_at",
          )
          .in("match_id", chunk),
      )
    : [];
  const byMatch = new Map<string, Record<string, unknown>[]>();
  const participants = new Set<string>();
  for (const p of mpRows) {
    const mid = String(p.match_id);
    const list = byMatch.get(mid) ?? [];
    list.push(p);
    byMatch.set(mid, list);
    participants.add(String(p.user_id));
  }

  const matchList = matches.map((m) => {
    const players = (byMatch.get(String(m.id)) ?? []).sort((a, b) => {
      const ra = (a.rank as number | null) ?? 999;
      const rb = (b.rank as number | null) ?? 999;
      if (ra !== rb) return ra - rb;
      return (Number(b.score) || 0) - (Number(a.score) || 0);
    });
    const settings = (m.settings_snapshot ?? {}) as Record<string, unknown>;
    return {
      matchId: String(m.id),
      matchIndex: Number(m.match_index) || 1,
      status: String(m.status),
      startedAt: String(m.started_at),
      endedAt: (m.ended_at as string | null) ?? null,
      questionCount: Number(m.question_count) || 0,
      deckId: typeof settings.deckId === "string" ? settings.deckId : null,
      mode: typeof settings.mode === "string" ? settings.mode : "speedrun",
      content: settings.content && typeof settings.content === "object" ? settings.content : null,
      playerCount: players.length,
      me: historyMe(players.find((p) => p.user_id === caller.userId)),
      standings: players.map((p) => ({
        id: String(p.id ?? ""),
        match_id: p.match_id as string | undefined,
        user_id: (p.user_id as string | undefined) ?? undefined,
        display_name: p.display_name as string | undefined,
        displayName: p.display_name as string | undefined,
        score: Number(p.score) || 0,
        correct_count: Number(p.correct_count) || 0,
        answered_count: Number(p.answered_count) || 0,
        duration_ms: (p.duration_ms as number | null) ?? null,
        rank: (p.rank as number | null) ?? null,
        status: String(p.status ?? ""),
        finished_at: (p.finished_at as string | null) ?? null,
      })),
    };
  });

  const lastMatchAt = matchList.reduce<string | null>(
    (acc, m) => (m.endedAt && (!acc || m.endedAt > acc) ? m.endedAt : acc),
    null,
  );
  return json({
    room: {
      id: swept.id,
      name: swept.name,
      code: swept.code,
      status: swept.status,
      createdAt: swept.created_at,
      settings: swept.settings,
    },
    stats: {
      totalMatches: matchList.length,
      totalParticipants: participants.size,
      lastMatchAt,
    },
    matches: matchList,
  });
}

/** Match Details: full standings + per-question review for ONE match.
 *  Participant-only — a room member who didn't play that match gets 403. */
async function handleMatchDetail(
  db: SupabaseClient,
  caller: Caller,
  body: Record<string, unknown>,
) {
  if (!(await rateLimit(db, `match_detail:${caller.userId}`, 240, 60 * 60 * 1000))) {
    return err("rate_limited", "Too many history requests — try again later", 429);
  }
  const matchId = String(body.matchId ?? "");
  if (!isUuid(matchId)) return err("bad_request", "matchId must be a UUID");

  const { data: match } = await db
    .from("multiplayer_matches")
    .select("*")
    .eq("id", matchId)
    .maybeSingle();
  if (!match) return err("not_found", "Match not found", 404);

  const { data: meRow } = await db
    .from("multiplayer_match_players")
    .select("*")
    .eq("match_id", matchId)
    .eq("user_id", caller.userId)
    .maybeSingle();
  if (!meRow) {
    return err("not_a_participant", "You did not play in this match", 403);
  }

  const room = await getRoom(db, String(match.room_id));
  const players = await standings(db, matchId);
  const m = match as MatchRow;
  return json({
    match: {
      id: m.id,
      status: m.status,
      matchIndex: Number(m.match_index) || 1,
      seed: m.questions ? null : m.seed,
      questionCount: m.question_count,
      startedAt: m.started_at,
      endedAt: m.ended_at,
      settings: m.settings_snapshot,
      questions: m.questions ?? null,
      standings: players,
      me: meRow,
      review: m.status === "completed" ? await buildMatchReview(db, m, meRow.id) : null,
    },
    room: room ? { id: room.id, name: room.name, code: room.code, status: room.status } : null,
  });
}

/* ------------------------- progress & mistakes ---------------------------- */
// Personal learning aggregates over the same durable history. Both actions
// are strictly caller-scoped: stats read the caller's own match_players rows;
// mistakes read only answer rows belonging to the caller's match_players.

const STATS_MATCHES_MAX = 2000;
const MISTAKES_MATCHES_MAX = 500;
const MISTAKES_ANSWERS_MAX = 4000;
const MISTAKES_GROUPS_MAX = 150;
const STATS_TREND_MAX = 20;

/** Personal multiplayer statistics — computed server-side from completed
 *  matches only. Stored rank/score/correct/answered counts are authoritative;
 *  nothing is recalculated from live room state. */
async function handleMyStats(db: SupabaseClient, caller: Caller, body: Record<string, unknown>) {
  void body;
  if (!(await rateLimit(db, `my_stats:${caller.userId}`, 120, 60 * 60 * 1000))) {
    return err("rate_limited", "Too many requests — try again later", 429);
  }

  const { data: mps } = await db
    .from("multiplayer_match_players")
    .select("match_id, score, correct_count, answered_count, rank, status")
    .eq("user_id", caller.userId)
    .order("created_at", { ascending: false })
    .limit(STATS_MATCHES_MAX);
  const mine = (mps ?? []) as Record<string, unknown>[];
  if (mine.length === 0) {
    return json({ stats: null, byDeck: [], trend: [] });
  }

  const matchIds = [...new Set(mine.map((r) => String(r.match_id)))];
  const matches = await selectIn<Record<string, unknown>>(matchIds, (chunk) =>
    db
      .from("multiplayer_matches")
      .select("id, room_id, status, question_count, started_at, ended_at, settings_snapshot")
      .in("id", chunk),
  );
  const matchById = new Map(matches.map((m) => [String(m.id), m]));

  // one row per match — a user can only have one match_players row per match,
  // but keep the finished/highest-ranked row defensively if data ever dupes
  const meByMatch = new Map<string, Record<string, unknown>>();
  for (const r of mine) {
    const mid = String(r.match_id);
    const prev = meByMatch.get(mid);
    if (!prev) {
      meByMatch.set(mid, r);
      continue;
    }
    const prevRank = (prev.rank as number | null) ?? 999;
    const rank = (r.rank as number | null) ?? 999;
    if (rank < prevRank || (rank === prevRank && Number(r.score) > Number(prev.score))) {
      meByMatch.set(mid, r);
    }
  }

  interface Agg {
    matches: number;
    wins: number;
    podiums: number;
    scoreSum: number;
    bestScore: number;
    rankSum: number;
    rankCount: number;
    correct: number;
    answered: number;
    questions: number;
  }
  const blank = (): Agg => ({
    matches: 0,
    wins: 0,
    podiums: 0,
    scoreSum: 0,
    bestScore: 0,
    rankSum: 0,
    rankCount: 0,
    correct: 0,
    answered: 0,
    questions: 0,
  });
  const overall = blank();
  const byDeckMap = new Map<string, Agg>();
  const rooms = new Set<string>();
  const trend: Record<string, unknown>[] = [];

  for (const [mid, me] of meByMatch) {
    const m = matchById.get(mid);
    if (!m || m.status !== "completed") continue;
    const settings = (m.settings_snapshot ?? {}) as Record<string, unknown>;
    const deckId = typeof settings.deckId === "string" ? settings.deckId : "unknown";
    const rank = (me.rank as number | null) ?? null;
    const score = Number(me.score) || 0;
    const correct = Number(me.correct_count) || 0;
    const answered = Number(me.answered_count) || 0;
    const qCount = Number(m.question_count) || 0;

    for (const agg of [
      overall,
      byDeckMap.get(deckId) ?? byDeckMap.set(deckId, blank()).get(deckId)!,
    ]) {
      agg.matches += 1;
      if (rank === 1) agg.wins += 1;
      if (rank !== null && rank <= 3) agg.podiums += 1;
      agg.scoreSum += score;
      agg.bestScore = Math.max(agg.bestScore, score);
      if (rank !== null) {
        agg.rankSum += rank;
        agg.rankCount += 1;
      }
      agg.correct += correct;
      agg.answered += answered;
      agg.questions += qCount;
    }
    rooms.add(String(m.room_id));

    if (trend.length < STATS_TREND_MAX * 4) {
      trend.push({
        endedAt: (m.ended_at as string | null) ?? m.started_at,
        score,
        rank,
        correct,
        answered,
        deckId,
      });
    }
  }

  trend.sort((a, b) => String(b.endedAt).localeCompare(String(a.endedAt)));
  const trendTop = trend.slice(0, STATS_TREND_MAX);

  const finalize = (a: Agg) => ({
    matches: a.matches,
    wins: a.wins,
    podiums: a.podiums,
    winRate: a.matches > 0 ? a.wins / a.matches : null,
    avgScore: a.matches > 0 ? a.scoreSum / a.matches : null,
    bestScore: a.bestScore,
    avgRank: a.rankCount > 0 ? a.rankSum / a.rankCount : null,
    totalCorrect: a.correct,
    totalAnswered: a.answered,
    accuracy: a.answered > 0 ? a.correct / a.answered : null,
    questionsAvailable: a.questions,
  });

  return json({
    stats: {
      ...finalize(overall),
      roomsPlayed: rooms.size,
    },
    byDeck: [...byDeckMap.entries()].map(([deckId, a]) => ({ deckId, ...finalize(a) })),
    trend: trendTop,
  });
}

/** Aggregate the caller's incorrect multiplayer answers across completed
 *  matches, grouped by stable learning item (deckId + itemId + kind). Each
 *  group carries a self-contained practice question built from the stored
 *  sanitized question + server answer key — participants only. */
async function handleMyMistakes(db: SupabaseClient, caller: Caller, body: Record<string, unknown>) {
  void body;
  if (!(await rateLimit(db, `my_mistakes:${caller.userId}`, 120, 60 * 60 * 1000))) {
    return err("rate_limited", "Too many requests — try again later", 429);
  }

  const { data: mps } = await db
    .from("multiplayer_match_players")
    .select("id, match_id")
    .eq("user_id", caller.userId)
    .order("created_at", { ascending: false })
    .limit(MISTAKES_MATCHES_MAX);
  const mine = (mps ?? []) as Record<string, unknown>[];
  if (mine.length === 0) return json({ mistakes: [], total: 0 });

  const mpIds = mine.map((r) => String(r.id));

  // wrong answers only, newest first — chunked .in() over the caller's own
  // match_player ids (never another player's rows)
  const wrong: Record<string, unknown>[] = [];
  for (let i = 0; i < mpIds.length; i += 100) {
    const { data } = await db
      .from("multiplayer_match_answers")
      .select(
        "match_player_id, match_id, question_index, option_index, answer_text, is_correct, response_ms, created_at",
      )
      .in("match_player_id", mpIds.slice(i, i + 100))
      .eq("is_correct", false)
      .order("created_at", { ascending: false })
      .limit(Math.ceil(MISTAKES_ANSWERS_MAX / Math.ceil(mpIds.length / 100)));
    if (data) wrong.push(...(data as Record<string, unknown>[]));
    if (wrong.length >= MISTAKES_ANSWERS_MAX) break;
  }
  wrong.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  const capped = wrong.slice(0, MISTAKES_ANSWERS_MAX);
  if (capped.length === 0) return json({ mistakes: [], total: 0 });

  // only completed matches produce reviewable mistakes
  const answerMatchIds = [...new Set(capped.map((a) => String(a.match_id)))];
  const matches = await selectIn<Record<string, unknown>>(answerMatchIds, (chunk) =>
    db
      .from("multiplayer_matches")
      .select(
        "id, room_id, match_index, status, question_count, ended_at, settings_snapshot, questions, answer_key, seed",
      )
      .in("id", chunk),
  );
  const matchById = new Map(matches.map((m) => [String(m.id), m]));

  const roomIds = [...new Set(matches.map((m) => String(m.room_id)))];
  const rooms = await selectIn<Record<string, unknown>>(roomIds, (chunk) =>
    db.from("multiplayer_rooms").select("id, name, code").in("id", chunk),
  );
  const roomById = new Map(rooms.map((r) => [String(r.id), r]));

  interface Group {
    key: string;
    deckId: string;
    itemId: string;
    itemLabel: string;
    kind: string | null;
    prompt: string;
    promptHint: string | null;
    speak: string | null;
    /** typePrompt marks a Type Romaji practice question (typed input,
     *  no options) — mirrors the QuizQuestion fields the client needs. */
    typePrompt: string | null;
    options: string[];
    /** -1 for typed questions (no canonical option index) */
    answerIndex: number;
    answerLabel: string | null;
    /** typed questions: the server-validated accepted romaji set */
    typeAccepted: string[] | null;
    /** typed questions: canonical reveal string */
    typeCanonical: string | null;
    chosenLabel: string | null;
    /** typed questions: the player's last submitted text */
    chosenText: string | null;
    missCount: number;
    lastMissedAt: string;
    lastMatchId: string;
    roomName: string;
    roomCode: string;
  }
  const groups = new Map<string, Group>();

  for (const a of capped) {
    const match = matchById.get(String(a.match_id));
    if (!match || match.status !== "completed") continue;
    const qi = Number(a.question_index);
    const qs = Array.isArray(match.questions) ? (match.questions as Record<string, unknown>[]) : [];
    const q = qs[qi];
    if (!q || typeof q !== "object") continue;
    const key = matchAnswerKey(match as MatchRow);
    const keyEntry = key?.[qi];
    const isTypedQuestion = keyEntry?.t === "type";
    const answerIndex = typeof keyEntry?.i === "number" ? keyEntry.i : -1;
    const typeAccepted =
      isTypedQuestion && Array.isArray(keyEntry?.accepted)
        ? keyEntry.accepted.filter((v): v is string => typeof v === "string")
        : null;
    // a question is practiceable when it has a canonical MC answer or a
    // non-empty typed accepted set — never fabricate either
    if (!isTypedQuestion && answerIndex < 0) continue;
    if (isTypedQuestion && (!typeAccepted || typeAccepted.length === 0)) continue;
    const opts = Array.isArray(q.options) ? (q.options as unknown[]).map(String) : [];
    const oi =
      a.option_index === null || a.option_index === undefined ? null : Number(a.option_index);
    const submittedText =
      a.answer_text === null || a.answer_text === undefined
        ? null
        : String(a.answer_text).slice(0, 100);
    const settings = (match.settings_snapshot ?? {}) as Record<string, unknown>;
    const deckId = typeof settings.deckId === "string" ? settings.deckId : "unknown";
    const itemId = typeof q.itemId === "string" ? q.itemId : `q${qi}`;
    const kind = typeof q.kind === "string" ? q.kind : null;
    const groupKey = `${deckId}|${itemId}|${kind ?? ""}`;
    const room = roomById.get(String(match.room_id));
    const createdAt = String(a.created_at ?? "");
    // latest miss drives the practice payload — prompt/options/accepted set
    // and the most recent submitted answer are all refreshed together
    const payload = {
      deckId,
      itemId,
      itemLabel: typeof q.itemLabel === "string" ? q.itemLabel : itemId,
      kind,
      prompt: typeof q.prompt === "string" ? q.prompt : "",
      promptHint: typeof q.promptHint === "string" ? q.promptHint : null,
      speak: typeof q.speak === "string" ? q.speak : null,
      typePrompt: typeof q.typePrompt === "string" ? q.typePrompt : null,
      options: opts,
      answerIndex,
      answerLabel: typeof keyEntry?.label === "string" ? keyEntry.label : null,
      typeAccepted,
      typeCanonical: isTypedQuestion ? (keyEntry?.label ?? null) : null,
      chosenLabel: isTypedQuestion ? null : oi === null ? null : (opts[oi] ?? null),
      chosenText: isTypedQuestion ? submittedText : null,
      lastMissedAt: createdAt,
      lastMatchId: String(match.id),
      roomName: String(room?.name ?? "Room"),
      roomCode: String(room?.code ?? ""),
    };
    const existing = groups.get(groupKey);
    if (existing) {
      existing.missCount += 1;
      if (createdAt > existing.lastMissedAt) Object.assign(existing, payload);
      continue;
    }
    groups.set(groupKey, {
      key: groupKey,
      missCount: 1,
      ...payload,
    });
  }

  const mistakes = [...groups.values()]
    .sort((a, b) => b.lastMissedAt.localeCompare(a.lastMissedAt))
    .slice(0, MISTAKES_GROUPS_MAX);
  return json({ mistakes, total: groups.size });
}

/* ---------------------------------- router ------------------------------- */

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return err("method_not_allowed", "POST only", 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const db = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return err("bad_request", "Invalid JSON body");
  }
  const action = typeof body.action === "string" ? body.action : "";
  if (!ACTIONS.has(action)) return err("unknown_action", `Unknown action: ${action}`);

  const caller = await authenticate(req, db);
  if (caller instanceof Response) return caller;

  try {
    switch (action) {
      case "create_room":
        return await handleCreateRoom(db, caller, body);
      case "preview_room":
        return await handlePreviewRoom(db, body, req);
      case "join_room":
        return await handleJoinRoom(db, caller, body, req);
      case "room_state":
        return await handleRoomState(db, caller, body);
      case "leave_room":
        return await handleLeaveRoom(db, caller, body);
      case "set_ready":
        return await handleSetReady(db, caller, body);
      case "heartbeat":
        return await handleHeartbeat(db, caller, body);
      case "update_settings":
        return await handleUpdateSettings(db, caller, body);
      case "start_match":
        return await handleStartMatch(db, caller, body);
      case "submit_answer":
        return await handleSubmitAnswer(db, caller, body);
      case "finish_match":
        return await handleFinishMatch(db, caller, body);
      case "surrender_match":
        return await handleSurrenderMatch(db, caller, body);
      case "match_state":
        return await handleMatchState(db, caller, body);
      case "rematch":
        return await handleRematch(db, caller, body);
      case "my_matches":
        return await handleMyMatches(db, caller, body);
      case "room_history":
        return await handleRoomHistory(db, caller, body);
      case "match_detail":
        return await handleMatchDetail(db, caller, body);
      case "my_stats":
        return await handleMyStats(db, caller, body);
      case "my_mistakes":
        return await handleMyMistakes(db, caller, body);
      case "end_match":
        return await handleFinishMatch(db, caller, body);
      default:
        return err("unknown_action", `Unknown action: ${action}`);
    }
  } catch (e) {
    console.error("rooms-api error", action, e);
    return err("internal", "Internal server error", 500);
  }
});
