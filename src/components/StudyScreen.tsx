"use client";

import { useMemo } from "react";
import { Volume2, X } from "lucide-react";
import { getDeck, getDeckEntries, isVocabOppositeEntry } from "../data/decks";
import { KANJI_CATEGORIES, KANJI_CATEGORY_LABELS } from "../data/kanjiN5";
import { VOCAB_OPPOSITE_CATEGORIES, VOCAB_OPPOSITE_CATEGORY_LABELS } from "../data/vocabOpposites";
import { KanjiDetail } from "./KanjiDetail";
import { VocabOppositeDetail } from "./VocabOppositeDetail";
import { speakJapanese } from "../game/speech";
import type {
  AppAction,
  AppState,
  DeckEntry,
  DeckId,
  KanaEntry,
  KanjiCategory,
  VocabOppositeCategory,
} from "../types";

interface StudyScreenProps {
  state: AppState;
  dispatch: (action: AppAction) => void;
}

const ROW_ORDER = ["a", "ka", "sa", "ta", "na", "ha", "ma", "ya", "ra", "wa", "n"] as const;

function isKana(entry: DeckEntry): entry is KanaEntry {
  return "accepted" in entry;
}

function entryKey(entry: DeckEntry): string {
  return "character" in entry ? entry.character : entry.id;
}

function entrySpeak(entry: DeckEntry): string {
  if (isKana(entry)) return entry.kana;
  if (isVocabOppositeEntry(entry)) return entry.word;
  return entry.example.word;
}

function filterLabel(deckId: DeckId | null, filter: string): string {
  if (deckId === "vocab-opposites") {
    return VOCAB_OPPOSITE_CATEGORY_LABELS[filter as VocabOppositeCategory] ?? filter;
  }
  return KANJI_CATEGORY_LABELS[filter as KanjiCategory] ?? filter;
}

function KanaDetail({ entry }: { entry: KanaEntry }) {
  return (
    <div className="study-detail__body">
      <p className="study-detail__glyph font-kana">{entry.kana}</p>
      <p className="study-detail__romaji">{entry.accepted.join(" / ")}</p>
      <p className="study-detail__meta">
        {entry.type === "basic"
          ? "Basic"
          : entry.type === "dakuten"
            ? "Dakuten"
            : entry.type === "handakuten"
              ? "Handakuten"
              : entry.type === "yoon"
                ? "Yōon"
                : entry.type === "extended"
                  ? "Extended"
                  : "Study only"}
        {entry.row ? ` · ${entry.row}-row` : ""}
      </p>
    </div>
  );
}

const KANA_TYPE_TAGS: Partial<Record<KanaEntry["type"], string>> = {
  dakuten: "Dakuten",
  handakuten: "Handakuten",
  yoon: "Yōon",
  extended: "Extended",
};

export function StudyScreen({ state, dispatch }: StudyScreenProps) {
  const deck = state.deckId ? getDeck(state.deckId) : null;

  const entries = useMemo(() => {
    if (!state.deckId) return [];
    let list = [...getDeckEntries(state.deckId, state.kanaTypes)];
    if (state.studyIds) {
      const wanted = new Set(state.studyIds);
      list = list.filter((entry) => wanted.has(entryKey(entry)));
    } else {
      const filter = state.studyFilter;
      if (filter) {
        list = list.filter((entry) =>
          isKana(entry) ? entry.row === filter : entry.category === filter,
        );
      }
    }
    return list;
  }, [state.deckId, state.kanaTypes, state.studyIds, state.studyFilter]);

  const selected = entries.find((entry) => entryKey(entry) === state.selectedEntryId) ?? null;

  const filters = useMemo(() => {
    if (!state.deckId || state.studyIds) return [];
    if (state.deckId === "kanji-n5") return [...KANJI_CATEGORIES];
    if (state.deckId === "vocab-opposites") return [...VOCAB_OPPOSITE_CATEGORIES];
    const rows = new Set<string>();
    for (const entry of getDeckEntries(state.deckId, state.kanaTypes)) {
      if (isKana(entry) && entry.row) rows.add(entry.row);
    }
    return ROW_ORDER.filter((row) => rows.has(row));
  }, [state.deckId, state.kanaTypes, state.studyIds]);

  const activeFilter = state.studyFilter;

  function pickFilter(filter: string | null) {
    dispatch({ type: "setStudyFilter", filter });
  }

  if (!deck) return null;

  return (
    <main className="screen study-screen">
      <div className="study-layout">
        <section className="study-grid-panel">
          {state.studyIds && (
            <div className="study-missed-banner">
              <span>
                {state.studyIds.length} missed item{state.studyIds.length === 1 ? "" : "s"}
              </span>
              <button
                type="button"
                className="icon-button"
                aria-label="Show all entries"
                onClick={() => pickFilter(null)}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          )}
          {!state.studyIds && filters.length > 0 && (
            <div className="study-filters" role="group" aria-label="Filter entries">
              <button
                type="button"
                className={`chip${activeFilter === null ? " is-active" : ""}`}
                onClick={() => pickFilter(null)}
              >
                All
              </button>
              {filters.map((filter) => (
                <button
                  key={filter}
                  type="button"
                  className={`chip${activeFilter === filter ? " is-active" : ""}`}
                  onClick={() => pickFilter(filter)}
                >
                  {filterLabel(state.deckId, filter)}
                </button>
              ))}
            </div>
          )}

          <div className="study-grid">
            {entries.map((entry) => {
              const key = entryKey(entry);
              const isSelected = key === state.selectedEntryId;
              return (
                <button
                  key={key}
                  type="button"
                  className={`study-card tactile${isSelected ? " is-selected" : ""}`}
                  onClick={() => {
                    dispatch({ type: "selectEntry", id: isSelected ? null : key });
                    speakJapanese(entrySpeak(entry));
                  }}
                >
                  {isKana(entry) ? (
                    <>
                      <span className="study-card__glyph font-kana">{entry.kana}</span>
                      <span className="study-card__sub">{entry.romaji}</span>
                      {KANA_TYPE_TAGS[entry.type] && (
                        <span className="study-card__tag">{KANA_TYPE_TAGS[entry.type]}</span>
                      )}
                    </>
                  ) : isVocabOppositeEntry(entry) ? (
                    <>
                      <span className="study-card__glyph font-kana">{entry.word}</span>
                      <span className="study-card__sub">{entry.english}</span>
                    </>
                  ) : (
                    <>
                      <span className="study-card__glyph font-kana">{entry.character}</span>
                      <span className="study-card__sub">{entry.meaning}</span>
                    </>
                  )}
                </button>
              );
            })}
          </div>
        </section>

        {selected && (
          <aside className="study-detail" aria-label="Entry details">
            <div className="study-detail__head">
              <h2>Details</h2>
              <button
                type="button"
                className="icon-button"
                aria-label="Play pronunciation"
                onClick={() => speakJapanese(entrySpeak(selected))}
              >
                <Volume2 size={20} aria-hidden="true" />
              </button>
            </div>
            {isKana(selected) ? (
              <KanaDetail entry={selected} />
            ) : isVocabOppositeEntry(selected) ? (
              <VocabOppositeDetail
                entry={selected}
                onSelectOpposite={(id) => dispatch({ type: "selectEntry", id })}
              />
            ) : (
              <KanjiDetail entry={selected} />
            )}
          </aside>
        )}
      </div>
    </main>
  );
}
