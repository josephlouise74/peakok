"use client";

import { memo } from "react";
import { columnsForOrder } from "../game/logic";
import type { HiraganaEntry, QuizState } from "../types";

interface KanaGridProps {
  answers: QuizState["answers"];
  columnCount: 2 | 4;
  highlightId: string | null;
  onSelect: (index: number) => void;
  order: readonly HiraganaEntry[];
  status: QuizState["status"];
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

// props are kept referentially stable between timer ticks so the memo
// skips re-rendering all 46 rows once per second while playing
export const KanaGrid = memo(function KanaGrid({ answers, columnCount, highlightId, onSelect, order, status }: KanaGridProps) {
  const rows = order.map((entry, index) => ({ entry, index }));
  const columns = columnsForOrder(rows, columnCount);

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
              const answered = Boolean(answers[entry.id]);
              const revealed = status === "ended" && !answered;
              const selectable = status === "playing" && !answered;
              const answerText = answered || revealed ? entry.romaji : "";
              return (
                <button
                  key={entry.id}
                  type="button"
                  className={rowClassName(selectable, entry.id === highlightId, answered, revealed)}
                  aria-disabled={!selectable}
                  aria-label={`${entry.kana}: ${answerText || "unanswered"}`}
                  tabIndex={selectable ? 0 : -1}
                  onMouseDown={(event) => event.preventDefault()}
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
});
