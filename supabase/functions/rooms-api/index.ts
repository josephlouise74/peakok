// rooms-api — backend for Pekok Nihongo multiplayer rooms.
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

const DECK_IDS = new Set(["hiragana", "katakana", "kanji-n5", "vocab-opposites"]);
const SPEEDRUN_COUNTS: Record<string, number> = {
  hiragana: 20,
  katakana: 20,
  "kanji-n5": 10,
  "vocab-opposites": 20,
};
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
  "end_match",
  "match_state",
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
}

async function authenticate(req: Request, db: SupabaseClient): Promise<Caller | Response> {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return err("unauthorized", "Missing access token", 401);
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) return err("unauthorized", "Invalid or expired session", 401);
  return { userId: data.user.id, isAnonymous: data.user.is_anonymous === true };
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

async function latestMatch(db: SupabaseClient, roomId: string) {
  const { data } = await db
    .from("multiplayer_matches")
    .select("*")
    .eq("room_id", roomId)
    .order("match_index", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data as {
    id: string;
    status: string;
    seed: string;
    question_count: number;
    started_at: string;
    ended_at: string | null;
    settings_snapshot: Record<string, unknown>;
  } | null;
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

async function finalizeMatch(db: SupabaseClient, matchId: string) {
  const { data: match } = await db
    .from("multiplayer_matches")
    .select("*")
    .eq("id", matchId)
    .maybeSingle();
  if (!match || match.status !== "in_progress") return;

  const { data: players } = await db
    .from("multiplayer_match_players")
    .select("*")
    .eq("match_id", matchId);
  const endedAt = new Date().toISOString();

  // rank: score desc, earlier finish, then name
  const sorted = [...(players ?? [])].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const fa = a.finished_at ? new Date(a.finished_at).getTime() : Number.MAX_SAFE_INTEGER;
    const fb = b.finished_at ? new Date(b.finished_at).getTime() : Number.MAX_SAFE_INTEGER;
    if (fa !== fb) return fa - fb;
    return a.display_name.localeCompare(b.display_name);
  });

  for (let i = 0; i < sorted.length; i++) {
    const p = sorted[i];
    const duration = p.finished_at
      ? Math.max(0, new Date(p.finished_at).getTime() - new Date(match.started_at).getTime())
      : null;
    await db
      .from("multiplayer_match_players")
      .update({
        rank: i + 1,
        status: p.status === "active" ? "forfeited" : p.status,
        duration_ms: duration ?? p.duration_ms,
      })
      .eq("id", p.id);

    // write solo-style history row for non-anonymous players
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
              rank: i + 1,
            },
            result: { kind: "multiplayer", rank: i + 1, matchId: match.id },
            score: p.score,
            answered_count: p.answered_count,
            correct_count: p.correct_count,
            questions_total: match.question_count,
            duration_ms: duration,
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
}

/* --------------------------------- actions ------------------------------- */

