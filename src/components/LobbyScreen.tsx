"use client";

import { BarChart3, Layers, Swords } from "lucide-react";
import { DECKS, getDeckEntries } from "../data/decks";
import type { AppAction, AppState, DeckId, SaveData } from "../types";

interface LobbyScreenProps {
  state: AppState;
  dispatch: (action: AppAction) => void;
  save: SaveData;
}

const MODE_LABELS: Record<string, string> = {
  speedrun: "Speedrun",
  survival: "Survival",
};

function deckTotal(deckId: DeckId): number {
  // mastery denominator = quiz-eligible entries with the full set
  return getDeckEntries(deckId).filter((e) => !("quiz" in e) || e.quiz).length;
}

function bestScoreFor(save: SaveData, deckId: DeckId): number {
  let best = 0;
  for (const [key, value] of Object.entries(save.bests)) {
    if (key.startsWith(`${deckId}:`) && value.score > best) best = value.score;
  }
  return best;
}

export function LobbyScreen({ dispatch, save }: LobbyScreenProps) {
  return (
    <main className="screen">
      <section className="lobby-hero">
        <p className="eyebrow">Osup Nihongo</p>
        <h1>Learn Japanese, one deck at a time</h1>
        <p className="lede">
          Study hiragana, katakana, and JLPT N5 kanji — then test yourself in speedrun and survival
          modes.
        </p>
      </section>

      <section className="deck-grid" aria-label="Choose a deck">
        {DECKS.map((deck) => {
          const total = deckTotal(deck.id);
          const seen = save.seenCorrect[deck.id]?.length ?? 0;
          const mastery = total > 0 ? Math.round((seen / total) * 100) : 0;
          const best = bestScoreFor(save, deck.id);
          return (
            <button
              key={deck.id}
              type="button"
              className="deck-card"
              style={{ ["--deck-color" as string]: `var(${deck.colorToken})` }}
              onClick={() =>
                dispatch(
                  deck.id === "kanji-n5"
                    ? { type: "navigate", screen: "jlptN5" }
                    : { type: "openDeck", deckId: deck.id },
                )
              }
            >
              <span className="deck-card__native font-kana">{deck.nativeName}</span>
              <span className="deck-card__name">{deck.name}</span>
              <span className="deck-card__meta">
                {deck.count} {deck.id === "vocab-opposites" ? "words" : "characters"}
                {deck.id === "kanji-n5"
                  ? " · JLPT N5"
                  : deck.id === "vocab-opposites"
                    ? " · Antonyms"
                    : ""}
              </span>
              <span className="mastery">
                <span className="mastery__label">Mastery {mastery}%</span>
                <span
                  className="mastery__bar"
                  role="progressbar"
                  aria-valuenow={mastery}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <span className="mastery__fill" style={{ width: `${mastery}%` }} />
                </span>
              </span>
              {best > 0 && (
                <span className="deck-card__best">Best {best.toLocaleString()} pts</span>
              )}
            </button>
          );
        })}
      </section>

      <div className="lobby-actions">
        <button
          type="button"
          className="mode-card tactile lobby-flashcards"
          onClick={() => dispatch({ type: "openFlashcardSetup", from: "lobby" })}
        >
          <span className="mode-card__icon">
            <Layers size={22} aria-hidden="true" />
          </span>
          <span className="mode-card__name">Flashcards</span>
          <span className="mode-card__desc">
            Flip, swipe, and grade yourself — mixed decks, type-to-check challenge.
          </span>
        </button>

        <button
          type="button"
          className="mode-card tactile lobby-multiplayer"
          onClick={() => dispatch({ type: "navigate", screen: "multiplayer" })}
        >
          <span className="mode-card__icon">
            <Swords size={22} aria-hidden="true" />
          </span>
          <span className="mode-card__name">Play with friends</span>
          <span className="mode-card__desc">
            Create a private room and race together — no accounts needed.
          </span>
        </button>

        <button
          type="button"
          className="mode-card tactile lobby-progress"
          onClick={() => dispatch({ type: "navigate", screen: "progress" })}
        >
          <span className="mode-card__icon">
            <BarChart3 size={22} aria-hidden="true" />
          </span>
          <span className="mode-card__name">Progress</span>
          <span className="mode-card__desc">Session history, streaks, and mistakes to review.</span>
        </button>
      </div>

      <p className="lobby-hint">
        {MODE_LABELS.speedrun} — answer as many as you can. {MODE_LABELS.survival} — 3 hearts,
        combos multiply your score.
      </p>
    </main>
  );
}
