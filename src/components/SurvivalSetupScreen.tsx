"use client";

import { useMemo } from "react";
import { Play } from "lucide-react";
import { buildPacks, isPackUnlockedByLevels, resolveSurvivalPool } from "../data/packs";
import { getDeckEntries } from "../data/decks";
import { masteryLevelMap, weakKanjiIds, weakVocabOppositeIds } from "../game/mastery";
import type { AppAction, AppState, PackQuizKind, SaveData, SurvivalPoolChoice, SurvivalTimerChoice } from "../types";

interface SurvivalSetupScreenProps {
  state: AppState;
  dispatch: (action: AppAction) => void;
  save: SaveData;
}

const POOL_OPTIONS: { value: SurvivalPoolChoice; label: string; kanjiOnly?: boolean }[] = [
  { value: "currentPack", label: "Current pack", kanjiOnly: true },
  { value: "allUnlocked", label: "All unlocked" },
  { value: "custom", label: "Custom range", kanjiOnly: true },
  { value: "weak", label: "Weak / unseen only" },
  { value: "mySet", label: "My study set", kanjiOnly: true },
];

const QUESTION_TYPES: { value: PackQuizKind; label: string }[] = [
  { value: "meaning", label: "Meaning" },
  { value: "reading", label: "Reading" },
  { value: "mixed", label: "Mixed" },
];

const LIVES_OPTIONS = [1, 3, 5] as const;
const CHOICE_OPTIONS = [4, 6] as const;
const TIMER_OPTIONS: { value: SurvivalTimerChoice; label: string }[] = [
  { value: "off", label: "Off" },
  { value: "10s", label: "10s" },
  { value: "5s", label: "5s" },
];

