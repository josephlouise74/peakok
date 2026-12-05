"use client";

import { BookOpen, Flame, Heart, Keyboard, Layers, ListChecks, type LucideIcon } from "lucide-react";
import { DECKS, getBasicCount, getDeck, SPEEDRUN_QUESTION_COUNT } from "../data/decks";
import { buildTyperPool } from "../data/typer";
import type { AppAction, AppState, GameMode, KanjiChallenge, SaveData } from "../types";

interface DeckScreenProps {
  state: AppState;
  dispatch: (action: AppAction) => void;
  save: SaveData;
}

const MODES: { mode: GameMode; name: string; description: string; icon: LucideIcon }[] = [
  { mode: "study", name: "Study", description: "Browse every entry with readings and examples", icon: BookOpen },
  { mode: "speedrun", name: "Speedrun", description: "Beat the clock — fixed set of questions", icon: Flame },
  { mode: "survival", name: "Survival", description: "3 hearts — combos multiply your score", icon: Heart },
  { mode: "typeRomaji", name: "Type the Romaji", description: "Type romaji for every entry", icon: Keyboard },
];

function bestFor(save: SaveData, deckId: string, mode: GameMode, challenge: KanjiChallenge | null): number {
  const suffix = challenge ? `:${challenge}` : "";
  const direct = save.bests[`${deckId}:${mode}${suffix}`];
  if (direct) return direct.score;
  // fall back to any challenge variant for display
  let best = 0;
  for (const [key, value] of Object.entries(save.bests)) {
    if (key.startsWith(`${deckId}:${mode}`) && value.score > best) best = value.score;
  }
  return best;
}

export function DeckScreen({ state, dispatch, save }: DeckScreenProps) {
  const deck = state.deckId ? getDeck(state.deckId) : DECKS[0];
  const isKana = deck.id === "hiragana" || deck.id === "katakana";
  const basicCount = isKana ? getBasicCount(deck.id) : deck.count;
  const fullCount = isKana ? deck.quizCount : deck.count;
  const effectiveCount = state.includeDakuten ? fullCount : basicCount;

  return (
    <main className="screen">
      <button type="button" className="link-back" onClick={() => dispatch({ type: "exitToLobby" })}>
        ← All decks
      </button>

      <section className="deck-hero">
        <span className="deck-hero__native font-kana" style={{ color: `var(${deck.colorToken})` }}>
          {deck.nativeName}
        </span>
        <h1>{deck.name}</h1>
        <p className="lede">
          {deck.count} entries · {effectiveCount} in quizzes
        </p>
      </section>

      {deck.hasChallengeChoice && (
        <section className="option-group">
          <h2>Challenge type</h2>
          <div className="segmented" role="group" aria-label="Kanji challenge type">
            {(["meaning", "reading", "listening"] as const).map((challenge) => (
              <button
                key={challenge}
                type="button"
                className={`segmented__btn${state.challenge === challenge ? " is-active" : ""}`}
                aria-pressed={state.challenge === challenge}
                onClick={() => dispatch({ type: "selectChallenge", challenge })}
              >
                {challenge === "meaning"
                  ? "Meaning → pick English"
                  : challenge === "reading"
                    ? "Reading → pick romaji"
                    : "Listening → pick by ear"}
              </button>
            ))}
          </div>
          {state.challenge === "listening" && (
            <div className="segmented segmented--sub" role="group" aria-label="Listening answer type">
              {(["meaning", "reading"] as const).map((kind) => (
                <button
                  key={kind}
                  type="button"
                  className={`segmented__btn${state.listenKind === kind ? " is-active" : ""}`}
                  aria-pressed={state.listenKind === kind}
                  onClick={() => dispatch({ type: "setListenKind", kind })}
                >
                  {kind === "meaning" ? "Hear → pick meaning" : "Hear → pick romaji"}
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {deck.hasDakutenToggle && (
        <section className="option-group">
          <h2>Quiz pool</h2>
          <div className="segmented" role="group" aria-label="Include dakuten">
            <button
              type="button"
              className={`segmented__btn${!state.includeDakuten ? " is-active" : ""}`}
              aria-pressed={!state.includeDakuten}
              onClick={() => dispatch({ type: "setDakuten", include: false })}
            >
              Basic · {basicCount}
            </button>
            <button
              type="button"
              className={`segmented__btn${state.includeDakuten ? " is-active" : ""}`}
              aria-pressed={state.includeDakuten}
              onClick={() => dispatch({ type: "setDakuten", include: true })}
            >
              + Dakuten · {fullCount}
            </button>
          </div>
        </section>
      )}

      <section className="mode-grid" aria-label="Choose a mode">
        {deck.id === "kanji-n5" && (
          <button
            type="button"
            className="mode-card tactile"
            onClick={() => dispatch({ type: "openPacks" })}
          >
            <span className="mode-card__icon"><Layers size={22} aria-hidden="true" /></span>
            <span className="mode-card__name">Kanji Packs</span>
            <span className="mode-card__desc">Learn in packs, unlock as you master</span>
          </button>
        )}
        {deck.id === "kanji-n5" && (
          <button
            type="button"
            className="mode-card tactile"
            onClick={() => dispatch({ type: "openCustomSet" })}
          >
            <span className="mode-card__icon"><ListChecks size={22} aria-hidden="true" /></span>
            <span className="mode-card__name">Custom Set</span>
            <span className="mode-card__desc">Hand-pick kanji to study and quiz</span>
          </button>
        )}
        <button
          type="button"
          className="mode-card tactile"
          onClick={() => dispatch({ type: "openFlashcardSetup", from: "deck" })}
        >
          <span className="mode-card__icon"><Layers size={22} aria-hidden="true" /></span>
          <span className="mode-card__name">Flashcards</span>
          <span className="mode-card__desc">Flip and grade yourself — optional type-to-check</span>
        </button>
        {MODES.filter(({ mode }) => deck.modes.includes(mode)).map(({ mode, name, description, icon: Icon }) => {
          const best = bestFor(save, deck.id, mode, deck.hasChallengeChoice ? state.challenge : null);
          const modeDescription =
            mode === "typeRomaji"
              ? `Type romaji for ${buildTyperPool(deck.id, state.includeDakuten).length} entries`
              : description;
          return (
            <button
              key={mode}
              type="button"
              className="mode-card tactile"
              onClick={() =>
                mode === "survival"
                  ? dispatch({ type: "openSurvivalSetup" })
                  : dispatch({ type: "chooseMode", mode, now: Date.now() })
              }
            >
              <span className="mode-card__icon"><Icon size={22} aria-hidden="true" /></span>
              <span className="mode-card__name">{name}</span>
              <span className="mode-card__desc">{modeDescription}</span>
              {best > 0 && <span className="mode-card__best">Best {best.toLocaleString()}</span>}
            </button>
          );
        })}
      </section>

      <p className="deck-note">
        Speedrun: {SPEEDRUN_QUESTION_COUNT[deck.id]} questions · Survival: configurable —
        pool, hearts, timer, and ramp.
      </p>
    </main>
  );
}
