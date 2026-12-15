"use client";

import { useMemo } from "react";
import { ArrowLeft, CheckCircle2, GraduationCap, ListChecks, RotateCcw } from "lucide-react";
import type { AppAction, AppState } from "../../types";
import { getDeck } from "../../data/decks";
import { formatMs } from "../../game/logic";
import {
  clearMpPracticeStash,
  queueMpHistoryOpen,
  readMpPracticeStash,
} from "../../game/mpPractice";

/**
 * Practice completion summary — deliberately separate from the official
 * SummaryScreen: practice is learning, not a scored match. No bests, no
 * game-session record, no leaderboard implications — only mastery credit,
 * which already flowed through the normal answers pipeline.
 */
export function MpPracticeDoneScreen({
  state,
  dispatch,
}: {
  state: AppState;
  dispatch: (action: AppAction) => void;
}) {
  const stash = useMemo(() => readMpPracticeStash(), []);
  const total = state.questions.length;
  const correct = state.correctCount;
  const missed = state.mistakes;
  const accuracy = state.answeredCount > 0 ? Math.round((correct / state.answeredCount) * 100) : 0;
  const deck = state.deckId ? getDeck(state.deckId) : null;
  const allCount = stash?.all.length ?? 0;
  const canReviewAll = allCount > total;

  function goBack() {
    const s = stash;
    clearMpPracticeStash();
    if (s?.returnScreen === "mpHistory" && s.matchId) {
      queueMpHistoryOpen({ matchId: s.matchId, from: s.matchFrom ?? "matches" });
      dispatch({ type: "navigate", screen: "mpHistory" });
    } else {
      dispatch({ type: "navigate", screen: s?.returnScreen ?? "mpMistakes" });
    }
  }

  function reviewAll() {
    const s = stash;
    if (!s || s.all.length <= total) return;
    dispatch({
      type: "startMpPractice",
      deckId: s.deckId,
      questions: s.all,
      now: Date.now(),
    });
  }

  return (
    <main className="screen mp-screen mp-practice-done">
      <section className="lobby-hero">
        <p className="eyebrow">Practice{deck ? ` · ${deck.name}` : ""}</p>
        <h1>
          {missed.length === 0 ? (
            <>
              <CheckCircle2 size={22} aria-hidden="true" /> All correct!
            </>
          ) : (
            "Practice complete"
          )}
        </h1>
        <p className="lede">
          {total} question{total === 1 ? "" : "s"} · {correct} correct · {missed.length} still
          missed · {accuracy}% accuracy
          {state.elapsedMs > 0 ? ` · ${formatMs(state.elapsedMs)}` : ""}
        </p>
      </section>

      <div className="summary__stats">
        <div className="summary__stat">
          <span>Practiced</span>
          <strong>{total}</strong>
        </div>
        <div className="summary__stat">
          <span>Correct</span>
          <strong>{correct}</strong>
        </div>
        <div className="summary__stat">
          <span>Missed</span>
          <strong>{missed.length}</strong>
        </div>
        <div className="summary__stat">
          <span>Accuracy</span>
          <strong>{accuracy}%</strong>
        </div>
      </div>

      {missed.length > 0 && (
        <section className="mp-review" aria-label="Questions still missed">
          <h2>Still needs work</h2>
          <ul className="mp-review__list">
            {missed.map((m, i) => (
              <li key={`${m.itemId}-${i}`} className="mp-review__item">
                <p className="mp-review__prompt font-kana">{m.itemLabel}</p>
                <p className="mp-review__answer">
                  You: {m.chosen} · Answer: {m.correct}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mp-footer mp-footer--wrap">
        <button
          type="button"
          className="btn-primary tactile"
          onClick={() => dispatch({ type: "restartRound", now: Date.now() })}
        >
          <RotateCcw size={16} aria-hidden="true" /> Practice again
        </button>
        {canReviewAll && (
          <button type="button" className="btn-secondary tactile" onClick={reviewAll}>
            <ListChecks size={16} aria-hidden="true" /> Review all {allCount} questions
          </button>
        )}
        <button type="button" className="btn-secondary tactile" onClick={goBack}>
          <ArrowLeft size={16} aria-hidden="true" />{" "}
          {stash?.returnScreen === "mpHistory" ? "Back to match" : "Done"}
        </button>
      </div>
      <p className="lobby-hint">
        <GraduationCap size={14} aria-hidden="true" /> Practice answers update your mastery like any
        other round — your match results are unchanged.
      </p>
    </main>
  );
}
