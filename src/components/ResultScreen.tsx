"use client";

import { entryKey } from "../data/kana";
import { formatElapsed } from "../game/logic";
import type { GameResult } from "../types";

interface ResultScreenProps {
  result: GameResult;
  settingsMode: string;
  onReplay: () => void;
  onRetryMissed: () => void;
  onChangeMode: () => void;
}

export function ResultScreen({ result, settingsMode, onReplay, onRetryMissed, onChangeMode }: ResultScreenProps) {
  return (
    <main className="result-screen">
      <p className="eyebrow">Run complete</p>
      <h1>{result.correct} / {result.total}</h1>
      <p className="result-percentage">{result.percentage}% correct</p>
      <dl className="result-meta">
        <div><dt>Time used</dt><dd>{formatElapsed(result.elapsedMs)}</dd></div>
        <div><dt>Mode</dt><dd>{settingsMode}</dd></div>
        <div><dt>Outcome</dt><dd>{result.finishReason === "timedOut" ? "Time expired" : result.finishReason === "gaveUp" ? "Given up" : "Completed"}</dd></div>
      </dl>

      <section className="missed-section" aria-labelledby="missed-heading">
        <h2 id="missed-heading">Missed kana ({result.missed.length})</h2>
        {result.missed.length === 0 ? (
          <p className="empty-state">Perfect run. Every prompt was answered.</p>
        ) : (
          <ul className="missed-list">
            {result.missed.map((entry) => (
              <li key={entryKey(entry)}>
                <strong lang="ja">{entry.kana}</strong>
                <span>{entry.romaji}{entry.script === "katakana" ? " · Katakana" : ""}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="result-actions">
        <button type="button" className="play-button" onClick={onReplay}>Replay</button>
        <button type="button" className="secondary-button" onClick={onRetryMissed} disabled={result.missed.length === 0}>Retry missed only</button>
        <button type="button" className="secondary-button" onClick={onChangeMode}>Change mode</button>
      </div>
    </main>
  );
}
