"use client";

import { useMemo } from "react";
import { Play } from "lucide-react";
import { DECKS, getDeck, getBasicCount } from "../data/decks";
import { resolveFlashcardPool, type FlashcardContext } from "../game/flashcards";
import { defaultFlashcardConfig } from "../game/reducer";
import type {
  AppAction,
  AppState,
  FlashcardChallengeMode,
  FlashcardConfig,
  FlashcardDeckId,
  FlashcardPoolFilter,
  FlashcardSessionSize,
  PackQuizKind,
  SaveData,
} from "../types";

interface FlashcardSetupScreenProps {
  state: AppState;
  dispatch: (action: AppAction) => void;
  save: SaveData;
}

const POOL_FILTERS: { value: FlashcardPoolFilter; label: string; kanjiOnly?: boolean }[] = [
  { value: "all", label: "All cards" },
  { value: "unmastered", label: "Unmastered" },
  { value: "weak", label: "Weak / unseen" },
  { value: "custom", label: "Custom set", kanjiOnly: true },
];

const QUESTION_TYPES: { value: PackQuizKind; label: string }[] = [
  { value: "meaning", label: "Meaning" },
  { value: "reading", label: "Reading" },
  { value: "mixed", label: "Mixed" },
];

const CHALLENGE_MODES: { value: FlashcardChallengeMode; label: string }[] = [
  { value: "flip", label: "Flip & grade" },
  { value: "type", label: "Type to check" },
];

const SESSION_SIZES: { value: FlashcardSessionSize; label: string }[] = [
  { value: 10, label: "10" },
  { value: 20, label: "20" },
  { value: "all", label: "All" },
];

const DECK_OPTIONS: { value: FlashcardDeckId; label: string; native: string }[] = [
  ...DECKS.map((deck) => ({ value: deck.id as FlashcardDeckId, label: deck.name, native: deck.nativeName })),
  { value: "mixed", label: "Mixed", native: "全て" },
];

