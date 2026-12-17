"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import {
  ChevronRight,
  Copy,
  Crown,
  GraduationCap,
  History,
  LogOut,
  Play,
  RefreshCw,
  RotateCcw,
  Share2,
  UserPlus,
  Users,
  WifiOff,
} from "lucide-react";
import type { AppAction } from "../../types";
import { getDeck } from "../../data/decks";
import { getSiteUrl } from "../../game/siteUrl";
import {
  describeMpContent,
  mpModeLabel,
  resolveMatchQuestions,
  resolveMpQuestionCount,
  type MpPublicQuestion,
} from "../../game/mpQuestions";
import {
  mpApi,
  normalizeMatch,
  normalizeMatchPlayer,
  normalizeMember,
  normalizeRoom,
  surrenderMatch,
  MpApiError,
  type MpMatchInfo,
  type MpMatchPlayer,
  type MpMember,
  type MpRoom,
  type MpRoomPreview,
  type MpRoomState,
} from "../../game/mpApi";
import { getMpIdentity, type MpIdentity } from "../../game/mpSession";
import { practiceSetsFromDetail, stashMpPractice } from "../../game/mpPractice";
import { MpLiveStandings } from "./MpLiveStandings";
import {
  matchOutcome,
  MpQuestionReview,
  MpResultsOverview,
  MpResultsPerformance,
  MpResultsStandings,
  reviewHasTiming,
} from "./MpMatchResults";
import { MpConfigFields, type MpGameConfig } from "./MpConfigFields";

export interface MpAuth {
  user: { id: string } | null;
  client: SupabaseClient | null;
  configured: boolean;
  loading: boolean;
}

export interface MpAnswerRecord {
  itemId: string;
  itemLabel: string;
  isCorrect: boolean;
  kind?: "meaning" | "reading";
  originDeckId?: string;
}

interface MultiplayerScreenProps {
  dispatch: (action: AppAction) => void;
  auth: MpAuth;
  /** Credits solo progress (seen/mastery) for a finished match's answers. */
  onMpAnswers?: (deckId: string, records: MpAnswerRecord[]) => void;
}

type View = "home" | "create" | "join" | "lobby" | "match" | "results";

const ROOM_STORAGE_PREFIX = "pekok-mp-room:";

function roomStorageKey(userId: string) {
  return `${ROOM_STORAGE_PREFIX}${userId}`;
}

// Module-scope clock read — keeps react-hooks/purity happy inside async
// resync paths where an inline Date.now() would be flagged as render-impure.
function currentTimeMs(): number {
  return Date.now();
}

function loadStoredRoom(userId: string): { roomId: string; code: string } | null {
  try {
    const raw = window.localStorage.getItem(roomStorageKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { roomId?: string; code?: string };
    return parsed.roomId && parsed.code ? { roomId: parsed.roomId, code: parsed.code } : null;
  } catch {
    return null;
  }
}

function storeRoom(userId: string, room: { id: string; code: string }) {
  try {
    window.localStorage.setItem(
      roomStorageKey(userId),
      JSON.stringify({ roomId: room.id, code: room.code }),
    );
  } catch {
    // best-effort
  }
}

function clearStoredRoom(userId: string) {
  try {
    window.localStorage.removeItem(roomStorageKey(userId));
  } catch {
    // best-effort
  }
}

const RECENT_ROOMS_PREFIX = "pekok-mp-recent:";
const RECENT_ROOMS_MAX = 5;

interface RecentRoom {
  roomId: string;
  code: string;
  name: string;
  at: number;
}

function recentRoomsKey(userId: string) {
  return `${RECENT_ROOMS_PREFIX}${userId}`;
}

function loadRecentRooms(userId: string): RecentRoom[] {
  try {
    const raw = window.localStorage.getItem(recentRoomsKey(userId));
    const parsed = raw ? (JSON.parse(raw) as RecentRoom[]) : [];
    return Array.isArray(parsed) ? parsed.filter((r) => r?.roomId && r?.code) : [];
  } catch {
    return [];
  }
}

function saveRecentRooms(userId: string, rooms: RecentRoom[]) {
  try {
    window.localStorage.setItem(recentRoomsKey(userId), JSON.stringify(rooms));
  } catch {
    // best-effort
  }
}

function pushRecentRoom(userId: string, room: { id: string; code: string; name: string }) {
  const rest = loadRecentRooms(userId).filter((r) => r.roomId !== room.id);
  saveRecentRooms(
    userId,
    [{ roomId: room.id, code: room.code, name: room.name, at: Date.now() }, ...rest].slice(
      0,
      RECENT_ROOMS_MAX,
    ),
  );
}

function removeRecentRoom(userId: string, roomId: string) {
  saveRecentRooms(
    userId,
    loadRecentRooms(userId).filter((r) => r.roomId !== roomId),
  );
}

function inviteUrl(code: string): string {
  return `${getSiteUrl()}/?room=${encodeURIComponent(code)}`;
}

function apiMessage(e: unknown): string {
  if (e instanceof MpApiError) return e.message;
  return e instanceof Error ? e.message : "Something went wrong";
}

function memberName(m: Pick<MpMember, "displayName">) {
  return m.displayName;
}

function memberStatusLabel(m: Pick<MpMember, "status" | "isReady">): string {
  if (m.status === "disconnected") return "away";
  if (m.isReady) return "ready";
  if (m.status === "active") return "in match";
  if (m.status === "finished") return "done";
  if (m.status === "surrendered") return "surrendered";
  if (m.status === "forfeited") return "forfeited";
  if (m.status === "joined") return "waiting";
  return m.status;
}

function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/* ------------------------- verdict sound + haptics ------------------------ */

let verdictAudioCtx: AudioContext | null = null;

function playVerdictSound(correct: boolean) {
  try {
    verdictAudioCtx ??= new AudioContext();
    const ctx = verdictAudioCtx;
    if (ctx.state === "suspended") void ctx.resume();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(correct ? 660 : 220, now);
    if (correct) osc.frequency.exponentialRampToValueAtTime(880, now + 0.09);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.05, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + (correct ? 0.22 : 0.3));
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.32);
  } catch {
    // audio unavailable — stay silent
  }
  try {
    navigator.vibrate?.(correct ? 18 : [25, 45, 25]);
  } catch {
    // haptics unsupported
  }
}

