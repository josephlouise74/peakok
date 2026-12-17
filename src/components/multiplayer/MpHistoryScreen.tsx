"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ChevronRight, History, Search, Share2, Trophy, Users } from "lucide-react";
import type { AppAction, DeckId } from "../../types";
import { getDeck } from "../../data/decks";
import { formatMs } from "../../game/logic";
import {
  mpApi,
  MpApiError,
  normalizeMatchDetail,
  normalizeMyMatches,
  normalizeRoomArchive,
  type MpHistoryEntry,
  type MpMatchDetail,
  type MpMyMatchesResponse,
  type MpRoomArchive,
  type MpRoomArchiveMatch,
} from "../../game/mpApi";
import { getMpIdentity, type MpIdentity } from "../../game/mpSession";
import { describeMpContent, mpModeLabel } from "../../game/mpQuestions";
import {
  consumeMpHistoryOpen,
  practiceSetsFromDetail,
  stashMpPractice,
} from "../../game/mpPractice";
import type { MpAuth } from "./MultiplayerScreen";
import {
  matchOutcome,
  MpQuestionReview,
  MpResultsOverview,
  MpResultsPerformance,
  MpResultsStandings,
  reviewHasTiming,
} from "./MpMatchResults";
import { formatDateTime } from "../historyFormat";

/**
 * Multiplayer match history — three levels of one archive:
 *   My matches → Room history → Match details.
 *
 * All data comes from rooms-api (my_matches / room_history / match_detail);
 * multiplayer tables are service-role only, so there is no direct client read.
 * Identity is the multiplayer identity (mpSession) — signed-in users and
 * anonymous guests each see their own archive.
 */

const PAGE_SIZE = 50;
const ROOM_HANDOFF_KEY = "pekok-mp-history-room";

type HView = "matches" | "room" | "match";
type Segment = "all" | "wins" | "other";
type SortOrder = "new" | "old";

function apiMessage(e: unknown): string {
  if (e instanceof MpApiError) return e.message;
  return e instanceof Error ? e.message : "Something went wrong";
}

function sortTs(e: { endedAt: string | null; startedAt: string }): string {
  return e.endedAt ?? e.startedAt;
}

function matchStatusLabel(status: string): string {
  if (status === "completed") return "Completed";
  if (status === "in_progress") return "In progress";
  return status;
}

function rankBadge(rank: number | null | undefined): string {
  return rank != null ? `#${rank}` : "—";
}