export function FlashcardSetupScreen({ state, dispatch, save }: FlashcardSetupScreenProps) {
  const config = state.flashcardConfig ?? defaultFlashcardConfig("mixed");

  const hasKanji = config.deckId === "kanji-n5" || config.deckId === "mixed";
  const hasKana =
    config.deckId === "hiragana" || config.deckId === "katakana" || config.deckId === "mixed";

  const ctx = useMemo<FlashcardContext>(
    () => ({
      includeDakuten: state.includeDakuten,
      kanjiMastery: save.kanjiMastery,
      kanaMastery: save.kanaMastery,
      vocabMastery: save.vocabMastery,
      seenCorrect: save.seenCorrect,
      customSets: save.customSets,
      customSelection: save.customSelection,
    }),
    [
      state.includeDakuten,
      save.kanjiMastery,
      save.kanaMastery,
      save.vocabMastery,
      save.seenCorrect,
      save.customSets,
      save.customSelection,
    ],
  );

  const poolCount = useMemo(
    () => resolveFlashcardPool(config, ctx).length,
    [config, ctx],
  );

  const patch = (next: Partial<FlashcardConfig>) =>
    dispatch({ type: "updateFlashcardPref", patch: next });

  const customAvailable =
    save.customSets.length > 0 || save.customSelection.length > 0;
  const poolFilters = POOL_FILTERS.map((option) => ({
    ...option,
    disabled:
      (option.kanjiOnly && !hasKanji) ||
      (option.value === "custom" && !customAvailable),
  }));

  const deckLabel =
    config.deckId === "mixed" ? "Mixed decks" : getDeck(config.deckId).name;

  return (
    <main className="screen">
      <button
        type="button"
        className="link-back"
        onClick={() =>
          dispatch(
            state.flashcardFrom === "deck"
              ? { type: "navigate", screen: "deck" }
              : { type: "exitToLobby" },
          )
        }
      >
        ← Back
      </button>

      <section className="deck-hero">
        <h1>Flashcards</h1>
        <p className="lede">
          Flip the card, recall the answer, grade yourself — {poolCount} card
          {poolCount === 1 ? "" : "s"} in this pool.
        </p>
      </section>

      <section className="option-group">
        <h2>Deck</h2>
        <div className="segmented segmented--wrap" role="group" aria-label="Deck">
          {DECK_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              className={`segmented__btn${config.deckId === option.value ? " is-active" : ""}`}
              aria-pressed={config.deckId === option.value}
              onClick={() => patch({ deckId: option.value })}
            >
              <span className="font-kana">{option.native}</span> {option.label}
            </button>
          ))}
        </div>
      </section>

      <section className="option-group">
        <h2>Card pool</h2>
        <div className="segmented segmented--wrap" role="group" aria-label="Card pool">
          {poolFilters.map((option) => (
            <button
              key={option.value}
              type="button"
              className={`segmented__btn${config.poolFilter === option.value ? " is-active" : ""}`}
              aria-pressed={config.poolFilter === option.value}
              disabled={option.disabled}
              title={
                option.disabled
                  ? option.kanjiOnly && !hasKanji
                    ? "Kanji only"
                    : "Save a custom set in Custom Set first"
                  : undefined
              }
              onClick={() => patch({ poolFilter: option.value })}
            >
              {option.label}
            </button>
          ))}
        </div>
        {config.poolFilter === "custom" && hasKanji && save.customSets.length > 0 && (
          <label className="survival-custom__field flashcard-setup__set">
            <span>Study set</span>
            <select
              value={config.customSetId ?? ""}
              onChange={(event) =>
                patch({ customSetId: event.target.value || null })
              }
            >
              <option value="">Current selection ({save.customSelection.length})</option>
              {save.customSets.map((set) => (
                <option key={set.id} value={set.id}>
                  {set.name} ({set.characters.length})
                </option>
              ))}
            </select>
          </label>
        )}
        {config.poolFilter === "custom" && !customAvailable && (
          <p className="deck-note">Save a custom set from the Kanji deck first.</p>
        )}
      </section>

      {hasKanji && (
        <section className="option-group">
          <h2>Ask for</h2>
          <div className="segmented" role="group" aria-label="Question type">
            {QUESTION_TYPES.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                className={`segmented__btn${(config.questionKind ?? "mixed") === value ? " is-active" : ""}`}
                aria-pressed={(config.questionKind ?? "mixed") === value}
                onClick={() => patch({ questionKind: value })}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="deck-note">
            {config.challengeMode === "type"
              ? hasKana
                ? "Applies to kanji cards only — kana always asks for romaji."
                : "Kanji cards only."
              : "Shown as a tag on each kanji card."}
          </p>
        </section>
      )}

      <section className="option-group">
        <h2>Challenge</h2>
        <div className="segmented" role="group" aria-label="Challenge mode">
          {CHALLENGE_MODES.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              className={`segmented__btn${config.challengeMode === value ? " is-active" : ""}`}
              aria-pressed={config.challengeMode === value}
              onClick={() => patch({ challengeMode: value })}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="deck-note">
          {config.challengeMode === "type"
            ? "One try per card — a wrong submit reveals the answer."
            : "Tap or swipe up to flip · swipe left/right to grade · Space flips, ←/→ grades."}
        </p>
      </section>

      <section className="option-group">
        <h2>Audio</h2>
        <div className="segmented" role="group" aria-label="Auto-play pronunciation">
          <button
            type="button"
            className={`segmented__btn${config.autoSpeak ? " is-active" : ""}`}
            aria-pressed={config.autoSpeak}
            onClick={() => patch({ autoSpeak: true })}
          >
            Auto-play
          </button>
          <button
            type="button"
            className={`segmented__btn${!config.autoSpeak ? " is-active" : ""}`}
            aria-pressed={!config.autoSpeak}
            onClick={() => patch({ autoSpeak: false })}
          >
            Manual
          </button>
        </div>
        <p className="deck-note">
          {config.autoSpeak
            ? "Pronunciation plays once when each answer is revealed."
            : "Use the speaker button on the card to hear pronunciation."}
        </p>
      </section>

      <section className="option-group">
        <h2>Session size</h2>
        <div className="segmented" role="group" aria-label="Session size">
          {SESSION_SIZES.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              className={`segmented__btn${config.sessionSize === value ? " is-active" : ""}`}
              aria-pressed={config.sessionSize === value}
              onClick={() => patch({ sessionSize: value })}
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      {hasKana && (
        <section className="option-group">
          <h2>Kana pool</h2>
          <div className="segmented" role="group" aria-label="Include dakuten">
            <button
              type="button"
              className={`segmented__btn${!state.includeDakuten ? " is-active" : ""}`}
              aria-pressed={!state.includeDakuten}
              onClick={() => dispatch({ type: "setDakuten", include: false })}
            >
              Basic · {config.deckId === "hiragana" ? getBasicCount("hiragana") : config.deckId === "katakana" ? getBasicCount("katakana") : "46+46"}
            </button>
            <button
              type="button"
              className={`segmented__btn${state.includeDakuten ? " is-active" : ""}`}
              aria-pressed={state.includeDakuten}
              onClick={() => dispatch({ type: "setDakuten", include: true })}
            >
              + Dakuten · {config.deckId === "hiragana" ? getDeck("hiragana").quizCount : config.deckId === "katakana" ? getDeck("katakana").quizCount : "71+71"}
            </button>
          </div>
        </section>
      )}

      <button
        type="button"
        className="btn-primary tactile flashcard-setup__start"
        disabled={poolCount === 0}
        onClick={() => dispatch({ type: "startFlashcards", now: Date.now() })}
      >
        <Play size={18} aria-hidden="true" /> Start · {deckLabel}
      </button>
      {poolCount === 0 && (
        <p className="deck-note">No cards match this pool — try another filter.</p>
      )}
    </main>
  );
}
