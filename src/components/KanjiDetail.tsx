"use client";

import type { KanjiN5Entry } from "../types";

export function KanjiDetail({ entry }: { entry: KanjiN5Entry }) {
  return (
    <div className="study-detail__body">
      <p className="study-detail__glyph font-kana">{entry.character}</p>
      <p className="study-detail__meaning">{entry.meaning}</p>
      <dl className="study-readings">
        <div>
          <dt>On&apos;yomi</dt>
          <dd>{entry.onyomi.length ? entry.onyomi.map((x) => `${x.kana} (${x.romaji})`).join("、 ") : "—"}</dd>
        </div>
        <div>
          <dt>Kun&apos;yomi</dt>
          <dd>{entry.kunyomi.length ? entry.kunyomi.map((x) => `${x.kana} (${x.romaji})`).join("、 ") : "—"}</dd>
        </div>
      </dl>
      <div className="study-example">
        <span className="font-kana">{entry.example.word}</span>
        <span>{entry.example.reading}</span>
        <span className="study-example__meaning">{entry.example.meaning}</span>
      </div>
    </div>
  );
}
