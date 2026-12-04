"use client";

import type { AppAction, AppState, SaveData } from "../types";

interface LearnSessionOptionsProps {
  state: AppState;
  dispatch: (action: AppAction) => void;
  save: SaveData;
}

const SIZE_OPTIONS: { value: SaveData["learnPrefs"]["sessionSize"]; label: string }[] = [
  { value: 15, label: "15" },
  { value: 30, label: "30" },
  { value: 50, label: "50" },
  { value: "all", label: "All" },
];

const ORDER_OPTIONS: { value: SaveData["learnPrefs"]["order"]; label: string }[] = [
  { value: "shuffled", label: "Shuffled" },
  { value: "inOrder", label: "In order" },
];

/** Session size + card order for the Learn flashcard flow. Applies to every
 *  learn entry point (packs and custom sets) via persisted learnPrefs. */
export function LearnSessionOptions({ state, dispatch }: LearnSessionOptionsProps) {
  const prefs = state.learnPrefs;
  return (
    <>
      <section className="option-group">
        <h2>Session size</h2>
        <div className="segmented" role="group" aria-label="Session size">
          {SIZE_OPTIONS.map(({ value, label }) => (
            <button
              key={label}
              type="button"
              className={`segmented__btn${prefs.sessionSize === value ? " is-active" : ""}`}
              aria-pressed={prefs.sessionSize === value}
              onClick={() => dispatch({ type: "updateLearnPref", patch: { sessionSize: value } })}
            >
              {label}
            </button>
          ))}
        </div>
      </section>
      <section className="option-group">
        <h2>Card order</h2>
        <div className="segmented" role="group" aria-label="Card order">
          {ORDER_OPTIONS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              className={`segmented__btn${prefs.order === value ? " is-active" : ""}`}
              aria-pressed={prefs.order === value}
              onClick={() => dispatch({ type: "updateLearnPref", patch: { order: value } })}
            >
              {label}
            </button>
          ))}
        </div>
      </section>
    </>
  );
}