export function MpHistoryScreen({
  dispatch,
  auth,
}: {
  dispatch: (action: AppAction) => void;
  auth: MpAuth;
}) {
  const [view, setView] = useState<HView>("matches");
  const [identity, setIdentity] = useState<MpIdentity | null>(null);
  const [identityError, setIdentityError] = useState<string | null>(null);
  const [identityAttempt, setIdentityAttempt] = useState(0);

  // level 1 — my matches
  const [entries, setEntries] = useState<MpHistoryEntry[]>([]);
  const [nextBefore, setNextBefore] = useState<string | null>(null);
  const [listLoading, setListLoading] = useState(true);
  const [listLoadingMore, setListLoadingMore] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [segment, setSegment] = useState<Segment>("all");
  const [order, setOrder] = useState<SortOrder>("new");

  // level 2 — room archive
  const [archive, setArchive] = useState<MpRoomArchive | null>(null);
  const [archiveLoading, setArchiveLoading] = useState(false);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const [roomOrder, setRoomOrder] = useState<SortOrder>("new");

  // level 3 — match detail
  const [detail, setDetail] = useState<MpMatchDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailReturn, setDetailReturn] = useState<"matches" | "room">("matches");
  const [shared, setShared] = useState(false);

  const identityRef = useRef<MpIdentity | null>(null);
  const lastRoomIdRef = useRef<string | null>(null);
  useEffect(() => {
    identityRef.current = identity;
  }, [identity]);

  /* ------------------------------ identity -------------------------------- */

  useEffect(() => {
    let alive = true;
    if (auth.loading) return;
    getMpIdentity({ user: auth.user, client: auth.client })
      .then((id) => {
        if (!alive) return;
        if (!id) {
          setIdentityError("Multiplayer history is unavailable right now.");
          return;
        }
        setIdentity(id);
      })
      .catch(() => alive && setIdentityError("Could not establish a multiplayer session."));
    return () => {
      alive = false;
    };
  }, [auth.user, auth.client, auth.loading, identityAttempt]);

  /* --------------------------- data loading ------------------------------- */

  const loadMatches = useCallback(async (before: string | null, append: boolean) => {
    const id = identityRef.current;
    if (!id) return;
    if (append) setListLoadingMore(true);
    else setListLoading(true);
    setListError(null);
    try {
      const raw = await mpApi<Record<string, unknown>>(id.client, {
        action: "my_matches",
        limit: PAGE_SIZE,
        ...(before ? { before } : {}),
      });
      const res: MpMyMatchesResponse = normalizeMyMatches(raw);
      setEntries((prev) => (append ? [...prev, ...res.matches] : res.matches));
      setNextBefore(res.nextBefore);
    } catch (e) {
      setListError(apiMessage(e));
    } finally {
      setListLoading(false);
      setListLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    if (!identity) return;
    // defer to a macrotask — calling an async loader that sets state from an
    // effect body trips react-hooks/set-state-in-effect
    const t = window.setTimeout(() => void loadMatches(null, false), 0);
    return () => window.clearTimeout(t);
  }, [identity, loadMatches]);

  const openRoom = useCallback(async (roomId: string) => {
    const id = identityRef.current;
    if (!id) return;
    // defer setState so effect-driven calls (room handoff) stay async
    await Promise.resolve();
    lastRoomIdRef.current = roomId;
    setArchiveLoading(true);
    setArchiveError(null);
    setDetail(null);
    setView("room");
    try {
      const raw = await mpApi<Record<string, unknown>>(id.client, {
        action: "room_history",
        roomId,
      });
      setArchive(normalizeRoomArchive(raw));
    } catch (e) {
      setArchive(null);
      setArchiveError(apiMessage(e));
    } finally {
      setArchiveLoading(false);
    }
  }, []);

  // recent-rooms → room archive handoff (sessionStorage, consumed once)
  useEffect(() => {
    if (!identity) return;
    let roomId: string | null = null;
    try {
      roomId = window.sessionStorage.getItem(ROOM_HANDOFF_KEY);
      if (roomId) window.sessionStorage.removeItem(ROOM_HANDOFF_KEY);
    } catch {
      roomId = null;
    }
    if (roomId) void openRoom(roomId);
  }, [identity, openRoom]);

  const openMatch = useCallback(async (matchId: string, from: "matches" | "room") => {
    const id = identityRef.current;
    if (!id) return;
    setDetailLoading(true);
    setDetailError(null);
    setDetailReturn(from);
    setShared(false);
    setView("match");
    try {
      const raw = await mpApi<Record<string, unknown>>(id.client, {
        action: "match_detail",
        matchId,
      });
      setDetail(normalizeMatchDetail(raw));
    } catch (e) {
      setDetail(null);
      setDetailError(apiMessage(e));
    } finally {
      setDetailLoading(false);
    }
  }, []);

  // practice-session → match-detail handoff (sessionStorage, consumed once)
  useEffect(() => {
    if (!identity) return;
    const req = consumeMpHistoryOpen();
    if (req) void openMatch(req.matchId, req.from);
  }, [identity, openMatch]);

  /* ------------------------------ filtering ------------------------------- */

  const visible = entries
    .filter((e) => {
      if (segment === "wins" && e.me?.rank !== 1) return false;
      if (segment === "other" && !(e.me && e.me.rank != null && e.me.rank > 1)) return false;
      const q = query.trim().toLowerCase();
      if (q) {
        const hay = `${e.roomName} ${e.roomCode}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      const d = sortTs(a).localeCompare(sortTs(b));
      return order === "new" ? -d : d;
    });

  const roomMatches = archive
    ? [...archive.matches].sort((a, b) => {
        const d = sortTs(a).localeCompare(sortTs(b));
        return roomOrder === "new" ? -d : d;
      })
    : [];

  // chronological neighbours for prev/next navigation inside a room archive
  // (only meaningful when the detail was opened from that room's timeline)
  const inRoomContext = detailReturn === "room" && archive != null;
  const archiveByIndex = inRoomContext
    ? [...archive.matches].sort((a, b) => a.matchIndex - b.matchIndex)
    : [];
  const detailIdx = detail ? archiveByIndex.findIndex((m) => m.matchId === detail.match.id) : -1;
  const prevArchiveMatch = detailIdx > 0 ? archiveByIndex[detailIdx - 1] : null;
  const nextArchiveMatch =
    detailIdx >= 0 && detailIdx < archiveByIndex.length - 1 ? archiveByIndex[detailIdx + 1] : null;

  // practice sets for the open match detail (completed matches only)
  const detailPractice =
    detail && detail.match.status === "completed" ? practiceSetsFromDetail(detail.match) : null;
  const missedCount = detailPractice?.missed.length ?? 0;
  // personalized header — same outcome rules as the live results view
  const detailOutcome = detail
    ? matchOutcome(detail.match.me, detail.match.standings ?? [], detail.match.status)
    : null;

  /* -------------------------------- render --------------------------------- */

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
    return (
      <main className="screen">
        <section className="lobby-hero">
          <p className="eyebrow">Multiplayer</p>
          <h1>History unavailable</h1>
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
          <h1>History unavailable</h1>
          <p className="lede">{identityError}</p>
          <button
            type="button"
            className="btn-secondary tactile"
            onClick={() => {
              setIdentity(null);
              setIdentityError(null);
              setIdentityAttempt((a) => a + 1);
            }}
          >
            Try again
          </button>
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

  return (
    <main className="screen mp-screen mp-history">
      {view === "matches" && (
        <>
          <section className="lobby-hero">
            <p className="eyebrow">Multiplayer</p>
            <h1>Match history</h1>
            <p className="lede">Every multiplayer match you played — across all your rooms.</p>
          </section>

          <div className="mp-hist-navlinks" aria-label="Multiplayer learning">
            <button
              type="button"
              className="btn-ghost tactile"
              onClick={() => dispatch({ type: "navigate", screen: "mpStats" })}
            >
              <Trophy size={15} aria-hidden="true" /> Progress
            </button>
            <button
              type="button"
              className="btn-ghost tactile"
              onClick={() => dispatch({ type: "navigate", screen: "mpMistakes" })}
            >
              <History size={15} aria-hidden="true" /> Mistakes
            </button>
          </div>

          <div className="mp-hist-controls">
            <label className="mp-hist-search">
              <Search size={16} aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search room name or code"
                aria-label="Search matches by room name or code"
              />
            </label>
            <div className="mp-hist-chips" role="group" aria-label="Filter matches">
              {(
                [
                  ["all", "All"],
                  ["wins", "Wins"],
                  ["other", "Other placements"],
                ] as [Segment, string][]
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={`mp-hist-chip tactile${segment === value ? " is-active" : ""}`}
                  aria-pressed={segment === value}
                  onClick={() => setSegment(value)}
                >
                  {label}
                </button>
              ))}
              <button
                type="button"
                className="mp-hist-chip tactile"
                onClick={() => setOrder((o) => (o === "new" ? "old" : "new"))}
              >
                {order === "new" ? "Newest first" : "Oldest first"}
              </button>
            </div>
          </div>

          {listLoading ? (
            <ul className="mp-hist-list" aria-busy="true" aria-label="Loading match history">
              {[0, 1, 2, 3].map((i) => (
                <li key={i} className="mp-hist-skel" />
              ))}
            </ul>
          ) : listError ? (
            <div className="mp-hist-state" role="alert">
              <p>{listError}</p>
              <button
                type="button"
                className="btn-secondary tactile"
                onClick={() => void loadMatches(null, false)}
              >
                Try again
              </button>
            </div>
          ) : visible.length === 0 ? (
            <div className="mp-hist-state">
              <History size={28} aria-hidden="true" />
              <p>
                {entries.length === 0
                  ? "No multiplayer matches yet — play a match to start your history."
                  : "No matches match your filters."}
              </p>
              {entries.length === 0 && (
                <button
                  type="button"
                  className="btn-primary tactile"
                  onClick={() => dispatch({ type: "navigate", screen: "multiplayer" })}
                >
                  Play multiplayer
                </button>
              )}
            </div>
          ) : (
            <>
              <ul className="mp-hist-list">
                {visible.map((e) => (
                  <li key={e.matchId} className="mp-hist-item">
                    <div className="mp-hist-card">
                      <div className="mp-hist-card__head">
                        <button
                          type="button"
                          className="mp-hist-card__room"
                          onClick={() => void openRoom(e.roomId)}
                          title="Open room history"
                        >
                          {e.roomName}
                        </button>
                        <code className="mp-hist-card__code">{e.roomCode}</code>
                        <span
                          className={`mp-hist-badge${e.status === "completed" ? " mp-hist-badge--done" : ""}`}
                        >
                          {matchStatusLabel(e.status)}
                        </span>
                      </div>
                      <p className="mp-hist-card__meta">
                        Match #{e.matchIndex} ·{" "}
                        {formatDateTime(Date.parse(e.endedAt ?? e.startedAt))} · {e.questionCount}{" "}
                        questions · {e.playerCount} players
                        {e.deckId ? ` · ${getDeck(e.deckId as DeckId)?.name ?? e.deckId}` : ""}
                        {e.mode ? ` · ${mpModeLabel(e.mode)}` : ""}
                        {e.deckId && e.content
                          ? ` (${describeMpContent(e.deckId as DeckId, e.content) ?? "custom"})`
                          : ""}
                      </p>
                      <div className="mp-hist-card__foot">
                        <span className="mp-hist-card__me">
                          You: <strong>{rankBadge(e.me?.rank)}</strong> ·{" "}
                          {(e.me?.score ?? 0).toLocaleString()} pts
                          {e.me && e.me.rank === 1 && <Trophy size={14} aria-label="First place" />}
                        </span>
                        <button
                          type="button"
                          className="btn-secondary tactile mp-hist-card__cta"
                          onClick={() => void openMatch(e.matchId, "matches")}
                        >
                          View match <ChevronRight size={16} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
              {nextBefore && (
                <div className="mp-footer">
                  <button
                    type="button"
                    className="btn-secondary tactile"
                    disabled={listLoadingMore}
                    onClick={() => void loadMatches(nextBefore, true)}
                  >
                    {listLoadingMore ? "Loading…" : "Load older matches"}
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}

      {view === "room" && (
        <>
          <button
            type="button"
            className="mp-back btn-ghost tactile"
            onClick={() => {
              setView("matches");
              setArchive(null);
            }}
          >
            <ArrowLeft size={16} aria-hidden="true" /> Match history
          </button>
          {archiveLoading ? (
            <ul className="mp-hist-list" aria-busy="true">
              {[0, 1, 2].map((i) => (
                <li key={i} className="mp-hist-skel" />
              ))}
            </ul>
          ) : archiveError ? (
            <div className="mp-hist-state" role="alert">
              <p>{archiveError}</p>
              <button
                type="button"
                className="btn-secondary tactile"
                onClick={() => lastRoomIdRef.current && void openRoom(lastRoomIdRef.current)}
              >
                Try again
              </button>
            </div>
          ) : archive ? (
            <>
              <section className="lobby-hero">
                <p className="eyebrow">Room history</p>
                <h1>{archive.room.name}</h1>
                <p className="lede">
                  <code className="mp-code">{archive.room.code}</code>
                  {archive.room.createdAt
                    ? ` · created ${formatDateTime(Date.parse(archive.room.createdAt))}`
                    : ""}
                </p>
                <p className="mp-hist-stats">
                  <span>
                    <strong>{archive.stats.totalMatches}</strong> matches
                  </span>
                  <span>
                    <Users size={14} aria-hidden="true" />{" "}
                    <strong>{archive.stats.totalParticipants}</strong> players
                  </span>
                  {archive.stats.lastMatchAt && (
                    <span>last played {formatDateTime(Date.parse(archive.stats.lastMatchAt))}</span>
                  )}
                </p>
              </section>

              {archive.matches.length === 0 ? (
                <div className="mp-hist-state">
                  <p>No completed matches recorded in this room yet.</p>
                </div>
              ) : (
                <>
                  <div className="mp-hist-chips mp-hist-chips--end">
                    <button
                      type="button"
                      className="mp-hist-chip tactile"
                      onClick={() => setRoomOrder((o) => (o === "new" ? "old" : "new"))}
                    >
                      {roomOrder === "new" ? "Newest first" : "Oldest first"}
                    </button>
                  </div>
                  <ol className="mp-hist-list mp-hist-list--timeline">
                    {roomMatches.map((m: MpRoomArchiveMatch) => (
                      <li key={m.matchId}>
                        <button
                          type="button"
                          className="mp-hist-timeline"
                          onClick={() => void openMatch(m.matchId, "room")}
                        >
                          <span className="mp-hist-timeline__num">Match #{m.matchIndex}</span>
                          <span className="mp-hist-timeline__meta">
                            {formatDateTime(Date.parse(m.endedAt ?? m.startedAt))} · {m.playerCount}{" "}
                            players · {m.questionCount} questions
                            {m.mode ? ` · ${mpModeLabel(m.mode)}` : ""}
                            {m.deckId && m.content
                              ? ` (${describeMpContent(m.deckId as DeckId, m.content) ?? "custom"})`
                              : ""}
                          </span>
                          <span className="mp-hist-timeline__result">
                            You: <strong>{rankBadge(m.me?.rank)}</strong> ·{" "}
                            {(m.me?.score ?? 0).toLocaleString()} pts
                            {m.me?.rank === 1 && <Trophy size={14} aria-label="First place" />}
                          </span>
                          <span
                            className={`mp-hist-badge${m.status === "completed" ? " mp-hist-badge--done" : ""}`}
                          >
                            {matchStatusLabel(m.status)}
                          </span>
                          <ChevronRight size={18} aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ol>
                </>
              )}
            </>
          ) : null}
        </>
      )}

      {view === "match" && (
        <>
          <button
            type="button"
            className="mp-back btn-ghost tactile"
            onClick={() => {
              setView(detailReturn);
              if (detailReturn === "matches") setDetail(null);
            }}
          >
            <ArrowLeft size={16} aria-hidden="true" />{" "}
            {detailReturn === "room" ? "Room history" : "Match history"}
          </button>
          {detailLoading ? (
            <ul className="mp-hist-list" aria-busy="true">
              {[0, 1, 2].map((i) => (
                <li key={i} className="mp-hist-skel" />
              ))}
            </ul>
          ) : detailError ? (
            <div className="mp-hist-state" role="alert">
              <p>{detailError}</p>
              <button
                type="button"
                className="btn-secondary tactile"
                onClick={() => detail && void openMatch(detail.match.id, detailReturn)}
              >
                Try again
              </button>
            </div>
          ) : detail ? (
            <>
              <section className="lobby-hero">
                <p className="eyebrow">
                  Match #{detail.match.matchIndex}
                  {detail.room ? ` · ${detail.room.name}` : ""}
                </p>
                <h1>{detailOutcome?.title ?? matchStatusLabel(detail.match.status)}</h1>
                <p className="lede">
                  {formatDateTime(Date.parse(detail.match.endedAt ?? detail.match.startedAt))}
                  {detail.match.endedAt && detail.match.startedAt
                    ? ` · took ${formatMs(
                        Date.parse(detail.match.endedAt) - Date.parse(detail.match.startedAt),
                      )}`
                    : ""}
                  {" · "}
                  {detail.match.questionCount} questions · {mpModeLabel(detail.match.settings.mode)}{" "}
                  ·{" "}
                  {getDeck(detail.match.settings.deckId as DeckId)?.name ??
                    detail.match.settings.deckId}
                  {describeMpContent(detail.match.settings.deckId, detail.match.settings.content)
                    ? ` (${describeMpContent(detail.match.settings.deckId, detail.match.settings.content)})`
                    : ""}
                </p>
                {detail.room && (
                  <button
                    type="button"
                    className="btn-ghost tactile mp-detail__roomlink"
                    onClick={() => void openRoom(detail.room!.id)}
                  >
                    Room history: {detail.room.name} <ChevronRight size={14} aria-hidden="true" />
                  </button>
                )}
              </section>

              <section className="mp-results mp-results--plain">
                <section className="mp-results__overview" aria-label="Your result">
                  <h2 className="mp-results__section-title">Your result</h2>
                  <MpResultsOverview
                    me={detail.match.me ?? null}
                    match={detail.match}
                    roomName={detail.room?.name}
                    playerCount={detail.match.standings?.length}
                  />
                </section>
                <aside className="mp-results__standings">
                  <MpResultsStandings standings={detail.match.standings ?? []} />
                </aside>
                {detail.match.review && reviewHasTiming(detail.match.review) && (
                  <section className="mp-results__performance">
                    <h2 className="mp-results__section-title">Performance</h2>
                    <MpResultsPerformance review={detail.match.review} />
                  </section>
                )}
                {detail.match.review && (
                  <section className="mp-results__review">
                    <h2 className="mp-results__section-title">Learning review</h2>
                    <MpQuestionReview review={detail.match.review} />
                  </section>
                )}
              </section>

              {detailPractice?.deckId && detailPractice.all.length > 0 && (
                <section className="mp-practice-cta" aria-label="Practice this match">
                  {missedCount > 0 ? (
                    <>
                      <button
                        type="button"
                        className="btn-primary tactile"
                        onClick={() => startPractice("missed")}
                      >
                        Practice {missedCount} missed question{missedCount === 1 ? "" : "s"}
                      </button>
                      {detailPractice.all.length > missedCount && (
                        <button
                          type="button"
                          className="btn-secondary tactile"
                          onClick={() => startPractice("all")}
                        >
                          Review all {detailPractice.all.length} questions
                        </button>
                      )}
                    </>
                  ) : (
                    <>
                      <p className="mp-hist-perfect">Clean sweep — no missed questions.</p>
                      <button
                        type="button"
                        className="btn-secondary tactile"
                        onClick={() => startPractice("all")}
                      >
                        Review all {detailPractice.all.length} questions
                      </button>
                    </>
                  )}
                </section>
              )}

              <div className="mp-footer mp-footer--wrap">
                {(prevArchiveMatch || nextArchiveMatch) && (
                  <div className="mp-hist-nav" aria-label="Browse matches in this room">
                    {prevArchiveMatch ? (
                      <button
                        type="button"
                        className="btn-ghost tactile"
                        onClick={() => void openMatch(prevArchiveMatch.matchId, "room")}
                      >
                        <ArrowLeft size={16} aria-hidden="true" /> Match #
                        {prevArchiveMatch.matchIndex}
                      </button>
                    ) : (
                      <span />
                    )}
                    {nextArchiveMatch && (
                      <button
                        type="button"
                        className="btn-ghost tactile"
                        onClick={() => void openMatch(nextArchiveMatch.matchId, "room")}
                      >
                        Match #{nextArchiveMatch.matchIndex}{" "}
                        <ChevronRight size={16} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                )}
                <button
                  type="button"
                  className="btn-secondary tactile"
                  onClick={() => void shareDetail()}
                >
                  <Share2 size={16} aria-hidden="true" /> {shared ? "Copied!" : "Share result"}
                </button>
              </div>
            </>
          ) : null}
        </>
      )}
    </main>
  );

  function startPractice(which: "missed" | "all") {
    const d = detail;
    if (!d) return;
    const sets = practiceSetsFromDetail(d.match);
    const questions = which === "missed" ? sets.missed : sets.all;
    if (!sets.deckId || questions.length === 0) return;
    stashMpPractice({
      deckId: sets.deckId,
      all: sets.all,
      returnScreen: "mpHistory",
      matchId: d.match.id,
      matchFrom: detailReturn,
    });
    dispatch({
      type: "startMpPractice",
      deckId: sets.deckId,
      questions,
      now: Date.now(),
    });
  }

  async function shareDetail() {
    const d = detail;
    if (!d) return;
    const me = d.match.me;
    const pts = (me?.score ?? 0).toLocaleString();
    const ctx = `match #${d.match.matchIndex} of "${d.room?.name ?? "a room"}" on Osup Nihongo`;
    // truthful outcome text — official rank only for finishers; DNF shares
    // the preserved score without any placement claim
    let text: string;
    if (me?.rank != null) {
      text = `I finished #${me.rank} with ${pts} pts in ${ctx}.`;
    } else if (me?.status === "surrendered") {
      text = `I scored ${pts} pts before surrendering in ${ctx}.`;
    } else if (me?.status === "forfeited") {
      text = `I scored ${pts} pts in ${ctx} that ended while I was still playing.`;
    } else {
      text = `I scored ${pts} pts in ${ctx}.`;
    }
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({ title: "Osup Nihongo — match result", text });
        return;
      } catch {
        // cancelled — fall through to clipboard
      }
    }
    try {
      await navigator.clipboard?.writeText(text);
      setShared(true);
      window.setTimeout(() => setShared(false), 1600);
    } catch {
      // clipboard unavailable
    }
  }
}
