"use client";

import { ArrowLeftRight } from "lucide-react";
import { getVocabOppositeById, VOCAB_OPPOSITE_CATEGORY_LABELS } from "../data/vocabOpposites";
import { speakJapanese } from "../game/speech";
import type { VocabOppositeEntry } from "../types";

interface VocabOppositeDetailProps {
  entry: VocabOppositeEntry;
  onSelectOpposite: (id: string) => void;
}

export function VocabOppositeDetail({ entry, onSelectOpposite }: VocabOppositeDetailProps) {
  const opposite = getVocabOppositeById(entry.oppositeId);
  return (
    <div className="study-detail__body">
      <p className="study-detail__glyph font-kana">{entry.word}</p>
      <p className="study-detail__meaning">{entry.english}</p>
      <dl className="study-readings">
        <div>
          <dt>Reading</dt>
          <dd>
            {entry.kana} ({entry.romaji})
          </dd>
        </div>
        <div>
          <dt>Category</dt>
          <dd>{VOCAB_OPPOSITE_CATEGORY_LABELS[entry.category]}</dd>
        </div>
      </dl>
      {entry.note && <p className="study-detail__meta">{entry.note}</p>}
      {opposite && (
        <button
          type="button"
          className="study-example study-example--button"
          onClick={() => {
            onSelectOpposite(opposite.id);
            speakJapanese(opposite.word);
          }}
        >
          <ArrowLeftRight size={14} aria-hidden="true" />
          <span className="font-kana">{opposite.word}</span>
          <span>
            {opposite.kana} ({opposite.romaji})
          </span>
          <span className="study-example__meaning">{opposite.english}</span>
        </button>
      )}
    </div>
  );
}
