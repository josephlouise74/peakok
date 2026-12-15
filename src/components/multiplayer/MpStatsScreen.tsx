"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, History, ListChecks, Trophy } from "lucide-react";
import type { AppAction } from "../../types";
import { getDeck } from "../../data/decks";
import type { DeckId } from "../../types";
import {
  mpApi,
  MpApiError,
  normalizeMyStats,
  type MpMyStatsResponse,
  type MpStats,
} from "../../game/mpApi";
import { getMpIdentity, type MpIdentity } from "../../game/mpSession";
import type { MpAuth } from "./MultiplayerScreen";
import { formatDateTime } from "../historyFormat";

/**
 * Personal multiplayer statistics — server-computed aggregates over the
 * caller's completed matches (rooms-api `my_stats`). Stored ranks/scores are
 * authoritative; ratios are null (shown as "—") when there's no denominator.
 */

function apiMessage(e: unknown): string {
  if (e instanceof MpApiError) {
    if (e.code === "unknown_action") {
      return "Multiplayer progress isn't available on this server yet — try again later.";
    }
    return e.message;
  }
  return e instanceof Error ? e.message : "Something went wrong";
}

function pct(v: number | null): string {
  return v === null ? "—" : `${Math.round(v * 100)}%`;
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="summary__stat">
      <span>{label}</span>
      <strong>{value}</strong>
      {hint && <em className="mp-stat__hint">{hint}</em>}
    </div>
  );
}

