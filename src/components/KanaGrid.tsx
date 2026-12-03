"use client";

import { columnsForOrder } from "../game/logic";
import type { QuizState } from "../types";

interface KanaGridProps {
  state: QuizState;
  onSelect: (index: number) => void;
}

function rowClassName(selectable: boolean, current: boolean, answered: boolean, revealed: boolean): string {
  return [
    "quiz-row",
    selectable && "is-selectable",
    current && "is-current",
    answered && "is-answered",
    revealed && "is-revealed",
  ].filter(Boolean).join(" ");
}

export function KanaGrid({ state, onSelect }: KanaGridProps) {
  const rows = state.order.map((entry, index) => ({ entry, index }));
  const columns = columnsForOrder(rows);
  const currentEntry = state.order[state.currentIndex];
  const currentId = state.status === "playing" || state.status === "paused" ? currentEntry?.id : null;

  return (
    <div className="quiz-table-wrap">
      <div className="quiz-table" role="group" aria-label="Hiragana answer grid">
        {columns.map((column, columnIndex) => (
          <section className="quiz-column" key={columnIndex} aria-label={`Column ${columnIndex + 1}`}>
            <div className="quiz-column-header">
              <span>Hiragana</span>
              <span>English Syllable</span>
            </div>
            {column.map(({ entry, index }) => {
              const answered = Boolean(state.answers[entry.id]);
              const revealed = state.status === "ended" && !answered;
              const selectable = state.status === "playing" && !answered;
              const answerText = answered || revealed ? entry.romaji : "";
              return (
                <button
                  key={entry.id}
                  type="button"
                  className={rowClassName(selectable, entry.id === currentId, answered, revealed)}
                  aria-disabled={!selectable}
                  aria-label={`${entry.kana}: ${answerText || "unanswered"}`}
                  tabIndex={selectable ? 0 : -1}
                  onClick={() => {
                    if (selectable) onSelect(index);
                  }}
                >
                  <span className="quiz-kana-cell" lang="ja">{entry.kana}</span>
                  <span className="quiz-answer-cell">{answerText}</span>
                </button>
              );
            })}
          </section>
        ))}
      </div>
    </div>
  );
}
