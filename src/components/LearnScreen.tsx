"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, RotateCcw, Volume2 } from "lucide-react";
import { KANJI_N5 } from "../data/kanjiN5";
import { getKanjiMastery, kanjiCombinedLevel } from "../game/mastery";
import { speakJapanese } from "../game/speech";
import type { AppAction, AppState, KanjiN5Entry, SaveData } from "../types";

interface LearnScreenProps {
  state: AppState;
  dispatch: (action: AppAction) => void;
  save: SaveData;
}

export function LearnScreen({ state, dispatch, save }: LearnScreenProps) {
  const [index, setIndex] = useState(0);

  const entries = useMemo(() => {
    const wanted = new Set(state.learnIds ?? []);
    const byChar = new Map(KANJI_N5.map((entry) => [entry.character, entry]));
    return (state.learnIds ?? [])
      .map((id) => byChar.get(id))
      .filter((entry): entry is KanjiN5Entry => Boolean(entry) && wanted.has((entry as KanjiN5Entry).character));
  }, [state.learnIds]);

  const entry = entries[index] ?? null;
  const total = entries.length;

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "ArrowLeft") setIndex((i) => Math.max(0, i - 1));
      else if (event.key === "ArrowRight") setIndex((i) => Math.min(total - 1, i + 1));
      else if (event.key === "Escape") dispatch({ type: "navigate", screen: "packs" });
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [total, dispatch]);

  if (!entry || total === 0) {
    return (
      <main className="screen">
        <p className="lede">Nothing to learn yet — unlock a pack first.</p>
        <button
          type="button"
          className="btn-secondary tactile"
          onClick={() => dispatch({ type: "navigate", screen: "packs" })}
        >
          Back to packs
        </button>
      </main>
    );
  }

  const mastery = getKanjiMastery(save.kanjiMastery, entry.character);
  const level = kanjiCombinedLevel(mastery);

  function mark(correct: boolean) {
    dispatch({ type: "markMastery", itemId: entry.character, kind: "meaning", correct });
    dispatch({ type: "markMastery", itemId: entry.character, kind: "reading", correct });
    if (index < total - 1) setIndex(index + 1);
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
          disabled={index === total - 1}
          aria-label="Next card"
        >
          <ChevronRight size={20} aria-hidden="true" />
        </button>
      </div>

      {index === total - 1 && (
        <button
          type="button"
          className="btn-primary tactile"
          onClick={() => dispatch({ type: "navigate", screen: "packs" })}
        >
          Done — back to packs
        </button>
      )}
      <p className="summary__keys">← → to browse · Esc for packs</p>
    </main>
  );
}
