"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Play, RotateCcw, Volume2 } from "lucide-react";
import { KANJI_N5 } from "../data/kanjiN5";
import { getKanjiMastery, kanjiCombinedLevel } from "../game/mastery";
import { buildLearnQueue } from "../game/learnQueue";
import { speakJapanese } from "../game/speech";
import type { AppAction, AppState, KanjiN5Entry, SaveData } from "../types";

interface LearnScreenProps {
  state: AppState;
  dispatch: (action: AppAction) => void;
  save: SaveData;
}

export function LearnScreen({ state, dispatch, save }: LearnScreenProps) {
  // GameApp keys this screen by learnIds + session prefs, so the queue is
  // built once per session in the initializer — no effect needed
  const [queue, setQueue] = useState<readonly string[]>(() => {
    if (!state.learnIds || state.learnIds.length === 0) return [];
    const prefs = state.learnForceAll
      ? { ...state.learnPrefs, sessionSize: "all" as const }
      : state.learnPrefs;
    return buildLearnQueue(state.learnIds, prefs);
  });
  const [index, setIndex] = useState(0);

  const byChar = useMemo(
    () => new Map(KANJI_N5.map((entry) => [entry.character, entry])),
    [],
  );

  const total = queue.length;
  const finished = total > 0 && index >= total;
  const currentChar = finished ? null : (queue[index] ?? null);
  const entry: KanjiN5Entry | null = currentChar ? (byChar.get(currentChar) ?? null) : null;
  const backScreen = state.learnSource === "custom" ? "customSet" : "packs";

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "ArrowLeft") setIndex((i) => Math.max(0, i - 1));
      else if (event.key === "ArrowRight") setIndex((i) => Math.min(total - 1, i + 1));
      else if (event.key === "Escape") dispatch({ type: "navigate", screen: backScreen });
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [total, dispatch, backScreen]);

  if (finished) {
    return (
      <main className="screen learn-screen">
        <section className="learn-card tactile" aria-live="polite">
          <p className="learn-card__meaning">Session complete — {total} card{total === 1 ? "" : "s"} reviewed.</p>
        </section>
        <div className="learn-actions">
          {state.learnSource === "custom" && (
            <button
              type="button"
              className="btn-primary tactile"
              onClick={() => dispatch({ type: "startCustomSetQuiz", kind: "mixed", now: Date.now() })}
            >
              <Play size={16} aria-hidden="true" /> Finish → Play quiz
            </button>
          )}
          <button
            type="button"
            className="btn-secondary tactile"
            onClick={() => dispatch({ type: "navigate", screen: backScreen })}
          >
            {state.learnSource === "custom" ? "Back to custom set" : "Done — back to packs"}
          </button>
        </div>
      </main>
    );
  }

  if (!entry) {
    return (
      <main className="screen">
        <p className="lede">Nothing to learn yet — pick some kanji first.</p>
        <button
          type="button"
          className="btn-secondary tactile"
          onClick={() => dispatch({ type: "navigate", screen: backScreen })}
        >
          {state.learnSource === "custom" ? "Back to custom set" : "Back to packs"}
        </button>
      </main>
    );
  }

  const mastery = getKanjiMastery(save.kanjiMastery, entry.character);
  const level = kanjiCombinedLevel(mastery);
  const character = entry.character;

  function mark(correct: boolean) {
    dispatch({ type: "markMastery", itemId: character, kind: "meaning", correct });
    dispatch({ type: "markMastery", itemId: character, kind: "reading", correct });
    // Again re-queues the card at the end of the session queue
    if (!correct) setQueue((q) => [...q, character]);
    setIndex((i) => i + 1);
  }

  return (
    <main className="screen learn-screen">
      <p className="learn-progress">
        Card {index + 1} of {total} · mastery level {level}/4
      </p>

      <section className="learn-card tactile" aria-live="polite">
        <div className="learn-card__head">
          <p className="learn-card__glyph font-kana">{entry.character}</p>
          <button
            type="button"
            className="icon-button"
            aria-label="Play pronunciation"
            onClick={() => speakJapanese(entry.example.word)}
          >
            <Volume2 size={20} aria-hidden="true" />
          </button>
        </div>
        <p className="learn-card__meaning">{entry.meaning}</p>
        <dl className="study-readings">
          <div>
            <dt>On&apos;yomi</dt>
            <dd>{entry.onyomi.length ? entry.onyomi.map((x) => `${x.kana} (${x.romaji})`).join("、 ") : "—"}</dd>
          </div>
          <div>
            <dt>Kun&apos;yomi</dt>
            <dd>{entry.kunyomi.length ? entry.kunyomi.map((x) => `${x.kana} (${x.romaji})`).join("、 ") : "—"}</dd>
          </div>
        </dl>
        <div className="study-example">
          <span className="font-kana">{entry.example.word}</span>
          <span>{entry.example.reading}</span>
          <span className="study-example__meaning">{entry.example.meaning}</span>
        </div>
      </section>

      <div className="learn-actions">
        <button
          type="button"
          className="btn-secondary tactile learn-actions__nav"
          onClick={() => setIndex((i) => Math.max(0, i - 1))}
          disabled={index === 0}
          aria-label="Previous card"
        >
          <ChevronLeft size={20} aria-hidden="true" />
        </button>
        <button type="button" className="btn-secondary tactile" onClick={() => mark(false)}>
          <RotateCcw size={16} aria-hidden="true" /> Again
        </button>
        <button type="button" className="btn-primary tactile" onClick={() => mark(true)}>
          Got it
        </button>
        <button
          type="button"
          className="btn-secondary tactile learn-actions__nav"
          onClick={() => setIndex((i) => Math.min(total - 1, i + 1))}
          disabled={index >= total - 1}
          aria-label="Next card"
        >
          <ChevronRight size={20} aria-hidden="true" />
        </button>
      </div>

      <p className="summary__keys">← → to browse · Esc to go back</p>
    </main>
  );
}