/** Accuracy-per-match sparkline — plain SVG, no chart dependency. */
function AccuracyTrend({ points }: { points: { accuracy: number | null; label: string }[] }) {
  const W = 320;
  const H = 72;
  const PAD = 4;
  const vals = points.map((p) => p.accuracy).filter((v): v is number => v !== null);
  if (vals.length < 2) return null;
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || 1;
  const coords = points
    .map((p, i) => {
      if (p.accuracy === null) return null;
      const x = PAD + (i / Math.max(1, points.length - 1)) * (W - PAD * 2);
      const y = H - PAD - ((p.accuracy - min) / span) * (H - PAD * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .filter(Boolean)
    .join(" ");
  return (
    <svg
      className="mp-trend"
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label="Accuracy across recent matches"
      preserveAspectRatio="none"
    >
      <polyline points={coords} fill="none" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

export function MpStatsScreen({
  dispatch,
  auth,
}: {
  dispatch: (action: AppAction) => void;
  auth: MpAuth;
}) {
  const [identity, setIdentity] = useState<MpIdentity | null>(null);
  const [identityError, setIdentityError] = useState<string | null>(null);
  const [identityAttempt, setIdentityAttempt] = useState(0);
  const [data, setData] = useState<MpMyStatsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const identityRef = useRef<MpIdentity | null>(null);
  useEffect(() => {
    identityRef.current = identity;
  }, [identity]);

  useEffect(() => {
    let alive = true;
    if (auth.loading) return;
    getMpIdentity({ user: auth.user, client: auth.client })
      .then((id) => {
        if (!alive) return;
        if (!id) {
          setIdentityError("Multiplayer stats are unavailable right now.");
          return;
        }
        setIdentity(id);
      })
      .catch(() => alive && setIdentityError("Could not establish a multiplayer session."));
    return () => {
      alive = false;
    };
  }, [auth.user, auth.client, auth.loading, identityAttempt]);

  const load = useCallback(async () => {
    const id = identityRef.current;
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const raw = await mpApi<Record<string, unknown>>(id.client, { action: "my_stats" });
      setData(normalizeMyStats(raw));
    } catch (e) {
      setError(apiMessage(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!identity) return;
    const t = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(t);
  }, [identity, load]);

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
    return (
      <main className="screen">
        <section className="lobby-hero">
          <p className="eyebrow">Multiplayer</p>
          <h1>Stats unavailable</h1>
          <p className="lede">Multiplayer needs Supabase, which is not configured on this build.</p>
        </section>
      </main>
    );
  }

  if (identityError) {
    return (
      <main className="screen">
        <section className="lobby-hero">
          <p className="eyebrow">Multiplayer</p>
          <h1>Stats unavailable</h1>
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
      </main>
    );
  }

  const stats: MpStats | null = data?.stats ?? null;
  const trendPoints = [...(data?.trend ?? [])].reverse().map((t) => ({
    accuracy: t.answered > 0 ? t.correct / t.answered : null,
    label: formatDateTime(Date.parse(t.endedAt)),
  }));

  return (
    <main className="screen mp-screen mp-stats">
      <section className="lobby-hero">
        <p className="eyebrow">Multiplayer</p>
        <h1>Your progress</h1>
        <p className="lede">
          {stats && stats.matches > 0
            ? `${stats.matches} completed match${stats.matches === 1 ? "" : "es"} across ${stats.roomsPlayed} room${stats.roomsPlayed === 1 ? "" : "s"}.`
            : "Finish a multiplayer match and your stats will show up here."}
        </p>
      </section>

      <div className="mp-hist-navlinks" aria-label="Multiplayer learning">
        <button
          type="button"
          className="btn-ghost tactile"
          onClick={() => dispatch({ type: "navigate", screen: "mpMistakes" })}
        >
          <ListChecks size={15} aria-hidden="true" /> Mistakes
        </button>
        <button
          type="button"
          className="btn-ghost tactile"
          onClick={() => dispatch({ type: "navigate", screen: "mpHistory" })}
        >
          <History size={15} aria-hidden="true" /> Match history
        </button>
      </div>

      {loading ? (
        <ul className="mp-hist-list" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <li key={i} className="mp-hist-skel" />
          ))}
        </ul>
      ) : error ? (
        <div className="mp-hist-state" role="alert">
          <p>{error}</p>
          <button type="button" className="btn-secondary tactile" onClick={() => void load()}>
            Try again
          </button>
        </div>
      ) : !stats || stats.matches === 0 ? (
        <div className="mp-hist-state">
          <Trophy size={28} aria-hidden="true" />
          <p>No completed multiplayer matches yet — play one to start tracking progress.</p>
          <button
            type="button"
            className="btn-primary tactile"
            onClick={() => dispatch({ type: "navigate", screen: "multiplayer" })}
          >
            Play multiplayer
          </button>
        </div>
      ) : (
        <>
          <section className="mp-stats__section" aria-label="Performance">
            <h2 className="progress-section__title">Performance</h2>
            <div className="summary__stats">
              <Stat label="Matches" value={String(stats.matches)} />
              <Stat label="Wins" value={String(stats.wins)} hint={pct(stats.winRate)} />
              <Stat label="Podiums" value={String(stats.podiums)} />
              <Stat
                label="Avg rank"
                value={stats.avgRank !== null ? `#${stats.avgRank.toFixed(1)}` : "—"}
              />
              <Stat
                label="Avg score"
                value={stats.avgScore !== null ? Math.round(stats.avgScore).toLocaleString() : "—"}
              />
              <Stat label="Best score" value={stats.bestScore.toLocaleString()} />
            </div>
          </section>

          <section className="mp-stats__section" aria-label="Learning">
            <h2 className="progress-section__title">Learning</h2>
            <div className="summary__stats">
              <Stat
                label="Accuracy"
                value={pct(stats.accuracy)}
                hint={`${stats.totalCorrect}/${stats.totalAnswered} correct`}
              />
              <Stat
                label="Questions"
                value={String(stats.totalAnswered)}
                hint={`of ${stats.questionsAvailable} dealt`}
              />
            </div>
          </section>

          {data && data.byDeck.length > 1 && (
            <section className="mp-stats__section" aria-label="By deck">
              <h2 className="progress-section__title">By deck</h2>
              <ul className="mp-stats__decks">
                {data.byDeck.map((d) => (
                  <li key={d.deckId} className="mp-stats__deck">
                    <span className="mp-stats__deck-name">
                      {getDeck(d.deckId as DeckId)?.name ?? d.deckId}
                    </span>
                    <span className="mp-stats__deck-meta">
                      {d.matches} match{d.matches === 1 ? "" : "es"} · {pct(d.accuracy)} acc ·{" "}
                      {pct(d.winRate)} wins
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="mp-stats__section" aria-label="Recent form">
            <h2 className="progress-section__title">Recent form</h2>
            {trendPoints.length >= 3 ? (
              <figure className="mp-trend-wrap">
                <AccuracyTrend points={trendPoints} />
                <figcaption className="mp-trend__caption">
                  Accuracy across your last {trendPoints.length} matches (oldest → newest)
                </figcaption>
              </figure>
            ) : (
              <p className="mp-hist-state mp-hist-state--inline">
                Play a few more matches to see your accuracy trend.
              </p>
            )}
          </section>
        </>
      )}

      <div className="mp-footer">
        <button
          type="button"
          className="btn-secondary tactile"
          onClick={() => dispatch({ type: "navigate", screen: "mpMistakes" })}
        >
          <ListChecks size={16} aria-hidden="true" /> Mistakes to practice
        </button>
        <button
          type="button"
          className="btn-ghost tactile"
          onClick={() => dispatch({ type: "exitToLobby" })}
        >
          <ArrowLeft size={16} aria-hidden="true" /> Back
        </button>
      </div>
    </main>
  );
}
