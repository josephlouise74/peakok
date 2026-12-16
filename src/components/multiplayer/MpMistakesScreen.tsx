"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  GraduationCap,
  History,
  ListChecks,
  Trophy,
} from "lucide-react";
import type { AppAction, DeckId, QuizQuestion } from "../../types";
import { getDeck } from "../../data/decks";
import { isMpDeckId } from "../../game/mpQuestions";
import {
  mpApi,
  MpApiError,
  normalizeMyMistakes,
  type MpMistakeItem,
  type MpMyMistakesResponse,
} from "../../game/mpApi";
import { getMpIdentity, type MpIdentity } from "../../game/mpSession";
import {
  addMpSaved,
  loadMpSaved,
  mistakeToQuestion,
  removeMpSaved,
  stashMpPractice,
  type MpSavedItem,
} from "../../game/mpPractice";
import type { MpAuth } from "./MultiplayerScreen";
import { formatDateTime } from "../historyFormat";

/**
 * Aggregate "Mistakes to practice" — the caller's incorrect answers across
 * all completed multiplayer matches (rooms-api `my_mistakes`), grouped by
 * stable learning item, plus a small saved-for-review collection kept in
 * owner-scoped localStorage. Practice sessions reuse the mpPractice round —
 * they never touch match records.
 */

const PRACTICE_ALL_CAP = 60;

function apiMessage(e: unknown): string {
  if (e instanceof MpApiError) {
    if (e.code === "unknown_action") {
      return "Mistake review isn't available on this server yet — try again later.";
    }
    return e.message;
  }
  return e instanceof Error ? e.message : "Something went wrong";
}

function deckIdOf(q: QuizQuestion | undefined, fallback: DeckId): DeckId {
  return q?.originDeckId && isMpDeckId(q.originDeckId) ? q.originDeckId : fallback;
}

