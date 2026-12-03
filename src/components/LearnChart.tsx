"use client";

import { HIRAGANA_ENTRIES } from "../data/kana";

export function LearnChart() {
  return (
    <div className="learn-chart">
      {HIRAGANA_ENTRIES.map((entry) => (
        <div className="learn-item" key={entry.id}>
          <span className="learn-kana" lang="ja">{entry.kana}</span>
          <span className="learn-romaji">{entry.accepted.join(" / ")}</span>
        </div>
      ))}
    </div>
  );
}