async function handleCreateRoom(db: SupabaseClient, caller: Caller, body: Record<string, unknown>) {
  if (!(await rateLimit(db, `create:${caller.userId}`, 10, 24 * 60 * 60 * 1000))) {
    return err("rate_limited", "Too many rooms created — try again later", 429);
  }
  const name = sanitizeName(body.name, MAX_NAME);
  if (!name) return err("invalid_name", "Room name is required (max 40 chars)");

  const deckId = typeof body.deckId === "string" ? body.deckId : "hiragana";
  if (!DECK_IDS.has(deckId)) return err("invalid_deck", "Unsupported deck");

  const maxPlayers = Math.min(MAX_PLAYERS, Math.max(MIN_PLAYERS, Number(body.maxPlayers) || 4));
  const requestedCount = Number(body.questionCount);
  // clamp to the deck's speedrun maximum (mirrors src/game/mpQuestions.ts)
  const questionCount = Math.min(
    ALLOWED_QUESTION_COUNTS.has(requestedCount) ? requestedCount : 20,
    SPEEDRUN_COUNTS[deckId] ?? 20,
  );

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
        settings: { mode: "speedrun", deckId, questionCount, maxPlayers },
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
      if (again)
        return json({
          room: publicRoom(swept),
          member: publicMember(again, caller.userId),
          rejoined: true,
        });
    }
    return err("db_error", "Could not join room", 500);
  }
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
  const match = await latestMatch(db, room.id);
  let matchInfo = null;
  if (match && (room.status === "in_progress" || room.status === "completed")) {
    const players = await standings(db, match.id);
    const { data: meRow } = await db
      .from("multiplayer_match_players")
      .select("*")
      .eq("match_id", match.id)
      .eq("room_player_id", member.id)
      .maybeSingle();
    matchInfo = {
      id: match.id,
      status: match.status,
      seed: match.seed,
      questionCount: match.question_count,
      startedAt: match.started_at,
      endedAt: match.ended_at,
      settings: match.settings_snapshot,
      standings: players,
      me: meRow ?? null,
    };
  }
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

  const settingsPatch: Record<string, unknown> = {};
  const roomPatch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (typeof body.name === "string") {
    const name = sanitizeName(body.name, MAX_NAME);
    if (!name) return err("invalid_name", "Room name is required (max 40 chars)");
    roomPatch.name = name;
  }
  if (typeof body.maxPlayers === "number") {
    settingsPatch.maxPlayers = Math.min(
      MAX_PLAYERS,
      Math.max(MIN_PLAYERS, Math.trunc(body.maxPlayers)),
    );
  }
  if (typeof body.questionCount === "number" && ALLOWED_QUESTION_COUNTS.has(body.questionCount)) {
    settingsPatch.questionCount = body.questionCount;
  }
  if (typeof body.deckId === "string" && DECK_IDS.has(body.deckId)) {
    settingsPatch.deckId = body.deckId;
  }
  if (Object.keys(settingsPatch).length > 0) {
    roomPatch.settings = { ...(room.settings as Record<string, unknown>), ...settingsPatch };
  }
  if (Object.keys(roomPatch).length === 1)
    return err("nothing_to_update", "No valid settings provided");
  await db.from("multiplayer_rooms").update(roomPatch).eq("id", room.id);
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
  const deckId = String(settings.deckId ?? "hiragana");
  const questionCount = Number(settings.questionCount) || SPEEDRUN_COUNTS[deckId] || 20;
  const seed = randomSeed();
  const now = new Date();

  // idempotent: if a match already exists for this room+index, return it
  const { data: existing } = await db
    .from("multiplayer_matches")
    .select("*")
    .eq("room_id", room.id)
    .eq("match_index", 1)
    .maybeSingle();
  if (existing) {
    return json({
      match: {
        id: existing.id,
        seed: existing.seed,
        questionCount: existing.question_count,
        startedAt: existing.started_at,
      },
      room: publicRoom(room),
    });
  }

  const { data: match, error } = await db
    .from("multiplayer_matches")
    .insert({
      room_id: room.id,
      match_index: 1,
      seed,
      status: "in_progress",
      settings_snapshot: settings,
      question_count: questionCount,
      started_at: now.toISOString(),
    })
    .select("*")
    .single();
  if (error) return err("db_error", "Could not start match", 500);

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
      seed,
      starts_at: now.toISOString(),
      updated_at: now.toISOString(),
      expires_at: new Date(now.getTime() + MATCH_HARD_CAP_MS).toISOString(),
    })
    .eq("id", room.id);

  return json({
    match: {
      id: match.id,
      seed: match.seed,
      questionCount: match.question_count,
      startedAt: match.started_at,
    },
    room: publicRoom({ ...room, status: "in_progress", seed, starts_at: now.toISOString() }),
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
      seed: match.seed,
      questionCount: match.question_count,
      startedAt: match.started_at,
      endedAt: match.ended_at,
      settings: match.settings_snapshot,
    },
    standings: players,
    me: meRow ?? null,
  });
}

