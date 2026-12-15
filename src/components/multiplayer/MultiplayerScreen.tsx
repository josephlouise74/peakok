"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import {
  ChevronRight,
  Copy,
  Crown,
  LogOut,
  Play,
  RefreshCw,
  Share2,
  UserPlus,
  Users,
  WifiOff,
} from "lucide-react";
import type { AppAction } from "../../types";
import { getDeck, DECKS } from "../../data/decks";
import { getSiteUrl } from "../../game/siteUrl";
import {
  resolveMatchQuestions,
  resolveMpQuestionCount,
  type MpDeckId,
  type MpPublicQuestion,
} from "../../game/mpQuestions";
import {
  mpApi,
  normalizeMatch,
  normalizeMatchPlayer,
  normalizeMember,
  normalizeRoom,
  MpApiError,
  type MpMatchInfo,
  type MpMatchPlayer,
  type MpMember,
  type MpRoom,
  type MpRoomPreview,
  type MpRoomState,
} from "../../game/mpApi";
import { getMpIdentity, type MpIdentity } from "../../game/mpSession";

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
  if (m.status === "joined") return "waiting";
  return m.status;
}

function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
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
  const [channelStatus, setChannelStatus] = useState<string>("connecting");

  // create form
  const [roomName, setRoomName] = useState("");
  const [passcode, setPasscode] = useState("");
  const [createDeck, setCreateDeck] = useState<MpDeckId>("hiragana");
  const [maxPlayers, setMaxPlayers] = useState(4);
  const [questionCount, setQuestionCount] = useState(20);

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
  const [lastPick, setLastPick] = useState<{ correct: boolean; label: string } | null>(null);
  const [finishedWaiting, setFinishedWaiting] = useState(false);
  const [answering, setAnswering] = useState(false);
  // local acknowledgement shown the instant a pick is made — the server
  // verdict (correct/incorrect) is only shown after submit_answer returns.
  const [pendingPick, setPendingPick] = useState<{
    qi: number;
    optionIndex: number | null;
  } | null>(null);

  const channelRef = useRef<RealtimeChannel | null>(null);
  const pollRef = useRef<number | null>(null);
  const identityRef = useRef<MpIdentity | null>(null);
  const roomRef = useRef<MpRoom | null>(null);
  const matchRef = useRef<MpMatchInfo | null>(null);
  const viewRef = useRef<View>("home");
  const questionsRef = useRef<MpPublicQuestion[]>([]);
  const answerLogRef = useRef<MpAnswerRecord[]>([]);
  const submittedRef = useRef(false);
  const resultsRecordedRef = useRef(false);
  // ordering guard for server standings/match_end broadcasts (ISO `t`)
  const standingsTRef = useRef(0);
  // server-clock offset (serverTime − client now) for drift-free elapsed time
  const [serverOffset, setServerOffset] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    identityRef.current = identity;
    roomRef.current = room;
    matchRef.current = match;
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
    if (resultsRecordedRef.current) return;
    resultsRecordedRef.current = true;
    const deckId = matchRef.current?.settings.deckId ?? roomRef.current?.settings.deckId;
    if (deckId) onMpAnswers?.(deckId, answerLogRef.current);
  }, [onMpAnswers]);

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
      } else if (s.room.status === "in_progress" && s.match && viewRef.current === "lobby") {
        setView("match");
      }
    } catch (e) {
      if (e instanceof MpApiError && (e.code === "not_a_member" || e.code === "not_found")) {
        clearStoredRoom(id.userId);
        setRoom(null);
        setView("home");
      }
    }
  }, [applyRoomState, recordResultsOnce]);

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
        if (p.state) applyRoomState(p.state);
      })
      .on("broadcast", { event: "match_start" }, ({ payload }) => {
        const p = payload as { match?: Record<string, unknown> };
        if (p.match) {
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
      })
      .subscribe((status, err) => {
        setChannelStatus(
          status === "SUBSCRIBED" ? "connected" : status === "CHANNEL_ERROR" ? "denied" : status,
        );
        if (status === "CHANNEL_ERROR") {
          setError(`Realtime channel error: ${err?.message ?? "unauthorized"}`);
        }
      });

    // presence for connection display
    void channel.track({ name: me?.displayName ?? "player" }).catch(() => {});

    return () => {
      void channel.untrack();
      void id.client.removeChannel(channel);
      channelRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [identity?.userId, room?.id]);

  /* ------------------------------ polling --------------------------------- */

  // 1s tick for the match elapsed timer (only while racing)
  useEffect(() => {
    if (view !== "match") return;
    const tick = () => setNowMs(Date.now());
    const t = window.setInterval(tick, 1000);
    const t0 = window.setTimeout(tick, 0);
    return () => {
      window.clearInterval(t);
      window.clearTimeout(t0);
    };
  }, [view]);

  useEffect(() => {
    if (!identity || !roomRef.current) return;
    pollRef.current = window.setInterval(() => {
      void refreshState();
    }, 10_000);
    return () => {
      if (pollRef.current !== null) window.clearInterval(pollRef.current);
    };
  }, [identity, room?.id, refreshState]);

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

  useEffect(() => {
    if (!identity || view !== "home") return;
    const stored = loadStoredRoom(identity.userId);
    if (!stored) return;
    let alive = true;
    (async () => {
      try {
        const raw = await mpApi<Record<string, unknown>>(identity.client, {
          action: "room_state",
          roomId: stored.roomId,
        });
        if (!alive) return;
        const s: MpRoomState = {
          room: normalizeRoom(raw.room as Record<string, unknown>),
          member: normalizeMember(raw.member as Record<string, unknown>),
          members: (raw.members as Record<string, unknown>[]).map(normalizeMember),
          match: raw.match ? normalizeMatch(raw.match as Record<string, unknown>) : null,
          serverTime: String(raw.serverTime ?? ""),
        };
        applyRoomState(s);
        storeRoom(identity.userId, s.room);
        if (s.room.status === "waiting" || s.room.status === "starting") setView("lobby");
        else if (s.room.status === "in_progress" && s.match) setView("match");
        else setView("results");
      } catch {
        clearStoredRoom(identity.userId);
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [identity]);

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
      const raw = await mpApi<Record<string, unknown>>(identity.client, {
        action: "create_room",
        name: roomName || "Pekok room",
        displayName: joinName || undefined,
        passcode: passcode || undefined,
        deckId: createDeck,
        questionCount: resolveMpQuestionCount(createDeck, questionCount),
        maxPlayers,
      });
      const r = normalizeRoom(raw.room as Record<string, unknown>);
      setRoom(r);
      setMe(normalizeMember(raw.member as Record<string, unknown>));
      setMembers([normalizeMember(raw.member as Record<string, unknown>)]);
      storeRoom(identity.userId, r);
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
      storeRoom(identity.userId, r);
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
    setRoom(null);
    setMatch(null);
    setMembers([]);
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
      setMatch(m);
      setRoom((prev) =>
        prev ? { ...prev, status: "in_progress", seed: m.seed, startsAt: m.startedAt } : prev,
      );
      broadcast("match_start", { match: raw.match });
      setView("match");
      setQIndex(0);
      setAnswerLog([]);
      setLastPick(null);
      setFinishedWaiting(false);
      submittedRef.current = false;
      resultsRecordedRef.current = false;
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
    const title = `Pekok Nihongo — ${r.name}`;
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

  async function answer(optionIndex: number | null, now: number) {
    const id = identity;
    const m = matchRef.current;
    const q = questionsRef.current[qIndex];
    if (!id || !m || !q || submittedRef.current) return;
    submittedRef.current = true;
    // synchronous local acknowledgement — renders before the network call
    // resolves; correctness is NOT shown until the server verdict arrives.
    setPendingPick({ qi: qIndex, optionIndex });
    setAnswering(true);

    const responseMs = Math.max(0, now - qStart);
    const chosen = optionIndex !== null ? q.options[optionIndex] : "—";
    let recorded = false;

    try {
      // server is authoritative: it recomputes correctness from the canonical
      // answer key — the client only reports which option was picked
      const raw = await mpApi<Record<string, unknown>>(id.client, {
        action: "submit_answer",
        matchId: m.id,
        questionIndex: qIndex,
        optionIndex,
        responseMs,
      });
      const isCorrect = raw.isCorrect === true;
      const answerLabel = typeof raw.answerLabel === "string" ? raw.answerLabel : q.itemLabel;
      setLastPick({
        correct: isCorrect,
        label: isCorrect ? answerLabel : `${chosen} → ${answerLabel}`,
      });
      const record: MpAnswerRecord = {
        itemId: q.itemId,
        itemLabel: q.itemLabel,
        isCorrect,
        kind: q.kind,
        originDeckId: q.originDeckId,
      };
      setAnswerLog((log) => [...log, record]);
      if (raw.player) {
        setMyPlayer(normalizeMatchPlayer(raw.player as Record<string, unknown>));
      }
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
    }

    // advance after a short feedback beat — ONLY when the server recorded
    // the answer; on failure the same question stays up for a retry
    if (recorded) {
      window.setTimeout(() => {
        setLastPick(null);
        setQIndex((i) => i + 1);
        setQStart(Date.now());
      }, 500);
    }
  }

  const score = myPlayer?.score ?? 0;
  const correctCount = myPlayer?.correct_count ?? 0;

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
                Host a private speedrun race for up to 8 players.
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
          </div>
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
            <p className="lede">Competitive speedrun — everyone gets the same questions.</p>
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
            <label className="mp-field">
              <span>Deck</span>
              <select
                value={createDeck}
                onChange={(e) => setCreateDeck(e.target.value as MpDeckId)}
              >
                {DECKS.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </label>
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
            <label className="mp-field">
              <span>Questions</span>
              <select
                value={questionCount}
                onChange={(e) => setQuestionCount(Number(e.target.value))}
              >
                <option value={10}>10</option>
                <option value={20}>20 (or deck max)</option>
              </select>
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
                  {preview.playerCount}/{preview.maxPlayers} players ·{" "}
                  {preview.deckId ?? "speedrun"} · {preview.joinable ? "open" : preview.status}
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
            <p className="eyebrow">Multiplayer · {deckName}</p>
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
                  {me?.role === "host" && (
                    <button
                      type="button"
                      className="btn-primary tactile"
                      onClick={startMatch}
                      disabled={busy || members.length < 2}
                    >
                      <Play size={16} aria-hidden="true" /> Start match
                    </button>
                  )}
                  {me?.role === "host" && (
                    <button type="button" className="btn-ghost tactile" onClick={endMatch}>
                      End room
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
              </section>
            </>
          )}

          {view === "match" && match && (
            <section className="mp-match">
              <div className="mp-match__hud">
                <span>
                  Q {Math.min(qIndex + 1, match.questionCount)}/{match.questionCount}
                </span>
                <span>{score.toLocaleString()} pts</span>
                <span>{correctCount} correct</span>
                {match.startedAt && (
                  <span>
                    {formatElapsed(nowMs + serverOffset - new Date(match.startedAt).getTime())}
                  </span>
                )}
                {finishedWaiting && (
                  <span className="mp-finished">Finished — waiting for others</span>
                )}
              </div>
              {!finishedWaiting && currentQuestion && !lastPick && (
                <div className="mp-question">
                  <p className="mp-question__prompt font-kana">{currentQuestion.prompt}</p>
                  {currentQuestion.promptHint && (
                    <p className="mp-question__hint">{currentQuestion.promptHint}</p>
                  )}
                  <div className="mp-options" aria-busy={pendingPick !== null}>
                    {currentQuestion.options.map((opt, i) => {
                      const isPending = pendingPick?.qi === qIndex && pendingPick.optionIndex === i;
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
                  {pendingPick && (
                    <p className="mp-pending" role="status">
                      Checking your answer…
                    </p>
                  )}
                </div>
              )}
              {lastPick && currentQuestion && (
                <div className="mp-feedback" role="status">
                  <strong className={lastPick.correct ? "mp-correct" : "mp-wrong"}>
                    {lastPick.correct ? "Correct!" : "Not quite"}
                  </strong>
                  <span>{lastPick.label}</span>
                </div>
              )}
              {finishedWaiting && (
                <div className="mp-question">
                  <p className="mp-question__prompt">Nice work — {score.toLocaleString()} pts</p>
                  <p className="lobby-hint">Results appear when everyone finishes.</p>
                </div>
              )}
              <aside className="mp-standings" aria-label="Live standings">
                <h2>Standings</h2>
                <ol>
                  {standings.map((p, i) => (
                    <li key={p.id} className={p.id === myPlayer?.id ? "is-self" : ""}>
                      <span>
                        {i + 1}. {p.displayName ?? p.display_name}
                      </span>
                      <span className="mp-standing__meta">
                        {p.score.toLocaleString()} pts · {p.answered_count ?? 0}/
                        {match.questionCount}
                      </span>
                    </li>
                  ))}
                </ol>
              </aside>
            </section>
          )}

          {view === "results" && match && (
            <section className="mp-results">
              <h2>{match.status === "completed" ? "Match results" : "Match ended"}</h2>
              <ol className="mp-results__list">
                {(standings.length > 0 ? standings : (match.standings ?? [])).map((p, i) => (
                  <li key={p.id} className={p.id === myPlayer?.id ? "is-self" : ""}>
                    <span className="mp-rank">#{p.rank ?? i + 1}</span>
                    <span className="mp-name">{p.displayName ?? p.display_name}</span>
                    <span className="mp-score">{p.score.toLocaleString()} pts</span>
                    <span className="mp-acc">
                      {p.correct_count ?? 0}/{p.answered_count ?? 0}
                    </span>
                  </li>
                ))}
              </ol>
              <div className="mp-footer">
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