export function SurvivalSetupScreen({ state, dispatch, save }: SurvivalSetupScreenProps) {
  const prefs = state.survivalPrefs;
  const isKanji = state.deckId === "kanji-n5";

  const packs = useMemo(() => buildPacks(state.packSize), [state.packSize]);
  const levels = useMemo(
    () => (isKanji ? masteryLevelMap(save.kanjiMastery) : {}),
    [isKanji, save.kanjiMastery],
  );

  const poolCount = useMemo(() => {
    if (isKanji) {
      const ids = resolveSurvivalPool(prefs.pool, {
        packs,
        levels,
        selectedPack: state.selectedPack,
        customFrom: prefs.customFrom,
        customTo: prefs.customTo,
        weakIds: weakKanjiIds(save.kanjiMastery),
        customSelection: state.customSelection,
      });
      return ids.length;
    }
    if (state.deckId === "vocab-opposites") {
      if (prefs.pool === "weak") {
        const weak = weakVocabOppositeIds(save.vocabMastery);
        return weak.length > 0 ? weak.length : getDeckEntries("vocab-opposites", true).length;
      }
      return getDeckEntries("vocab-opposites", true).length;
    }
    if (prefs.pool === "weak" && state.deckId) {
      const seen = new Set(save.seenCorrect[state.deckId] ?? []);
      return getDeckEntries(state.deckId, state.includeDakuten).filter(
        (entry) => (!("quiz" in entry) || entry.quiz) && !seen.has("id" in entry ? entry.id : entry.character),
      ).length;
    }
    return state.deckId ? getDeckEntries(state.deckId, state.includeDakuten).filter((e) => !("quiz" in e) || e.quiz).length : 0;
  }, [isKanji, prefs, packs, levels, state.selectedPack, state.customSelection, state.deckId, state.includeDakuten, save]);

  const poolOptions = POOL_OPTIONS.filter((option) => isKanji || !option.kanjiOnly);
  const poolLabel = POOL_OPTIONS.find((option) => option.value === prefs.pool)?.label ?? prefs.pool;
  const timerLabel = TIMER_OPTIONS.find((option) => option.value === prefs.timer)?.label ?? prefs.timer;
  const typeLabel = QUESTION_TYPES.find((option) => option.value === prefs.questionType)?.label ?? "";

  return (
    <main className="screen">
      <button
        type="button"
        className="link-back"
        onClick={() => dispatch({ type: "navigate", screen: "deck" })}
      >
        ← Back
      </button>

      <section className="deck-hero">
        <h1>Survival setup</h1>
        <p className="lede">
          {poolCount} questions in the pool · reach 15 correct before your hearts run out.
        </p>
      </section>

      <section className="option-group">
        <h2>Question pool</h2>
        <div className="segmented segmented--wrap" role="group" aria-label="Question pool">
          {poolOptions.map((option) => {
            const disabled = option.value === "mySet" && state.customSelection.length === 0;
            return (
              <button
                key={option.value}
                type="button"
                className={`segmented__btn${prefs.pool === option.value ? " is-active" : ""}`}
                aria-pressed={prefs.pool === option.value}
                disabled={disabled}
                title={disabled ? "Pick kanji in Custom Set first" : undefined}
                onClick={() => dispatch({ type: "updateSurvivalPref", patch: { pool: option.value } })}
              >
                {option.label}
              </button>
            );
          })}
        </div>
        {isKanji && prefs.pool === "currentPack" && state.selectedPack === null && (
          <p className="deck-note">No pack selected — using all unlocked kanji.</p>
        )}
        {isKanji && prefs.pool === "mySet" && state.customSelection.length === 0 && (
          <p className="deck-note">Your study set is empty — pick kanji in Custom Set first.</p>
        )}
        {isKanji && prefs.pool === "custom" && (
          <div className="survival-custom">
            <label className="survival-custom__field">
              <span>From</span>
              <select
                value={prefs.customFrom}
                onChange={(event) =>
                  dispatch({ type: "updateSurvivalPref", patch: { customFrom: Number(event.target.value) } })
                }
              >
                {packs.map((pack) => (
                  <option key={pack.index} value={pack.index} disabled={!isPackUnlockedByLevels(packs, pack.index, levels)}>
                    Pack {pack.index + 1}
                  </option>
                ))}
              </select>
            </label>
            <label className="survival-custom__field">
              <span>To</span>
              <select
                value={prefs.customTo}
                onChange={(event) =>
                  dispatch({ type: "updateSurvivalPref", patch: { customTo: Number(event.target.value) } })
                }
              >
                {packs.map((pack) => (
                  <option key={pack.index} value={pack.index} disabled={!isPackUnlockedByLevels(packs, pack.index, levels)}>
                    Pack {pack.index + 1}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
      </section>

      <section className="option-group">
        <h2>Ramp</h2>
        <div className="segmented" role="group" aria-label="Ramp mode">
          <button
            type="button"
            className={`segmented__btn${prefs.ramp ? " is-active" : ""}`}
            aria-pressed={prefs.ramp}
            onClick={() => dispatch({ type: "updateSurvivalPref", patch: { ramp: !prefs.ramp } })}
          >
            On · +5 every 10 correct
          </button>
          <button
            type="button"
            className={`segmented__btn${!prefs.ramp ? " is-active" : ""}`}
            aria-pressed={!prefs.ramp}
            onClick={() => dispatch({ type: "updateSurvivalPref", patch: { ramp: false } })}
          >
            Off · full pool
          </button>
        </div>
        <p className="deck-note">Start with 10 questions; every 10 correct deals 5 more.</p>
      </section>

      {isKanji && (
        <section className="option-group">
          <h2>Question type</h2>
          <div className="segmented" role="group" aria-label="Question type">
            {QUESTION_TYPES.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                className={`segmented__btn${prefs.questionType === value ? " is-active" : ""}`}
                aria-pressed={prefs.questionType === value}
                onClick={() => dispatch({ type: "updateSurvivalPref", patch: { questionType: value } })}
              >
                {label}
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="option-group">
        <h2>Lives</h2>
        <div className="segmented" role="group" aria-label="Lives">
          {LIVES_OPTIONS.map((lives) => (
            <button
              key={lives}
              type="button"
              className={`segmented__btn${prefs.lives === lives ? " is-active" : ""}`}
              aria-pressed={prefs.lives === lives}
              onClick={() => dispatch({ type: "updateSurvivalPref", patch: { lives } })}
            >
              {lives}
            </button>
          ))}
        </div>
      </section>

      <section className="option-group">
        <h2>Answer choices</h2>
        <div className="segmented" role="group" aria-label="Answer choices">
          {CHOICE_OPTIONS.map((choices) => (
            <button
              key={choices}
              type="button"
              className={`segmented__btn${prefs.choices === choices ? " is-active" : ""}`}
              aria-pressed={prefs.choices === choices}
              onClick={() => dispatch({ type: "updateSurvivalPref", patch: { choices } })}
            >
              {choices}
            </button>
          ))}
        </div>
      </section>

      <section className="option-group">
        <h2>Timer</h2>
        <div className="segmented" role="group" aria-label="Question timer">
          {TIMER_OPTIONS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              className={`segmented__btn${prefs.timer === value ? " is-active" : ""}`}
              aria-pressed={prefs.timer === value}
              onClick={() => dispatch({ type: "updateSurvivalPref", patch: { timer: value } })}
            >
              {label}
            </button>
          ))}
        </div>
        {prefs.timer !== "off" && (
          <p className="deck-note">Running out of time counts as a wrong answer.</p>
        )}
      </section>

      <section className="option-group" aria-label="Run summary">
        <h2>Run summary</h2>
        <dl className="survival-summary__grid">
          <div>
            <dt>Pool</dt>
            <dd>
              {poolLabel} · {poolCount}
            </dd>
          </div>
          <div>
            <dt>Ramp</dt>
            <dd>{prefs.ramp ? "On" : "Off"}</dd>
          </div>
          {isKanji && (
            <div>
              <dt>Type</dt>
              <dd>{typeLabel}</dd>
            </div>
          )}
          <div>
            <dt>Lives</dt>
            <dd>{prefs.lives}</dd>
          </div>
          <div>
            <dt>Choices</dt>
            <dd>{prefs.choices}</dd>
          </div>
          <div>
            <dt>Timer</dt>
            <dd>{timerLabel}</dd>
          </div>
        </dl>
      </section>

      <button
        type="button"
        className="btn-primary tactile survival-setup__start"
        onClick={() => dispatch({ type: "startSurvival", now: Date.now() })}
      >
        <Play size={18} aria-hidden="true" /> Start survival
      </button>
    </main>
  );
}
