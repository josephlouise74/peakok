"use client";

import { useMemo } from "react";
import { Volume2, X } from "lucide-react";
import { getDeck, getDeckEntries } from "../data/decks";
import { KANJI_CATEGORIES } from "../data/kanjiN5";
import { speakJapanese } from "../game/speech";
import type { AppAction, AppState, DeckEntry, KanaEntry, KanjiN5Entry } from "../types";

interface StudyScreenProps {
  state: AppState;
  dispatch: (action: AppAction) => void;
}

const ROW_ORDER = ["a", "ka", "sa", "ta", "na", "ha", "ma", "ya", "ra", "wa", "n"] as const;

const CATEGORY_LABELS: Record<string, string> = {
  numbers: "Numbers",
  time: "Time",
  people: "People",
  body: "Body",
  nature: "Nature",
  places: "Places & directions",
  "verbs-adjectives": "Verbs & adjectives",
  core: "Core",
};

function isKana(entry: DeckEntry): entry is KanaEntry {
  return "kana" in entry;
}

function entryKey(entry: DeckEntry): string {
  return isKana(entry) ? entry.id : entry.character;
}

function entrySpeak(entry: DeckEntry): string {
  if (isKana(entry)) return entry.kana;
  return entry.example.word;
}

function KanaDetail({ entry }: { entry: KanaEntry }) {
  return (
    <div className="study-detail__body">
      <p className="study-detail__glyph font-kana">{entry.kana}</p>
      <p className="study-detail__romaji">{entry.accepted.join(" / ")}</p>
      <p className="study-detail__meta">
        {entry.type === "basic" ? "Basic" : entry.type === "dakuten" ? "Dakuten" : entry.type === "handakuten" ? "Handakuten" : "Study only"}
        {entry.row ? ` · ${entry.row}-row` : ""}
      </p>
    </div>
  );
}

function KanjiDetail({ entry }: { entry: KanjiN5Entry }) {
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

export function StudyScreen({ state, dispatch }: StudyScreenProps) {
  const deck = state.deckId ? getDeck(state.deckId) : null;

  const entries = useMemo(() => {
    if (!state.deckId) return [];
    let list = [...getDeckEntries(state.deckId, state.includeDakuten)];
    if (state.studyIds) {
      const wanted = new Set(state.studyIds);
      list = list.filter((entry) => wanted.has(entryKey(entry)));
    } else {
      const filter = state.studyFilter;
      if (filter) {
        list = list.filter((entry) =>
          isKana(entry) ? entry.row === filter : (entry as KanjiN5Entry).category === filter,
        );
      }
    }
    return list;
  }, [state.deckId, state.includeDakuten, state.studyIds, state.studyFilter]);

  const selected = entries.find((entry) => entryKey(entry) === state.selectedEntryId) ?? null;

  const filters = useMemo(() => {
    if (!state.deckId || state.studyIds) return [];
    if (state.deckId === "kanji-n5") return KANJI_CATEGORIES;
    const rows = new Set<string>();
    for (const entry of getDeckEntries(state.deckId, state.includeDakuten)) {
      if (isKana(entry) && entry.row) rows.add(entry.row);
    }
    return ROW_ORDER.filter((row) => rows.has(row));
  }, [state.deckId, state.includeDakuten, state.studyIds]);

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
              <span>{state.studyIds.length} missed item{state.studyIds.length === 1 ? "" : "s"}</span>
              <button type="button" className="icon-button" aria-label="Show all entries" onClick={() => pickFilter(null)}>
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
                  {state.deckId === "kanji-n5" ? CATEGORY_LABELS[filter] ?? filter : filter}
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
            {isKana(selected) ? <KanaDetail entry={selected} /> : <KanjiDetail entry={selected} />}
          </aside>
        )}
      </div>
    </main>
  );
}