export function MultiplayerScreen({ dispatch, auth, onMpAnswers }: MultiplayerScreenProps) {
  const [view, setView] = useState<View>("home");
  const [identity, setIdentity] = useState<MpIdentity | null>(null);
  const [identityError, setIdentityError] = useState<string | null>(null);
  const [room, setRoom] = useState<MpRoom | null>(null);
  const [me, setMe] = useState<MpMember | null>(null);
  const [members, setMembers] = useState<MpMember[]>([]);
  const [match, setMatch] = useState<MpMatchInfo | null>(null);
  const [standings, setStandings] = useState<MpMatchPlayer[]>([]);
  const [myPlayer, setMyPlayer] = useState<MpMatchPlayer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [resultCopied, setResultCopied] = useState(false);
  const [recentRooms, setRecentRooms] = useState<RecentRoom[]>([]);
  // display names of peers who have a pick in-flight (presence payload)
  const [answeringNames, setAnsweringNames] = useState<string[]>([]);
  const [channelStatus, setChannelStatus] = useState<string>("connecting");

  // create form
  const [roomName, setRoomName] = useState("");
  const [passcode, setPasscode] = useState("");
  const [createConfig, setCreateConfig] = useState<MpGameConfig>({
    mode: "speedrun",
    deckId: "hiragana",
    content: {},
    questionCount: 20,
  });
  const [maxPlayers, setMaxPlayers] = useState(4);
  const [requireReady, setRequireReady] = useState(false);
  // host lobby settings editor
  const [editingSettings, setEditingSettings] = useState(false);
  const [editConfig, setEditConfig] = useState<MpGameConfig | null>(null);

  // join form
  const [joinCode, setJoinCode] = useState("");
  const [joinPasscode, setJoinPasscode] = useState("");
  const [joinName, setJoinName] = useState("");
  const [preview, setPreview] = useState<MpRoomPreview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  // match state
  const [questions, setQuestions] = useState<MpPublicQuestion[]>([]);
  const [qIndex, setQIndex] = useState(0);
  const [qStart, setQStart] = useState(0);
  const [answerLog, setAnswerLog] = useState<MpAnswerRecord[]>([]);
  const [lastPick, setLastPick] = useState<{
    correct: boolean;
    label: string;
    accepted?: string[] | null;
    /** server-derived score delta for this answer (null if player row absent) */
    points?: number | null;
    /** client-measured response time, shown as feedback only */
    responseMs?: number;
  } | null>(null);
  const [finishedWaiting, setFinishedWaiting] = useState(false);
  const [answering, setAnswering] = useState(false);
  // local acknowledgement shown the instant a pick is made — the server
  // verdict (correct/incorrect) is only shown after submit_answer returns.
  const [pendingPick, setPendingPick] = useState<{
    qi: number;
    optionIndex: number | null;
  } | null>(null);
  // typeRomaji draft + last submitted text (shown in the pending/feedback UI)
  const [typedDraft, setTypedDraft] = useState("");
  // surrender flow: two-step inline confirm, then read-only spectate
  const [surrenderConfirm, setSurrenderConfirm] = useState(false);
  // host force-end flow: same two-step pattern — ends the match for everyone
  const [endMatchConfirm, setEndMatchConfirm] = useState(false);
  // 3-2-1-GO: server-time instant (ms epoch) when question input unlocks.
  // Anchored to match.startedAt so all players unlock together; null = live.
  const [countdownGoAt, setCountdownGoAt] = useState<number | null>(null);

  const channelRef = useRef<RealtimeChannel | null>(null);
  const pollRef = useRef<number | null>(null);
  const pollInflightRef = useRef(false);
  const identityRef = useRef<MpIdentity | null>(null);
  const meRef = useRef<MpMember | null>(null);
  const roomRef = useRef<MpRoom | null>(null);
  const matchRef = useRef<MpMatchInfo | null>(null);
  const myPlayerRef = useRef<MpMatchPlayer | null>(null);
  const viewRef = useRef<View>("home");
  const questionsRef = useRef<MpPublicQuestion[]>([]);
  const answerLogRef = useRef<MpAnswerRecord[]>([]);
  const submittedRef = useRef(false);
  const resultsRecordedRef = useRef(false);
  // countdown runs once per match id (rematch gets a fresh id → runs again)
  const countdownMatchRef = useRef<string | null>(null);
  // ordering guard for server standings/match_end broadcasts (ISO `t`)
  const standingsTRef = useRef(0);
  // server-clock offset (serverTime − client now) for drift-free elapsed time
  const [serverOffset, setServerOffset] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    identityRef.current = identity;
    meRef.current = me;
    roomRef.current = room;
    matchRef.current = match;
    myPlayerRef.current = myPlayer;
    viewRef.current = view;
    questionsRef.current = questions;
    answerLogRef.current = answerLog;
  });

  /* ------------------------------ identity -------------------------------- */

  useEffect(() => {
    let alive = true;
    if (auth.loading) return;
    getMpIdentity({ user: auth.user, client: auth.client })
      .then((id) => {
        if (!alive) return;
        if (!id) {
          setIdentityError(
            "Multiplayer is unavailable — Supabase is not configured on this build.",
          );
          return;
        }
        setIdentity(id);
      })
      .catch(() => alive && setIdentityError("Could not establish a multiplayer session."));
    return () => {
      alive = false;
    };
  }, [auth.user, auth.client, auth.loading]);

  /* --------------------------- room state sync ---------------------------- */

  const applyRoomState = useCallback((s: MpRoomState) => {
    setRoom(s.room);
    setMe(s.member);
    setMembers(s.members);
    setMatch(s.match);
    if (s.match?.standings) setStandings(s.match.standings);
    if (s.match?.me) setMyPlayer(s.match.me);
  }, []);

  const recordResultsOnce = useCallback(() => {
    if (resultsRecordedRef.current || answerLogRef.current.length === 0) return;
    resultsRecordedRef.current = true;
    const deckId = matchRef.current?.settings.deckId ?? roomRef.current?.settings.deckId;
    if (deckId) onMpAnswers?.(deckId, answerLogRef.current);
  }, [onMpAnswers]);

  /** Clear all match-scoped ephemeral state — questions, answers, verdicts,
   *  players, standings, lobby editing. Runs whenever the room transitions
   *  between matches (rematch, new match start, room change) so no stale
   *  question/answer/score state can leak into the next match. Deliberately
   *  leaves countdownGoAt alone: the countdown is keyed by match.id and
   *  re-anchors itself, and clearing it would rob the host of their own
   *  match_start broadcast echo. */
  const resetMatchState = useCallback(() => {
    setMatch(null);
    setMyPlayer(null);
    setQuestions([]);
    setQIndex(0);
    setAnswerLog([]);
    setLastPick(null);
    setPendingPick(null);
    setTypedDraft("");
    setFinishedWaiting(false);
    setSurrenderConfirm(false);
    setStandings([]);
    setEditingSettings(false);
    setEditConfig(null);
    submittedRef.current = false;
    resultsRecordedRef.current = false;
  }, []);

  /** results/match → room lobby (rematch reset or room-state reconciliation).
   *  Records the finished match's answers BEFORE wiping them. */
  const enterLobby = useCallback(() => {
    recordResultsOnce();
    resetMatchState();
    setView("lobby");
  }, [recordResultsOnce, resetMatchState]);

  /** lobby/results/stale-match → a (possibly new) in-progress match. The
   *  authoritative match block comes from room_state; questions reload via
   *  the resume effect because resetMatchState emptied the question list. */
  const enterMatch = useCallback(
    (s: MpRoomState) => {
      recordResultsOnce();
      resetMatchState();
      setMatch(s.match);
      setMyPlayer(s.match?.me ?? null);
      setStandings(s.match?.standings ?? []);
      setView("match");
    },
    [recordResultsOnce, resetMatchState],
  );

  const refreshState = useCallback(async () => {
    const id = identityRef.current;
    const r = roomRef.current;
    if (!id || !r) return;
    try {
      const raw = await mpApi<Record<string, unknown>>(id.client, {
        action: "room_state",
        roomId: r.id,
      });
      const s: MpRoomState = {
        room: normalizeRoom(raw.room as Record<string, unknown>),
        member: normalizeMember(raw.member as Record<string, unknown>),
        members: (raw.members as Record<string, unknown>[]).map(normalizeMember),
        match: raw.match ? normalizeMatch(raw.match as Record<string, unknown>) : null,
        serverTime: String(raw.serverTime ?? ""),
      };
      const offset = Date.parse(s.serverTime) - Date.now();
      if (Number.isFinite(offset)) setServerOffset(offset);
      applyRoomState(s);
      if (s.room.status === "cancelled" || s.room.status === "expired") {
        clearStoredRoom(id.userId);
        setRoom(null);
        setView("home");
      } else if (s.room.status === "completed") {
        recordResultsOnce();
        setView("results");
      } else if (s.room.status === "in_progress" && s.match) {
        // lobby→match, results→match (fast rematch+restart), and a NEW match
        // id arriving while still on the old match view all funnel here —
        // enterMatch resets stale questions/answers/score first.
        if (viewRef.current !== "match" || matchRef.current?.id !== s.match.id) {
          enterMatch(s);
        }
      } else if (
        (s.room.status === "waiting" || s.room.status === "starting") &&
        (viewRef.current === "results" || viewRef.current === "match")
      ) {
        // rematch reset (or reconciliation after a missed broadcast): the
        // room is back in the lobby — don't leave players on a dead results
        // or question screen.
        enterLobby();
      }
    } catch (e) {
      if (e instanceof MpApiError && (e.code === "not_a_member" || e.code === "not_found")) {
        clearStoredRoom(id.userId);
        setRoom(null);
        setView("home");
      }
    }
  }, [applyRoomState, recordResultsOnce, enterMatch, enterLobby]);

  /* ------------------------------ channel --------------------------------- */

  useEffect(() => {
    const id = identity;
    const r = room;
    if (!id || !r) return;

    const channel = id.client.channel(r.id, { config: { private: true } });
    channelRef.current = channel;

    channel
      .on("broadcast", { event: "lobby" }, ({ payload }) => {
        const p = payload as { state?: MpRoomState };
        if (p.state) {
          // the sender's payload carries THEIR isSelf/member — re-derive ours
          // locally so peers never adopt the wrong "you"/ready/role state
          const s = p.state;
          const myId = meRef.current?.id;
          applyRoomState({
            ...s,
            member: s.members.find((m) => m.id === myId) ?? s.member,
            members: s.members.map((m) => ({ ...m, isSelf: m.id === myId })),
          });
          // mirror the poll-path transitions: a rematch lobby broadcast must
          // pull results/match viewers back to the lobby, and an in-progress
          // broadcast must pull lobby/results viewers into the new match.
          const st = s.room?.status;
          const v = viewRef.current;
          if (
            st === "in_progress" &&
            s.match &&
            (v !== "match" || matchRef.current?.id !== s.match.id)
          ) {
            enterMatch(s);
          } else if (
            (st === "waiting" || st === "starting") &&
            (v === "results" || v === "match")
          ) {
            enterLobby();
          } else if (st === "completed" && v === "match") {
            recordResultsOnce();
            setView("results");
          }
        }
      })
      .on("broadcast", { event: "match_start" }, ({ payload }) => {
        const p = payload as { match?: Record<string, unknown> };
        if (p.match) {
          // Same match we already loaded (the host's own broadcast echo, or a
          // duplicate delivery): resetting here would wipe the question list
          // without retriggering the resume effect (match.id is unchanged),
          // leaving a blank match screen. Just make sure we're in match view.
          if (matchRef.current?.id === String(p.match.id)) {
            setView("match");
            return;
          }
          // fresh match — drop the previous match's questions/answers/score so
          // a rematch can never render stale content or block input via a
          // terminal myPlayer.status carried over from match N-1. countdownGoAt
          // is preserved: it is keyed by match.id and re-anchors on its own.
          resetMatchState();
          setMatch(
            normalizeMatch({
              ...p.match,
              status: "in_progress",
              settings: r.settings,
              endedAt: null,
              standings: [],
              me: null,
            }),
          );
          setView("match");
        }
      })
      .on("broadcast", { event: "standings" }, ({ payload }) => {
        const p = payload as { standings?: Record<string, unknown>[]; t?: string };
        const t = Date.parse(p.t ?? "") || 0;
        if (t && t < standingsTRef.current) return; // stale — a newer board already applied
        if (t) standingsTRef.current = t;
        if (Array.isArray(p.standings)) {
          setStandings(p.standings.map(normalizeMatchPlayer));
        }
      })
      .on("presence", { event: "sync" }, () => {
        const state = channel.presenceState() as unknown as Record<string, Record<string, unknown>>;
        const names = new Set<string>();
        for (const topic of Object.values(state)) {
          for (const entry of Object.values(topic)) {
            // presenceState shape varies by realtime-js version: values are
            // either payload objects or arrays of { payload } wrappers
            const items = Array.isArray(entry) ? entry : [entry];
            for (const it of items) {
              const rec = it as { payload?: Record<string, unknown> } & Record<string, unknown>;
              const p = (rec.payload ?? rec) as { name?: string; answering?: boolean };
              if (p?.answering === true && typeof p.name === "string") names.add(p.name);
            }
          }
        }
        setAnsweringNames([...names]);
      })
      .on("broadcast", { event: "match_end" }, ({ payload }) => {
        const p = payload as {
          standings?: Record<string, unknown>[];
          match?: Record<string, unknown>;
          t?: string;
        };
        const t = Date.parse(p.t ?? "") || 0;
        if (t && t < standingsTRef.current) return;
        if (t) standingsTRef.current = t;
        if (Array.isArray(p.standings)) {
          setStandings(p.standings.map(normalizeMatchPlayer));
        }
        if (p.match)
          setMatch((m) =>
            m ? { ...m, status: "completed", endedAt: p.match!.endedAt as string } : m,
          );
        recordResultsOnce();
        setView("results");
        // pull room_state so the per-question review payload arrives now
        // instead of waiting for the next reconciliation poll
        void refreshState();
      })
      .subscribe((status, err) => {
        setChannelStatus(
          status === "SUBSCRIBED" ? "connected" : status === "CHANNEL_ERROR" ? "denied" : status,
        );
        if (status === "CHANNEL_ERROR") {
          setError(`Realtime channel error: ${err?.message ?? "unauthorized"}`);
        }
      });

    // presence for connection display + peer "locked in" indicators
    void channel.track({ name: me?.displayName ?? "player", answering: false }).catch(() => {});

    return () => {
      void channel.untrack();
      void id.client.removeChannel(channel);
      channelRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [identity?.userId, room?.id]);

  /* ------------------------------ polling --------------------------------- */

  // 1s tick for the match elapsed timer (only while racing); tighter 250ms
  // cadence while the countdown overlay is up so GO lands on time.
  useEffect(() => {
    if (view !== "match") return;
    const interval = countdownGoAt !== null ? 250 : 1000;
    const tick = () => setNowMs(Date.now());
    const t = window.setInterval(tick, interval);
    const t0 = window.setTimeout(tick, 0);
    return () => {
      window.clearInterval(t);
      window.clearTimeout(t0);
    };
  }, [view, countdownGoAt]);

  // Adaptive reconciliation poll: realtime is the primary delivery path.
  // Lobby stays at 10s (social freshness for joins/readies); in-match a
  // healthy channel backs off to 30s and a degraded one tightens to 5s.
  // Single-flight guard prevents overlapping room_state requests.
  useEffect(() => {
    if (!identity || !roomRef.current) return;
    const interval =
      view === "lobby"
        ? 10_000
        : channelStatus === "connected"
          ? 30_000
          : channelStatus === "connecting"
            ? 10_000
            : 5_000;
    pollRef.current = window.setInterval(() => {
      if (pollInflightRef.current) return;
      pollInflightRef.current = true;
      void refreshState().finally(() => {
        pollInflightRef.current = false;
      });
    }, interval);
    return () => {
      if (pollRef.current !== null) window.clearInterval(pollRef.current);
    };
  }, [identity, room?.id, refreshState, channelStatus, view]);

  /* --------------------------- broadcast helpers -------------------------- */

  const broadcast = useCallback((event: string, payload: unknown) => {
    const ch = channelRef.current;
    if (!ch) return;
    void ch.send({ type: "broadcast", event, payload }).catch(() => {});
  }, []);

  const broadcastLobby = useCallback(async () => {
    await refreshState();
    const r = roomRef.current;
    const id = identityRef.current;
    if (!r || !id) return;
    try {
      const raw = await mpApi<Record<string, unknown>>(id.client, {
        action: "room_state",
        roomId: r.id,
      });
      broadcast("lobby", {
        state: {
          room: normalizeRoom(raw.room as Record<string, unknown>),
          member: normalizeMember(raw.member as Record<string, unknown>),
          members: (raw.members as Record<string, unknown>[]).map(normalizeMember),
          match: raw.match ? normalizeMatch(raw.match as Record<string, unknown>) : null,
          serverTime: String(raw.serverTime ?? ""),
        },
      });
    } catch {
      // best-effort
    }
  }, [broadcast, refreshState]);

  /* ------------------------------ resume ---------------------------------- */

  // Rejoins a room the caller already belongs to (stored room or recent list).
  // Returns false when the room is gone or membership was lost.
  async function resumeRoom(roomId: string): Promise<boolean> {
    const id = identityRef.current;
    if (!id) return false;
    try {
      const raw = await mpApi<Record<string, unknown>>(id.client, {
        action: "room_state",
        roomId,
      });
      const s: MpRoomState = {
        room: normalizeRoom(raw.room as Record<string, unknown>),
        member: normalizeMember(raw.member as Record<string, unknown>),
        members: (raw.members as Record<string, unknown>[]).map(normalizeMember),
        match: raw.match ? normalizeMatch(raw.match as Record<string, unknown>) : null,
        serverTime: String(raw.serverTime ?? ""),
      };
      applyRoomState(s);
      storeRoom(id.userId, s.room);
      pushRecentRoom(id.userId, s.room);
      if (s.room.status === "waiting" || s.room.status === "starting") setView("lobby");
      else if (s.room.status === "in_progress" && s.match) setView("match");
      else setView("results");
      return true;
    } catch {
      const stored = loadStoredRoom(id.userId);
      if (stored?.roomId === roomId) clearStoredRoom(id.userId);
      removeRecentRoom(id.userId, roomId);
      return false;
    }
  }

  useEffect(() => {
    if (!identity || view !== "home") return;
    const stored = loadStoredRoom(identity.userId);
    if (!stored) return;
    let alive = true;
    void resumeRoom(stored.roomId).then((ok) => {
      if (!ok && alive) {
        setRoom(null);
        setView("home");
      }
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [identity]);

  // recent rooms list follows the signed-in identity
  useEffect(() => {
    queueMicrotask(() => setRecentRooms(identity ? loadRecentRooms(identity.userId) : []));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [identity?.userId]);

  /* ---------------------------- invite link ------------------------------- */

  // (declared after the action helpers below — see useEffect at end of actions)

  async function previewRoom(code: string) {
    setPreviewError(null);
    setPreview(null);
    if (!identity) return;
    try {
      const raw = await mpApi<Record<string, unknown>>(identity.client, {
        action: "preview_room",
        code: code.trim().toUpperCase(),
      });
      setPreview(raw.room as MpRoomPreview);
    } catch (e) {
      setPreviewError(apiMessage(e));
    }
  }

  async function createRoom() {
    if (!identity || busy) return;
    setBusy(true);
    setError(null);
    try {
      const content = createConfig.content;
      const raw = await mpApi<Record<string, unknown>>(identity.client, {
        action: "create_room",
        name: roomName || "Osup room",
        displayName: joinName || undefined,
        passcode: passcode || undefined,
        mode: createConfig.mode,
        deckId: createConfig.deckId,
        ...(Object.keys(content).length > 0 ? { content } : {}),
        questionCount: resolveMpQuestionCount(createConfig.deckId, createConfig.questionCount),
        maxPlayers,
        requireReady,
      });
      const r = normalizeRoom(raw.room as Record<string, unknown>);
      setRoom(r);
      setMe(normalizeMember(raw.member as Record<string, unknown>));
      setMembers([normalizeMember(raw.member as Record<string, unknown>)]);
      // a new room must never inherit the previous room's match state
      resetMatchState();
      storeRoom(identity.userId, r);
      pushRecentRoom(identity.userId, r);
      setRecentRooms(loadRecentRooms(identity.userId));
      setView("lobby");
      // strip invite param if present
      if (window.location.search.includes("room=")) {
        window.history.replaceState(null, "", window.location.pathname);
      }
    } catch (e) {
      setError(apiMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function joinRoom() {
    if (!identity || busy) return;
    setBusy(true);
    setError(null);
    try {
      const raw = await mpApi<Record<string, unknown>>(identity.client, {
        action: "join_room",
        code: joinCode.trim().toUpperCase(),
        passcode: joinPasscode || undefined,
        displayName: joinName || undefined,
      });
      const r = normalizeRoom(raw.room as Record<string, unknown>);
      setRoom(r);
      setMe(normalizeMember(raw.member as Record<string, unknown>));
      // drop any previous room's match state before entering this room
      resetMatchState();
      storeRoom(identity.userId, r);
      pushRecentRoom(identity.userId, r);
      setRecentRooms(loadRecentRooms(identity.userId));
      await refreshState();
      setView(r.status === "waiting" ? "lobby" : "match");
      if (window.location.search.includes("room=")) {
        window.history.replaceState(null, "", window.location.pathname);
      }
    } catch (e) {
      setError(apiMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function leaveRoom() {
    const id = identity;
    const r = room;
    if (!id || !r) return;
    setBusy(true);
    try {
      await mpApi(id.client, { action: "leave_room", roomId: r.id });
    } catch {
      // best-effort
    }
    clearStoredRoom(id.userId);
    removeRecentRoom(id.userId, r.id);
    setRecentRooms(loadRecentRooms(id.userId));
    setRoom(null);
    setMatch(null);
    setMembers([]);
    resetMatchState();
    setView("home");
    setBusy(false);
  }

  async function toggleReady() {
    const id = identity;
    const r = room;
    if (!id || !r || !me) return;
    try {
      await mpApi(id.client, { action: "set_ready", roomId: r.id, ready: !me.isReady });
      await broadcastLobby();
    } catch (e) {
      setError(apiMessage(e));
    }
  }

  async function toggleRequireReady() {
    const id = identity;
    const r = room;
    if (!id || !r) return;
    try {
      await mpApi(id.client, {
        action: "update_settings",
        roomId: r.id,
        requireReady: r.settings.requireReady !== true,
      });
      await broadcastLobby();
    } catch (e) {
      setError(apiMessage(e));
    }
  }

  function configFromSettings(s: MpRoom["settings"]): MpGameConfig {
    return {
      mode: s.mode,
      deckId: s.deckId,
      content: s.content ?? {},
      questionCount: s.questionCount === 10 ? 10 : 20,
    };
  }

  async function saveSettings() {
    const id = identity;
    const r = room;
    const cfg = editConfig;
    if (!id || !r || !cfg) return;
    setBusy(true);
    setError(null);
    try {
      await mpApi(id.client, {
        action: "update_settings",
        roomId: r.id,
        mode: cfg.mode,
        deckId: cfg.deckId,
        content: cfg.content,
        questionCount: cfg.questionCount,
      });
      setEditingSettings(false);
      setEditConfig(null);
      await broadcastLobby();
    } catch (e) {
      setError(apiMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function playAgain() {
    const id = identity;
    const r = room;
    if (!id || !r || busy) return;
    setBusy(true);
    setError(null);
    try {
      await mpApi(id.client, { action: "rematch", roomId: r.id });
      // server broadcasts lobby to all members; pull authoritative state too —
      // refreshState transitions results→lobby and resets match-scoped state
      await refreshState();
      enterLobby();
    } catch (e) {
      setError(apiMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function startMatch() {
    const id = identity;
    const r = room;
    if (!id || !r) return;
    setBusy(true);
    setError(null);
    try {
      const raw = await mpApi<Record<string, unknown>>(id.client, {
        action: "start_match",
        roomId: r.id,
      });
      const m = normalizeMatch({
        ...(raw.match as Record<string, unknown>),
        status: "in_progress",
        endedAt: null,
        settings: r.settings,
        standings: [],
        me: null,
      });
      // fresh match — wipe the previous match's questions/answers/score
      // (and any rematch leftovers) before installing the new match block
      resetMatchState();
      setMatch(m);
      setRoom((prev) =>
        prev ? { ...prev, status: "in_progress", seed: m.seed, startsAt: m.startedAt } : prev,
      );
      broadcast("match_start", { match: raw.match });
      setView("match");
      const qs = resolveMatchQuestions(m);
      setQuestions(qs);
      setQStart(Date.now());
    } catch (e) {
      setError(apiMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function endMatch() {
    const id = identity;
    const m = match;
    if (!id || !m) return;
    try {
      await mpApi(id.client, { action: "finish_match", matchId: m.id, force: true });
      broadcast("match_end", {});
      await refreshState();
    } catch (e) {
      setError(apiMessage(e));
    }
  }

  /** Voluntary surrender — terminal for this match. Score/answers are
   *  preserved server-side; the player stays a room member and can watch
   *  read-only standings until the match completes. */
  async function surrender() {
    const id = identity;
    const m = matchRef.current;
    if (!id || !m) return;
    setBusy(true);
    setError(null);
    try {
      const raw = await surrenderMatch(id.client, m.id);
      if (raw.player) {
        setMyPlayer(normalizeMatchPlayer(raw.player as Record<string, unknown>));
      }
      if (Array.isArray(raw.standings)) {
        setStandings((raw.standings as Record<string, unknown>[]).map(normalizeMatchPlayer));
      }
      setSurrenderConfirm(false);
      setFinishedWaiting(false);
      void refreshState();
    } catch (e) {
      setError(apiMessage(e));
    } finally {
      setBusy(false);
    }
  }

  // hand the room id to the mpHistory screen via sessionStorage (consumed once)
  function openRoomHistory(roomId: string) {
    try {
      window.sessionStorage.setItem("pekok-mp-history-room", roomId);
    } catch {
      // best-effort — history screen falls back to the matches list
    }
    dispatch({ type: "navigate", screen: "mpHistory" });
  }

  function copyInvite() {
    const r = roomRef.current;
    if (!r) return;
    void navigator.clipboard?.writeText(inviteUrl(r.code)).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    });
  }

  async function shareInvite() {
    const r = roomRef.current;
    if (!r) return;
    const url = inviteUrl(r.code);
    const title = `Osup Nihongo — ${r.name}`;
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({ title, text: `Join my room "${r.name}" (code ${r.code})`, url });
        return;
      } catch {
        // user cancelled or share unavailable — fall through to clipboard
      }
    }
    copyInvite();
  }

  async function shareResult() {
    const m = matchRef.current;
    const r = roomRef.current;
    if (!m) return;
    const deck = r ? (getDeck(r.settings.deckId)?.name ?? r.settings.deckId) : "speedrun";
    // truthful outcome text: official rank only for finishers; DNF players
    // share their preserved score without any placement claim.
    const meRow = m.me ?? myPlayerRef.current;
    const pts = (meRow?.score ?? 0).toLocaleString();
    const ctx = `${m.questionCount} questions, ${deck}`;
    let text: string;
    if (meRow?.rank != null) {
      text = `I finished #${meRow.rank} with ${pts} pts in a Osup Nihongo multiplayer match (${ctx}).`;
    } else if (meRow?.status === "surrendered") {
      text = `I scored ${pts} pts before surrendering in a Osup Nihongo multiplayer match (${ctx}).`;
    } else if (meRow?.status === "forfeited") {
      text = `I scored ${pts} pts in a Osup Nihongo multiplayer match that ended while I was still playing (${ctx}).`;
    } else {
      text = `I scored ${pts} pts in a Osup Nihongo multiplayer match (${ctx}).`;
    }
    const title = "Osup Nihongo — match result";
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({ title, text });
        return;
      } catch {
        // cancelled — fall through to clipboard
      }
    }
    try {
      await navigator.clipboard?.writeText(text);
      setResultCopied(true);
      window.setTimeout(() => setResultCopied(false), 1600);
    } catch {
      // clipboard unavailable
    }
  }

  /* ---------------------------- invite link ------------------------------- */

  useEffect(() => {
    if (!identity || view !== "home") return;
    const code = new URLSearchParams(window.location.search).get("room");
    if (!code || !/^[A-Za-z2-9]{8}$/i.test(code)) return;
    const upper = code.toUpperCase();
    queueMicrotask(() => {
      setJoinCode(upper);
      setView("join");
      void previewRoom(upper);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [identity]);

  /* ------------------------------ match play ------------------------------ */

  const currentQuestion = questions[qIndex] ?? null;
  const isTypeQuestion = Boolean(currentQuestion?.typePrompt);

  /* ------------------------------ countdown --------------------------------
   * 3-2-1-GO anchored to the server-authoritative match.startedAt (+3s), so
   * every client unlocks input at (approximately) the same moment. Players
   * who join/resume after the window skip the countdown entirely. While the
   * countdown is up the question UI is replaced by the countdown overlay and
   * answer() is guarded — no client-side scoring can happen before GO. */
  const COUNTDOWN_LEAD_MS = 3000;
  const COUNTDOWN_GO_MS = 1200;
  const serverNowMs = nowMs + serverOffset;

  useEffect(() => {
    if (view !== "match" || !match?.startedAt) return;
    if (countdownMatchRef.current === match.id) return;
    const goAt = new Date(match.startedAt).getTime() + COUNTDOWN_LEAD_MS;
    if (!Number.isFinite(goAt)) return;
    countdownMatchRef.current = match.id;
    // late joiners (already past the window) never see the overlay
    if (serverNowMs < goAt) {
      queueMicrotask(() => setCountdownGoAt(goAt));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, match?.id, match?.startedAt]);

  // clear the overlay after the GO beat and restart the response clock —
  // responseMs must measure from when input actually unlocks, not from
  // match start, so the countdown never inflates anyone's times.
  useEffect(() => {
    if (countdownGoAt === null) return;
    if (countdownGoAt - serverNowMs <= -COUNTDOWN_GO_MS) {
      queueMicrotask(() => {
        setCountdownGoAt(null);
        setQStart(Date.now());
      });
    }
  }, [countdownGoAt, serverNowMs]);

  const countdownLabel =
    view === "match" && countdownGoAt !== null
      ? countdownGoAt - serverNowMs > 0
        ? String(Math.max(1, Math.ceil((countdownGoAt - serverNowMs) / 1000)))
        : "GO!"
      : null;
  const countdownActive = countdownLabel !== null;

  // resume into match view when room state says we're mid-match
  useEffect(() => {
    if (view !== "match" || !match || questions.length > 0) return;
    queueMicrotask(() => {
      const qs = resolveMatchQuestions(match);
      if (qs.length === 0) return;
      setQuestions(qs);
      setQIndex(Math.min(myPlayer?.answered_count ?? 0, match.questionCount - 1));
      setQStart(Date.now());
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, match?.id, myPlayer?.answered_count]);

  async function answer(optionIndex: number | null, now: number, answerText?: string) {
    const id = identity;
    const m = matchRef.current;
    const q = questionsRef.current[qIndex];
    if (!id || !m || !q || submittedRef.current) return;
    // countdown overlay owns the screen — no submissions before GO
    if (countdownActive) return;
    // terminal match states (finished/surrendered/forfeited) accept no more
    // answers — the server rejects them too; this just avoids the round trip
    const mp = myPlayerRef.current;
    if (mp && mp.status !== "active") return;
    submittedRef.current = true;
    // synchronous local acknowledgement — renders before the network call
    // resolves; correctness is NOT shown until the server verdict arrives.
    setPendingPick({ qi: qIndex, optionIndex });
    setAnswering(true);
    // presence "locked in" — peers see an answering indicator until verdict lands
    void channelRef.current
      ?.track({ name: me?.displayName ?? "player", answering: true })
      .catch(() => {});

    const responseMs = Math.max(0, now - qStart);
    const scoreBefore = myPlayerRef.current?.score ?? 0;
    const isTyped = answerText !== undefined;
    const chosen = isTyped
      ? (answerText ?? "")
      : optionIndex !== null
        ? q.options[optionIndex]
        : "—";
    let recorded = false;

    try {
      // server is authoritative: it recomputes correctness from the canonical
      // answer key — the client only reports which option was picked or what
      // romaji was typed
      const raw = await mpApi<Record<string, unknown>>(id.client, {
        action: "submit_answer",
        matchId: m.id,
        questionIndex: qIndex,
        ...(isTyped ? { answerText } : { optionIndex }),
        responseMs,
      });
      const isCorrect = raw.isCorrect === true;
      playVerdictSound(isCorrect);
      const answerLabel = typeof raw.answerLabel === "string" ? raw.answerLabel : q.itemLabel;
      const accepted = Array.isArray(raw.accepted)
        ? raw.accepted.filter((v): v is string => typeof v === "string")
        : null;
      // score delta comes from the server-returned player row — never
      // computed locally, so feedback can never disagree with standings.
      let pointsDelta: number | null = null;
      if (raw.player) {
        const np = normalizeMatchPlayer(raw.player as Record<string, unknown>);
        pointsDelta = np.score - scoreBefore;
        setMyPlayer(np);
      }
      setLastPick({
        correct: isCorrect,
        label: isCorrect ? answerLabel : `${chosen} → ${answerLabel}`,
        accepted,
        points: pointsDelta,
        responseMs,
      });
      const record: MpAnswerRecord = {
        itemId: q.itemId,
        itemLabel: q.itemLabel,
        isCorrect,
        kind: q.kind,
        originDeckId: q.originDeckId,
      };
      setAnswerLog((log) => [...log, record]);
      if (Array.isArray(raw.standings)) {
        // server also broadcasts standings post-commit — no client broadcast
        // needed; applying the response payload directly keeps us in sync.
        setStandings((raw.standings as Record<string, unknown>[]).map(normalizeMatchPlayer));
      }
      if (raw.finished === true) {
        setFinishedWaiting(true);
        // last finisher may have auto-completed the match server-side
        void refreshState();
      }
      recorded = true;
    } catch (e) {
      setError(apiMessage(e));
      // resync to authoritative progress — never advance past a question the
      // server did not record (prevents permanent out_of_order desync)
      try {
        const id2 = identityRef.current;
        const m2 = matchRef.current;
        const r2 = roomRef.current;
        if (id2 && m2 && r2) {
          const st = await mpApi<Record<string, unknown>>(id2.client, {
            action: "match_state",
            roomId: r2.id,
          });
          const mp = st.me ? normalizeMatchPlayer(st.me as Record<string, unknown>) : null;
          if (mp) {
            setMyPlayer(mp);
            setQIndex(Math.min(mp.answered_count ?? 0, questionsRef.current.length - 1));
            setQStart(currentTimeMs());
            if ((mp.answered_count ?? 0) >= m2.questionCount) setFinishedWaiting(true);
          }
        }
      } catch {
        // resync is best-effort; the 10s room_state poll remains the fallback
      }
    } finally {
      submittedRef.current = false;
      setAnswering(false);
      setPendingPick(null);
      void channelRef.current
        ?.track({ name: me?.displayName ?? "player", answering: false })
        .catch(() => {});
    }

    // advance after a short feedback beat — ONLY when the server recorded
    // the answer; on failure the same question stays up for a retry
    if (recorded) {
      window.setTimeout(() => {
        setLastPick(null);
        setTypedDraft("");
        setQIndex((i) => i + 1);
        setQStart(Date.now());
      }, 500);
    }
  }

  function submitTypedAnswer() {
    const text = typedDraft.trim();
    if (!text || answering || pendingPick || submittedRef.current) return;
    void answer(null, Date.now(), text);
  }

  // keyboard shortcuts: 1-4 / A-D pick an option while a question is live
  useEffect(() => {
    if (view !== "match" || !currentQuestion || lastPick || finishedWaiting || countdownActive)
      return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT"))
        return;
      const key = e.key.toLowerCase();
      const idx = /^[1-4]$/.test(key) ? Number(key) - 1 : { a: 0, b: 1, c: 2, d: 3 }[key];
      if (idx === undefined || idx >= currentQuestion.options.length) return;
      if (pendingPick || answering || submittedRef.current) return;
      e.preventDefault();
      void answer(idx, Date.now());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    view,
    currentQuestion,
    qIndex,
    lastPick,
    finishedWaiting,
    pendingPick,
    answering,
    countdownActive,
  ]);

  const score = myPlayer?.score ?? 0;
  const correctCount = myPlayer?.correct_count ?? 0;
  const meSurrendered = myPlayer?.status === "surrendered";
  // provisional live-board position (score order) until finalize assigns ranks
  const myBoardPos = standings.findIndex((p) => p.id === myPlayer?.id);
  const activeOthers = standings.filter(
    (p) => p.status === "active" && p.id !== myPlayer?.id,
  ).length;
  // realtime channel → compact connection chip in the match HUD
  const connTone =
    channelStatus === "connected" ? "ok" : channelStatus === "denied" ? "bad" : "warn";
  const connLabel = connTone === "ok" ? "Live" : connTone === "bad" ? "Offline" : "Reconnecting";

  // practice sets for the results view (completed matches only)
  const resultPractice =
    view === "results" && match?.status === "completed" ? practiceSetsFromDetail(match) : null;
  const resultMissed = resultPractice?.missed.length ?? 0;
  // match-summary derived state — live `standings` state is fresher than the
  // match payload's embedded copy; match.me is the server-authoritative row
  const resultBoard = match ? (standings.length > 0 ? standings : (match.standings ?? [])) : [];
  const resultMe = match?.me ?? myPlayer;
  const resultOutcome = match ? matchOutcome(resultMe, resultBoard, match.status) : null;
  const resultHasReview = Boolean(match?.review && match.review.length > 0);
  const resultHasPerf = reviewHasTiming(match?.review);

  // lobby readiness summary — members who left don't count toward either side
  const lobbyMembers = members.filter((m) => m.status !== "left");
  const readyCount = lobbyMembers.filter((m) => m.isReady).length;

  function startPractice(which: "missed" | "all") {
    if (!resultPractice?.deckId) return;
    const questions = which === "missed" ? resultPractice.missed : resultPractice.all;
    if (questions.length === 0) return;
    stashMpPractice({
      deckId: resultPractice.deckId,
      all: resultPractice.all,
      returnScreen: "multiplayer",
    });
    dispatch({
      type: "startMpPractice",
      deckId: resultPractice.deckId,
      questions,
      now: Date.now(),
    });
  }

  /* -------------------------------- render --------------------------------- */

  if (!isSupabaseConfiguredFlag()) {
    return (
      <main className="screen">
        <section className="lobby-hero">
          <p className="eyebrow">Multiplayer</p>
          <h1>Unavailable</h1>
          <p className="lede">Multiplayer needs Supabase, which is not configured on this build.</p>
        </section>
        <div className="mp-footer">
          <button
            type="button"
            className="btn-secondary tactile"
            onClick={() => dispatch({ type: "exitToLobby" })}
          >
            Back to lobby
          </button>
        </div>
      </main>
    );
  }

  if (identityError) {
    return (
      <main className="screen">
        <section className="lobby-hero">
          <p className="eyebrow">Multiplayer</p>
          <h1>Unavailable</h1>
          <p className="lede">{identityError}</p>
        </section>
        <div className="mp-footer">
          <button
            type="button"
            className="btn-secondary tactile"
            onClick={() => dispatch({ type: "exitToLobby" })}
          >
            Back to lobby
          </button>
        </div>
      </main>
    );
  }

  const deckName = room ? (getDeck(room.settings.deckId)?.name ?? room.settings.deckId) : "";

  return (
    <main className="screen mp-screen">
      {error && (
        <p className="account-error" role="alert">
          {error}
          <button type="button" className="btn-ghost" onClick={() => setError(null)}>
            Dismiss
          </button>
        </p>
      )}

      {view === "home" && (
        <>
          <section className="lobby-hero">
            <p className="eyebrow">Multiplayer</p>
            <h1>Play with friends</h1>
            <p className="lede">Private rooms, live races, no accounts needed.</p>
          </section>
          <div className="mp-actions">
            <button
              type="button"
              className="mode-card tactile"
              onClick={() => setView("create")}
              disabled={!identity}
            >
              <span className="mode-card__icon">
                <Crown size={22} aria-hidden="true" />
              </span>
              <span className="mode-card__name">Create room</span>
              <span className="mode-card__desc">
                Host a private quiz or type-the-romaji race for up to 8 players.
              </span>
              <ChevronRight className="mode-card__chevron" size={20} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="mode-card tactile"
              onClick={() => setView("join")}
              disabled={!identity}
            >
              <span className="mode-card__icon">
                <UserPlus size={22} aria-hidden="true" />
              </span>
              <span className="mode-card__name">Join room</span>
              <span className="mode-card__desc">Enter a room code or open an invite link.</span>
              <ChevronRight className="mode-card__chevron" size={20} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="mode-card tactile"
              onClick={() => dispatch({ type: "navigate", screen: "mpHistory" })}
            >
              <span className="mode-card__icon">
                <History size={22} aria-hidden="true" />
              </span>
              <span className="mode-card__name">Match history</span>
              <span className="mode-card__desc">
                Your past matches, room archives, and question reviews.
              </span>
              <ChevronRight className="mode-card__chevron" size={20} aria-hidden="true" />
            </button>
          </div>
          {recentRooms.length > 0 && (
            <section className="mp-recent" aria-label="Recent rooms">
              <h2 className="mp-recent__title">Recent rooms</h2>
              <ul className="mp-recent__list">
                {recentRooms.map((r) => (
                  <li key={r.roomId} className="mp-recent__item">
                    <span className="mp-recent__name">{r.name}</span>
                    <code className="mp-recent__code">{r.code}</code>
                    <button
                      type="button"
                      className="btn-secondary tactile"
                      onClick={() => void resumeRoom(r.roomId)}
                      disabled={!identity}
                    >
                      Rejoin
                    </button>
                    <button
                      type="button"
                      className="btn-ghost tactile"
                      onClick={() => openRoomHistory(r.roomId)}
                      disabled={!identity}
                    >
                      History
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <div className="mp-footer">
            <button
              type="button"
              className="btn-secondary tactile"
              onClick={() => dispatch({ type: "exitToLobby" })}
            >
              Back to lobby
            </button>
          </div>
        </>
      )}

      {view === "create" && (
        <>
          <section className="lobby-hero">
            <p className="eyebrow">Multiplayer</p>
            <h1>Create room</h1>
            <p className="lede">
              Race friends through Japanese — quiz or type-the-romaji, same questions for all.
            </p>
          </section>
          <section className="account-card mp-form">
            <label className="mp-field">
              <span>Room name</span>
              <input
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                maxLength={40}
                placeholder="Friday quiz"
                autoComplete="off"
              />
            </label>
            <label className="mp-field">
              <span>Passcode (optional)</span>
              <input
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                maxLength={8}
                placeholder="4–8 letters/digits"
                autoComplete="off"
                spellCheck={false}
              />
            </label>
            <label className="mp-field">
              <span>Your name</span>
              <input
                value={joinName}
                onChange={(e) => setJoinName(e.target.value)}
                maxLength={20}
                placeholder="Player"
              />
            </label>
            <MpConfigFields value={createConfig} onChange={setCreateConfig} disabled={busy} />
            <label className="mp-field">
              <span>Max players</span>
              <select value={maxPlayers} onChange={(e) => setMaxPlayers(Number(e.target.value))}>
                {[2, 3, 4, 5, 6, 7, 8].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <label className="mp-check">
              <input
                type="checkbox"
                checked={requireReady}
                onChange={(e) => setRequireReady(e.target.checked)}
              />
              <span>Require everyone to ready up before start</span>
            </label>
          </section>
          <div className="mp-footer">
            <button
              type="button"
              className="btn-primary tactile"
              disabled={busy || !identity}
              onClick={createRoom}
            >
              {busy ? "Creating…" : "Create room"}
            </button>
            <button type="button" className="btn-secondary tactile" onClick={() => setView("home")}>
              Back
            </button>
          </div>
        </>
      )}

      {view === "join" && (
        <>
          <section className="lobby-hero">
            <p className="eyebrow">Multiplayer</p>
            <h1>Join room</h1>
            <p className="lede">Enter the 8-character code from your invite link.</p>
          </section>
          <section className="account-card mp-form">
            <label className="mp-field">
              <span>Room code</span>
              <input
                value={joinCode}
                onChange={(e) => {
                  const v = e.target.value
                    .toUpperCase()
                    .replace(/[^A-Z2-9]/g, "")
                    .slice(0, 8);
                  setJoinCode(v);
                  setPreview(null);
                  setPreviewError(null);
                }}
                placeholder="ABCDEFGH"
                maxLength={8}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                inputMode="text"
              />
            </label>
            {joinCode.length === 8 && !preview && !previewError && (
              <p className="lobby-hint">
                <RefreshCw size={14} aria-hidden="true" /> Looking up room…
              </p>
            )}
            {previewError && (
              <p className="account-error" role="alert">
                {previewError}
              </p>
            )}
            {preview && (
              <div className="mp-preview">
                <strong>{preview.name}</strong>
                <span>
                  {preview.playerCount}/{preview.maxPlayers} players · {mpModeLabel(preview.mode)} ·{" "}
                  {preview.deckId ?? "hiragana"} · {preview.joinable ? "open" : preview.status}
                  {preview.hasPasscode ? " · passcode required" : ""}
                </span>
              </div>
            )}
            {preview?.joinable && (
              <>
                <label className="mp-field">
                  <span>Your name</span>
                  <input
                    value={joinName}
                    onChange={(e) => setJoinName(e.target.value)}
                    maxLength={20}
                    placeholder="Player"
                  />
                </label>
                {preview.hasPasscode && (
                  <label className="mp-field">
                    <span>Passcode</span>
                    <input
                      value={joinPasscode}
                      onChange={(e) => setJoinPasscode(e.target.value)}
                      maxLength={8}
                      placeholder="Room passcode"
                      autoComplete="off"
                      spellCheck={false}
                    />
                  </label>
                )}
              </>
            )}
          </section>
          <div className="mp-footer">
            <button
              type="button"
              className="btn-primary tactile"
              disabled={busy || !identity || !preview?.joinable}
              onClick={joinRoom}
            >
              {busy ? "Joining…" : "Join room"}
            </button>
            <button
              type="button"
              className="btn-secondary tactile"
              onClick={() => {
                setView("home");
                setPreview(null);
              }}
            >
              Back
            </button>
          </div>
          {joinCode.length === 8 && !preview && !previewError && (
            <AutoPreview
              code={joinCode}
              onResult={setPreview}
              onError={setPreviewError}
              identity={identity}
            />
          )}
        </>
      )}

      {(view === "lobby" || view === "match" || view === "results") && room && (
        <>
          <section className="lobby-hero">
            <p className="eyebrow">
              Multiplayer · {mpModeLabel(room.settings.mode)} · {deckName}
            </p>
            <h1>{room.name}</h1>
            <p className="lede">
              Room code <strong className="mp-code">{room.code}</strong> · {members.length}/
              {room.settings.maxPlayers} players
              {room.hasPasscode ? " · passcode protected" : ""}
            </p>
          </section>

          {view === "lobby" && (
            <>
              <section className="mp-lobby">
                <ul className="mp-members">
                  {members.map((m) => (
                    <li key={m.id} className="mp-member">
                      <span className="mp-member__name">
                        {m.role === "host" && <Crown size={14} aria-hidden="true" />}
                        {memberName(m)}
                        {m.isSelf && " (you)"}
                      </span>
                      <span className="mp-member__status">{memberStatusLabel(m)}</span>
                    </li>
                  ))}
                </ul>
                {(() => {
                  const cfgDesc = describeMpContent(room.settings.deckId, room.settings.content);
                  return (
                    <p className="lobby-hint mp-lobby__config">
                      {mpModeLabel(room.settings.mode)} · {deckName}
                      {cfgDesc ? ` · ${cfgDesc}` : ""} · up to {room.settings.questionCount}{" "}
                      questions
                    </p>
                  );
                })()}
                <p className="lobby-hint">
                  {readyCount} of {lobbyMembers.length} ready · game settings carry over to the next
                  match — the host can change them between matches.
                </p>
                {me?.role === "host" && editingSettings && editConfig && (
                  <div className="mp-config-edit">
                    <MpConfigFields value={editConfig} onChange={setEditConfig} disabled={busy} />
                    <div className="mp-lobby__actions">
                      <button
                        type="button"
                        className="btn-primary tactile"
                        onClick={saveSettings}
                        disabled={busy}
                      >
                        {busy ? "Saving…" : "Save settings"}
                      </button>
                      <button
                        type="button"
                        className="btn-ghost tactile"
                        onClick={() => {
                          setEditingSettings(false);
                          setEditConfig(null);
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
                <div className="mp-lobby__actions">
                  <button
                    type="button"
                    className="btn-secondary tactile"
                    onClick={toggleReady}
                    disabled={!me}
                  >
                    {me?.isReady ? "Unready" : "Ready"}
                  </button>
                  <button type="button" className="btn-secondary tactile" onClick={copyInvite}>
                    <Copy size={16} aria-hidden="true" /> {copied ? "Copied!" : "Copy invite"}
                  </button>
                  <button type="button" className="btn-secondary tactile" onClick={shareInvite}>
                    <Share2 size={16} aria-hidden="true" /> Share
                  </button>
                  {me?.role === "host" && view === "lobby" && !editingSettings && (
                    <button
                      type="button"
                      className="btn-ghost tactile"
                      onClick={() => {
                        setEditConfig(configFromSettings(room.settings));
                        setEditingSettings(true);
                      }}
                    >
                      Edit game settings
                    </button>
                  )}
                  {me?.role === "host" && view === "lobby" && (
                    <button
                      type="button"
                      className="btn-ghost tactile"
                      onClick={toggleRequireReady}
                    >
                      {room.settings.requireReady ? "Ready gate: on" : "Ready gate: off"}
                    </button>
                  )}
                  {me?.role === "host" && (
                    <button
                      type="button"
                      className="btn-primary tactile"
                      onClick={startMatch}
                      disabled={
                        busy ||
                        members.length < 2 ||
                        (room.settings.requireReady === true &&
                          members.some((m) => m.status !== "left" && !m.isReady))
                      }
                    >
                      <Play size={16} aria-hidden="true" /> Start match
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-ghost tactile"
                    onClick={leaveRoom}
                    disabled={busy}
                  >
                    <LogOut size={16} aria-hidden="true" /> Leave
                  </button>
                </div>
                <p className="lobby-hint">
                  <Users size={14} aria-hidden="true" /> Invite link:{" "}
                  <code>{inviteUrl(room.code)}</code>
                  {channelStatus !== "connected" && (
                    <>
                      {" "}
                      · <WifiOff size={14} aria-hidden="true" /> realtime {channelStatus}
                    </>
                  )}
                </p>
                {members.length < 2 && me?.role === "host" && (
                  <p className="lobby-hint">Waiting for at least one more player…</p>
                )}
                {me && me.role !== "host" && (
                  <p className="lobby-hint">Waiting for the host to start the match.</p>
                )}
                {room.settings.requireReady === true &&
                  members.some((m) => m.status !== "left" && !m.isReady) && (
                    <p className="lobby-hint">Ready gate on — everyone must ready up first.</p>
                  )}
              </section>
            </>
          )}

          {view === "match" && match && (
            <section className="mp-match">
              <div className="mp-match__hud">
                <span>
                  Q {Math.min(qIndex + 1, match.questionCount)}/{match.questionCount}
                </span>
                <span key={score} className="mp-score-pop">
                  {score.toLocaleString()} pts
                </span>
                <span>{correctCount} correct</span>
                {match.startedAt && (
                  <span>
                    {formatElapsed(nowMs + serverOffset - new Date(match.startedAt).getTime())}
                  </span>
                )}
                <span className={`mp-conn mp-conn--${connTone}`} role="status">
                  <span className="mp-conn__dot" aria-hidden="true" />
                  {connLabel}
                </span>
                {finishedWaiting && (
                  <span className="mp-finished">Finished — waiting for others</span>
                )}
              </div>
              {countdownActive && !finishedWaiting && !meSurrendered && (
                <div className="mp-countdown" role="status" aria-live="assertive">
                  <span key={countdownLabel} className="mp-countdown__num">
                    {countdownLabel}
                  </span>
                  <p className="mp-countdown__sub">
                    {countdownLabel === "GO!" ? "Here we go!" : "Get ready…"}
                  </p>
                </div>
              )}
              {!countdownActive &&
                !finishedWaiting &&
                !meSurrendered &&
                currentQuestion &&
                !lastPick && (
                  <div className="mp-question">
                    <p className="mp-question__prompt font-kana">{currentQuestion.prompt}</p>
                    {currentQuestion.promptHint && (
                      <p className="mp-question__hint">{currentQuestion.promptHint}</p>
                    )}
                    {isTypeQuestion ? (
                      <form
                        className="mp-type-form"
                        onSubmit={(e) => {
                          e.preventDefault();
                          submitTypedAnswer();
                        }}
                      >
                        <label className="mp-field">
                          <span className="sr-only">{currentQuestion.typePrompt}</span>
                          <input
                            value={typedDraft}
                            onChange={(e) => setTypedDraft(e.target.value)}
                            placeholder={currentQuestion.typePrompt ?? "romaji"}
                            autoComplete="off"
                            autoCapitalize="off"
                            autoCorrect="off"
                            spellCheck={false}
                            enterKeyHint="go"
                            maxLength={100}
                            disabled={answering || pendingPick !== null}
                            autoFocus
                          />
                        </label>
                        <button
                          type="submit"
                          className="btn-primary tactile"
                          disabled={
                            answering || pendingPick !== null || typedDraft.trim().length === 0
                          }
                        >
                          {pendingPick ? "Checking…" : "Answer"}
                        </button>
                      </form>
                    ) : (
                      <div className="mp-options" aria-busy={pendingPick !== null}>
                        {currentQuestion.options.map((opt, i) => {
                          const isPending =
                            pendingPick?.qi === qIndex && pendingPick.optionIndex === i;
                          return (
                            <button
                              key={i}
                              type="button"
                              className={`mp-option tactile${isPending ? " mp-option--pending" : ""}`}
                              onClick={() => void answer(i, Date.now())}
                              disabled={answering || pendingPick !== null}
                              aria-pressed={isPending}
                            >
                              <span className="mp-option__text">{opt}</span>
                              {isPending && (
                                <span className="mp-option__checking" aria-hidden="true">
                                  Checking…
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                    {pendingPick && (
                      <p className="mp-pending" role="status">
                        Checking your answer…
                      </p>
                    )}
                    <p className="mp-keys-hint">
                      {isTypeQuestion ? "Type romaji, Enter to answer" : "Keys 1–4 / A–D answer"}
                    </p>
                  </div>
                )}
              {lastPick && currentQuestion && (
                <div className="mp-feedback" role="status">
                  <strong className={lastPick.correct ? "mp-correct" : "mp-wrong"}>
                    {lastPick.correct ? "Correct!" : "Not quite"}
                  </strong>
                  <span>{lastPick.label}</span>
                  {lastPick.points != null && (
                    <span className="mp-feedback__meta">
                      {lastPick.points > 0 ? `+${lastPick.points} pts` : "+0 pts"}
                      {lastPick.responseMs != null &&
                        ` · ${(lastPick.responseMs / 1000).toFixed(1)}s`}
                    </span>
                  )}
                  {lastPick.accepted && lastPick.accepted.length > 1 && (
                    <span className="mp-accepted">Accepted: {lastPick.accepted.join(", ")}</span>
                  )}
                </div>
              )}
              {finishedWaiting && (
                <div className="mp-question mp-finished-panel">
                  <p className="mp-question__prompt">You&rsquo;re finished!</p>
                  <p className="mp-finished__score">
                    {score.toLocaleString()} pts · {correctCount} correct ·{" "}
                    {myPlayer?.answered_count ?? 0}/{match.questionCount} answered
                  </p>
                  <p className="lobby-hint">
                    {myBoardPos >= 0
                      ? `Provisional #${myBoardPos + 1} — official placement is set when the match ends.`
                      : "Results appear when everyone finishes."}
                    {activeOthers > 0 &&
                      ` Waiting for ${activeOthers} more player${activeOthers === 1 ? "" : "s"}.`}
                  </p>
                </div>
              )}
              {meSurrendered && (
                <div className="mp-question">
                  <p className="mp-question__prompt">You surrendered this match.</p>
                  <p className="lobby-hint">
                    {score.toLocaleString()} pts · {correctCount} correct ·{" "}
                    {myPlayer?.answered_count ?? 0}/{match.questionCount} answered. Your score and
                    answers are kept — standings below are read-only.
                  </p>
                  <div className="mp-footer">
                    {match.status === "completed" && (
                      <button
                        type="button"
                        className="btn-primary tactile"
                        onClick={() => setView("results")}
                      >
                        View results
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn-secondary tactile"
                      onClick={() => openRoomHistory(room.id)}
                    >
                      <History size={16} aria-hidden="true" /> Room history
                    </button>
                    <button
                      type="button"
                      className="btn-secondary tactile"
                      onClick={leaveRoom}
                      disabled={busy}
                    >
                      <LogOut size={16} aria-hidden="true" /> Leave room
                    </button>
                  </div>
                </div>
              )}
              {!finishedWaiting && !meSurrendered && myPlayer?.status === "active" && (
                <div className="mp-surrender">
                  {surrenderConfirm ? (
                    <div
                      className="mp-surrender__confirm"
                      role="alertdialog"
                      aria-label="Confirm surrender"
                    >
                      <span>
                        Surrender? Your score is kept, but you can&rsquo;t earn a placement.
                      </span>
                      <button
                        type="button"
                        className="btn-primary tactile"
                        onClick={() => void surrender()}
                        disabled={busy}
                      >
                        Yes, surrender
                      </button>
                      <button
                        type="button"
                        className="btn-ghost tactile"
                        onClick={() => setSurrenderConfirm(false)}
                        disabled={busy}
                      >
                        Keep playing
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="btn-ghost tactile"
                      onClick={() => setSurrenderConfirm(true)}
                    >
                      Surrender match
                    </button>
                  )}
                </div>
              )}
              {me?.role === "host" && match.status === "in_progress" && (
                <div className="mp-surrender">
                  {endMatchConfirm ? (
                    <div
                      className="mp-surrender__confirm"
                      role="alertdialog"
                      aria-label="Confirm end match"
                    >
                      <span>
                        End the match for everyone? Players still active are marked did not
                        finish.
                      </span>
                      <button
                        type="button"
                        className="btn-primary tactile"
                        onClick={() => {
                          setEndMatchConfirm(false);
                          void endMatch();
                        }}
                        disabled={busy}
                      >
                        Yes, end match
                      </button>
                      <button
                        type="button"
                        className="btn-ghost tactile"
                        onClick={() => setEndMatchConfirm(false)}
                        disabled={busy}
                      >
                        Keep playing
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="btn-ghost tactile"
                      onClick={() => setEndMatchConfirm(true)}
                    >
                      End match
                    </button>
                  )}
                </div>
              )}
              <MpLiveStandings
                standings={standings}
                meId={myPlayer?.id}
                questionCount={match.questionCount}
                answeringNames={answeringNames}
                collapsible={!finishedWaiting && !meSurrendered}
              />
            </section>
          )}

          {view === "results" && match && resultOutcome && (
            <section className="mp-results">
              <header className="mp-results__head">
                <p className="eyebrow">
                  Match summary{room ? ` · ${room.name}` : ""}
                  {match.matchIndex != null ? ` · #${match.matchIndex}` : ""}
                </p>
                <h1 className={`mp-results__title mp-results__title--${resultOutcome.tone}`}>
                  {resultOutcome.title}
                </h1>
                <p className="lede">
                  {(resultMe?.score ?? score).toLocaleString()} pts ·{" "}
                  {resultMe?.correct_count ?? correctCount} correct ·{" "}
                  {resultMe?.answered_count ?? 0}/{match.questionCount} answered
                </p>
              </header>

              <nav className="mp-results__nav" aria-label="Match summary sections">
                <a className="mp-hist-chip" href="#mp-res-overview">
                  Overview
                </a>
                <a className="mp-hist-chip" href="#mp-res-standings">
                  Standings
                </a>
                {resultHasPerf && (
                  <a className="mp-hist-chip" href="#mp-res-performance">
                    Performance
                  </a>
                )}
                {resultHasReview && (
                  <a className="mp-hist-chip" href="#mp-res-review">
                    Learning review
                  </a>
                )}
                <a className="mp-hist-chip" href="#mp-res-room">
                  Room &amp; match
                </a>
              </nav>

              <section className="mp-results__overview" id="mp-res-overview">
                <h2 className="mp-results__section-title">Overview</h2>
                <MpResultsOverview
                  me={resultMe}
                  match={match}
                  roomName={room?.name}
                  playerCount={resultBoard.length}
                />
                {resultMe &&
                  (resultMe.status === "surrendered" || resultMe.status === "forfeited") && (
                    <p className="mp-results__note">
                      {resultMe.status === "surrendered"
                        ? "Surrendering ends your run early — your score and answers still count toward your learning progress. The review and practice below cover what you submitted."
                        : "This match ended while you were still playing — your score and answers are preserved."}
                    </p>
                  )}
              </section>

              <aside className="mp-results__standings" id="mp-res-standings">
                <MpResultsStandings standings={resultBoard} />
              </aside>

              {resultHasPerf && (
                <section className="mp-results__performance" id="mp-res-performance">
                  <h2 className="mp-results__section-title">Performance</h2>
                  <MpResultsPerformance review={match.review} />
                </section>
              )}

              {resultHasReview && match.review && (
                <section className="mp-results__review" id="mp-res-review">
                  <h2 className="mp-results__section-title">Learning review</h2>
                  <MpQuestionReview review={match.review} />
                </section>
              )}

              {resultPractice?.deckId && resultPractice.all.length > 0 && (
                <section className="mp-results__practice" aria-label="Practice this match">
                  <div className="mp-practice-cta">
                    {resultMissed > 0 ? (
                      <button
                        type="button"
                        className="btn-primary tactile"
                        onClick={() => startPractice("missed")}
                      >
                        <GraduationCap size={16} aria-hidden="true" /> Practice {resultMissed}{" "}
                        missed question{resultMissed === 1 ? "" : "s"}
                      </button>
                    ) : (
                      <p className="mp-hist-perfect">Clean sweep — no missed questions.</p>
                    )}
                    {resultPractice.all.length > resultMissed && (
                      <button
                        type="button"
                        className="btn-secondary tactile"
                        onClick={() => startPractice("all")}
                      >
                        Review all {resultPractice.all.length} questions
                      </button>
                    )}
                  </div>
                </section>
              )}

              <section className="mp-results__room" id="mp-res-room">
                <h2 className="mp-results__section-title">Room &amp; match</h2>
                <div className="mp-footer">
                  <button
                    type="button"
                    className="btn-primary tactile"
                    onClick={() => void shareResult()}
                  >
                    <Share2 size={16} aria-hidden="true" />{" "}
                    {resultCopied ? "Copied!" : "Share result"}
                  </button>
                  <button
                    type="button"
                    className="btn-secondary tactile"
                    onClick={() => void playAgain()}
                    disabled={busy}
                  >
                    <RotateCcw size={16} aria-hidden="true" /> Play again
                  </button>
                  <button
                    type="button"
                    className="btn-secondary tactile"
                    onClick={() => openRoomHistory(room.id)}
                  >
                    <History size={16} aria-hidden="true" /> Room history
                  </button>
                  <button
                    type="button"
                    className="btn-secondary tactile"
                    onClick={leaveRoom}
                    disabled={busy}
                  >
                    Leave room
                  </button>
                  <button
                    type="button"
                    className="btn-secondary tactile"
                    onClick={() => dispatch({ type: "exitToLobby" })}
                  >
                    Back to lobby
                  </button>
                </div>
                <p className="lobby-hint">
                  Play again starts a fresh match in this room — settings carry over (the host can
                  adjust them in the lobby) and every match is saved separately in Match history.
                </p>
              </section>
            </section>
          )}
        </>
      )}
    </main>
  );
}

function isSupabaseConfiguredFlag(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );
}

function AutoPreview({
  code,
  identity,
  onResult,
  onError,
}: {
  code: string;
  identity: MpIdentity | null;
  onResult: (p: MpRoomPreview | null) => void;
  onError: (e: string | null) => void;
}) {
  useEffect(() => {
    if (!identity) return;
    let alive = true;
    mpApi<Record<string, unknown>>(identity.client, { action: "preview_room", code })
      .then((raw) => alive && onResult(raw.room as MpRoomPreview))
      .catch((e) => alive && onError(apiMessage(e)));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, identity?.userId]);
  return null;
}