export function MpMistakesScreen({
  dispatch,
  auth,
}: {
  dispatch: (action: AppAction) => void;
  auth: MpAuth;
}) {
  const [identity, setIdentity] = useState<MpIdentity | null>(null);
  const [identityError, setIdentityError] = useState<string | null>(null);
  const [identityAttempt, setIdentityAttempt] = useState(0);
  const [data, setData] = useState<MpMyMistakesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<MpSavedItem[]>([]);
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
          setIdentityError("Mistake review is unavailable right now.");
          return;
        }
        setIdentity(id);
      })
      .catch(() => alive && setIdentityError("Could not establish a multiplayer session."));
    return () => {
      alive = false;
    };
  }, [auth.user, auth.client, auth.loading, identityAttempt]);

  useEffect(() => {
    if (!identity) return;
    const t = window.setTimeout(() => setSaved(loadMpSaved(identity.userId)), 0);
    return () => window.clearTimeout(t);
  }, [identity]);

  const load = useCallback(async () => {
    const id = identityRef.current;
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const raw = await mpApi<Record<string, unknown>>(id.client, { action: "my_mistakes" });
      setData(normalizeMyMistakes(raw));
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

  const startPractice = useCallback(
    (questions: QuizQuestion[], fallbackDeck: DeckId, all: QuizQuestion[]) => {
      if (questions.length === 0) return;
      const deckId = deckIdOf(questions[0], fallbackDeck);
      stashMpPractice({ deckId, all, returnScreen: "mpMistakes" });
      dispatch({ type: "startMpPractice", deckId, questions, now: Date.now() });
    },
    [dispatch],
  );

  function practiceItems(items: MpMistakeItem[]) {
    const questions = items
      .map(mistakeToQuestion)
      .filter((q): q is QuizQuestion => q !== null)
      .slice(0, PRACTICE_ALL_CAP);
    const fallback = isMpDeckId(items[0]?.deckId) ? (items[0].deckId as DeckId) : "hiragana";
    startPractice(questions, fallback, questions);
  }

  function practiceOne(m: MpMistakeItem) {
    const q = mistakeToQuestion(m);
    if (!q) return;
    startPractice([q], isMpDeckId(m.deckId) ? (m.deckId as DeckId) : "hiragana", [q]);
  }

  function practiceSaved() {
    const questions = saved.map((s) => s.question);
    const fallback = saved[0]?.deckId ?? "hiragana";
    startPractice(questions, fallback, questions);
  }

  function toggleSave(m: MpMistakeItem) {
    const id = identityRef.current;
    if (!id) return;
    if (saved.some((s) => s.key === m.key)) {
      setSaved(removeMpSaved(id.userId, m.key));
      return;
    }
    const question = mistakeToQuestion(m);
    if (!question) return;
    const item: Omit<MpSavedItem, "savedAt"> = {
      key: m.key,
      question,
      itemLabel: m.itemLabel,
      prompt: m.prompt,
      deckId: isMpDeckId(m.deckId) ? (m.deckId as DeckId) : "hiragana",
      roomName: m.roomName,
    };
    setSaved(addMpSaved(id.userId, item));
  }

  function removeSaved(key: string) {
    const id = identityRef.current;
    if (id) setSaved(removeMpSaved(id.userId, key));
  }

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
    return (
      <main className="screen">
        <section className="lobby-hero">
          <p className="eyebrow">Multiplayer</p>
          <h1>Unavailable</h1>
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
          <h1>Mistakes unavailable</h1>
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

  const mistakes = data?.mistakes ?? [];
  const savedKeys = new Set(saved.map((s) => s.key));

  return (
    <main className="screen mp-screen mp-mistakes">
      <section className="lobby-hero">
        <p className="eyebrow">Multiplayer</p>
        <h1>Mistakes to practice</h1>
        <p className="lede">
          {mistakes.length > 0
            ? `${mistakes.length} item${mistakes.length === 1 ? "" : "s"} you missed across your matches — most recent first.`
            : "Questions you miss in multiplayer will collect here for practice."}
        </p>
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
          onClick={() => dispatch({ type: "navigate", screen: "mpHistory" })}
        >
          <History size={15} aria-hidden="true" /> Match history
        </button>
      </div>

      {loading ? (
        <ul className="mp-hist-list" aria-busy="true">
          {[0, 1, 2, 3].map((i) => (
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
      ) : mistakes.length === 0 && saved.length === 0 ? (
        <div className="mp-hist-state">
          <ListChecks size={28} aria-hidden="true" />
          <p>
            {data && data.total === 0
              ? "No missed questions yet — mistakes from your multiplayer matches will appear here."
              : "No practiceable mistakes found."}
          </p>
        </div>
      ) : (
        <>
          {mistakes.length > 0 && (
            <div className="mp-practice-cta">
              <button
                type="button"
                className="btn-primary tactile"
                onClick={() => practiceItems(mistakes)}
              >
                <GraduationCap size={16} aria-hidden="true" /> Practice all{" "}
                {Math.min(mistakes.length, PRACTICE_ALL_CAP)} questions
              </button>
            </div>
          )}

          {mistakes.length > 0 && (
            <ul className="missed__list mistakes-list mp-mistakes__list">
              {mistakes.map((m) => {
                const deck = getDeck(isMpDeckId(m.deckId) ? (m.deckId as DeckId) : "hiragana");
                const isSaved = savedKeys.has(m.key);
                return (
                  <li key={m.key} className="mistakes-row mp-mistake">
                    <span className="mistakes-row__main">
                      <span className="missed__item font-kana">{m.prompt}</span>
                      <span className="missed__answer">
                        {deck?.name ?? m.deckId}
                        {m.kind ? ` · ${m.kind}` : ""} · missed {m.missCount}×
                        {m.chosenText
                          ? ` · you: ${m.chosenText}`
                          : m.chosenLabel
                            ? ` · you: ${m.chosenLabel}`
                            : ""}
                        {m.answerLabel ? ` · answer: ${m.answerLabel}` : ""}
                        {m.typeAccepted && m.typeAccepted.length > 1
                          ? ` · ${m.typeAccepted.length} readings accepted`
                          : ""}
                        {` · ${m.roomName} · ${formatDateTime(Date.parse(m.lastMissedAt))}`}
                      </span>
                    </span>
                    <button
                      type="button"
                      className="icon-button icon-button--small"
                      aria-label={
                        isSaved ? `Remove ${m.itemLabel} from saved` : `Save ${m.itemLabel}`
                      }
                      aria-pressed={isSaved}
                      onClick={() => toggleSave(m)}
                    >
                      {isSaved ? (
                        <BookmarkCheck size={16} aria-hidden="true" />
                      ) : (
                        <Bookmark size={16} aria-hidden="true" />
                      )}
                    </button>
                    <button
                      type="button"
                      className="btn-secondary tactile mistakes-row__practice"
                      onClick={() => practiceOne(m)}
                    >
                      Practice
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {saved.length > 0 && (
            <section className="mp-mistakes__saved" aria-label="Saved for review">
              <h2 className="progress-section__title">Saved for review</h2>
              <div className="mp-practice-cta">
                <button type="button" className="btn-secondary tactile" onClick={practiceSaved}>
                  <GraduationCap size={16} aria-hidden="true" /> Practice saved ({saved.length})
                </button>
              </div>
              <ul className="missed__list mistakes-list">
                {saved.map((s) => (
                  <li key={s.key} className="mistakes-row">
                    <span className="mistakes-row__main">
                      <span className="missed__item font-kana">{s.prompt}</span>
                      <span className="missed__answer">
                        {getDeck(s.deckId)?.name ?? s.deckId}
                        {s.roomName ? ` · ${s.roomName}` : ""} · saved {formatDateTime(s.savedAt)}
                      </span>
                    </span>
                    <button
                      type="button"
                      className="icon-button icon-button--small"
                      aria-label={`Remove ${s.itemLabel} from saved`}
                      onClick={() => removeSaved(s.key)}
                    >
                      <BookmarkCheck size={16} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="btn-secondary tactile mistakes-row__practice"
                      onClick={() => startPractice([s.question], s.deckId, [s.question])}
                    >
                      Practice
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      <div className="mp-footer">
        <button
          type="button"
          className="btn-ghost tactile"
          onClick={() => dispatch({ type: "navigate", screen: "progress" })}
        >
          <ArrowLeft size={16} aria-hidden="true" /> Progress
        </button>
      </div>
    </main>
  );
}