async function handleSubmitAnswer(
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
  if (match.status !== "in_progress") return err("match_over", "Match is not in progress", 409);

  // caller must be an active member of the match's room
  const { data: room } = await db
    .from("multiplayer_rooms")
    .select("id")
    .eq("id", match.room_id)
    .maybeSingle();
  if (!room) return err("not_found", "Room not found", 404);
  const member = await getMember(db, match.room_id, caller.userId);
  if (!member) return err("not_a_member", "You are not in this room", 403);
  // disconnected past grace → answers no longer accepted
  if (
    Date.now() - new Date(member.last_seen_at).getTime() > DISCONNECT_GRACE_MS &&
    member.status !== "finished"
  ) {
    return err("disconnected", "Rejoin the room to continue", 409);
  }

  const { data: mp } = await db
    .from("multiplayer_match_players")
    .select("*")
    .eq("match_id", matchId)
    .eq("user_id", caller.userId)
    .maybeSingle();
  if (!mp) return err("not_in_match", "You are not in this match", 403);
  if (mp.status !== "active") return err("not_active", "Your match entry is closed", 409);

  const qi = Number(body.questionIndex);
  const optionIndex =
    body.optionIndex === null || body.optionIndex === undefined ? null : Number(body.optionIndex);
  const isCorrect = body.isCorrect === true;
  const responseMs = Math.round(Number(body.responseMs));

  if (!Number.isInteger(qi) || qi < 0 || qi >= match.question_count) {
    return err("invalid_question", "Invalid question index");
  }
  if (
    optionIndex !== null &&
    (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex > 7)
  ) {
    return err("invalid_option", "Invalid option index");
  }
  if (!Number.isFinite(responseMs) || responseMs < 0 || responseMs > MAX_RESPONSE_MS) {
    return err("invalid_timing", "Invalid response time");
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

  const points = isCorrect ? speedrunPoints(responseMs) : 0;
  const { error: aErr } = await db.from("multiplayer_match_answers").insert({
    match_id: matchId,
    match_player_id: mp.id,
    question_index: qi,
    option_index: optionIndex,
    is_correct: isCorrect,
    response_ms: responseMs,
    points,
  });
  if (aErr) {
    if (aErr.code === "23505") return err("duplicate", "Answer already recorded", 409);
    return err("db_error", "Could not record answer", 500);
  }

  const answered = mp.answered_count + 1;
  const correct = mp.correct_count + (isCorrect ? 1 : 0);
  const score = mp.score + points;
  const finished = answered >= match.question_count;
  const { data: updated } = await db
    .from("multiplayer_match_players")
    .update({
      answered_count: answered,
      correct_count: correct,
      score,
      status: finished ? "finished" : "active",
      finished_at: finished ? new Date().toISOString() : null,
    })
    .eq("id", mp.id)
    .select("*")
    .single();

  // room member status mirrors match progress
  await db
    .from("multiplayer_room_players")
    .update({ status: finished ? "finished" : "active", last_seen_at: new Date().toISOString() })
    .eq("id", member.id);

  // auto-complete when everyone active has finished
  if (finished) {
    const { data: all } = await db
      .from("multiplayer_match_players")
      .select("status")
      .eq("match_id", matchId);
    const pending = (all ?? []).filter((p) => p.status === "active").length;
    if (pending === 0) await finalizeMatch(db, matchId);
  }

  const board = await standings(db, matchId);
  return json({
    ok: true,
    player: updated,
    finished,
    standings: board,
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
    await finalizeMatch(db, matchId);
    return json({ ok: true, completed: true });
  }

  if (mp.status === "active") {
    await db
      .from("multiplayer_match_players")
      .update({
        status: "finished",
        finished_at: new Date().toISOString(),
        duration_ms: Math.max(0, Date.now() - new Date(match.started_at).getTime()),
      })
      .eq("id", mp.id);
    await db.from("multiplayer_room_players").update({ status: "finished" }).eq("id", member.id);
    const { data: all } = await db
      .from("multiplayer_match_players")
      .select("status")
      .eq("match_id", matchId);
    if ((all ?? []).every((p) => p.status !== "active")) await finalizeMatch(db, matchId);
  }
  return json({ ok: true });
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
      case "match_state":
        return await handleMatchState(db, caller, body);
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
