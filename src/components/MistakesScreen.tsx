"use client";

import { useState } from "react";
import { Layers, Volume2 } from "lucide-react";
import type { AppAction, AppState, DeckId } from "../types";
import { aggregateFeedback, loadHistory } from "../game/history";
import { getDeck } from "../data/decks";
import { speakJapanese } from "../game/speech";
import type { GameSessionRecord } from "../game/history";

interface MistakesScreenProps {
  state: AppState;
  dispatch: (action: AppAction) => void;
}

const KIND_SHORT: Record<string, string> = {
  incorrect_answer: "wrong",
  timeout: "timeout",
  self_grade_again: "again",
};

export function MistakesScreen({ dispatch }: MistakesScreenProps) {
  const [sessions] = useState<GameSessionRecord[]>(() => loadHistory());
  const items = aggregateFeedback(sessions);

  return (
    <main className="screen mistakes-screen">
      <section className="lobby-hero">
        <p className="eyebrow">Review</p>
        <h1>Mistakes to review</h1>
        <p className="lede">
          {items.length === 0
            ? "Nothing missed yet — mistakes from your sessions will collect here."
            : `${items.length} item${items.length === 1 ? "" : "s"} you've struggled with, most frequent first.`}
        </p>
      </section>

      {items.length > 0 && (
        <ul className="missed__list mistakes-list">
          {items.map((item) => {
            const deckId = item.originDeckId;
            const deck = deckId ? getDeck(deckId as DeckId) : null;
            const kinds = (Object.entries(item.kinds) as [string, number][])
              .filter(([, count]) => count > 0)
              .map(([kind, count]) => `${count}× ${KIND_SHORT[kind] ?? kind}`)
              .join(" · ");
            return (
              <li key={`${item.originDeckId ?? ""}:${item.itemId}`} className="mistakes-row">
                <span className="mistakes-row__main">
                  <span className="missed__item font-kana">{item.itemLabel}</span>
                  <span className="missed__answer">
                    {deck ? `${deck.name} · ` : ""}
                    {item.count}× missed{kinds ? ` · ${kinds}` : ""}
                    {item.lastCorrectAnswer ? ` · answer: ${item.lastCorrectAnswer}` : ""}
                  </span>
                </span>
                <button
                  type="button"
                  className="icon-button icon-button--small"
                  aria-label={`Hear ${item.itemLabel}`}
                  onClick={() => speakJapanese(item.itemLabel)}
                >
                  <Volume2 size={16} aria-hidden="true" />
                </button>
                {deckId && (
                  <button
                    type="button"
                    className="btn-secondary tactile mistakes-row__practice"
                    onClick={() => dispatch({ type: "openDeck", deckId: deckId as DeckId })}
                  >
                    <Layers size={16} aria-hidden="true" /> Practice
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
