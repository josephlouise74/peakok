"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Layers,
  Play,
  RotateCcw,
  Volume2,
  X,
} from "lucide-react";
import {
  KANJI_CATEGORIES,
  KANJI_CATEGORY_LABELS,
  KANJI_N5,
} from "../data/kanjiN5";
import { kanjiMatchesQuery } from "../data/customSets";
import { kanjiAllReadings } from "../data/decks";
import {
  getKanjiMastery,
  isKanjiMastered,
  kanjiCombinedLevel,
  kanjiMasteryProgress,
  MASTERY_MAX_LEVEL,
} from "../game/mastery";
import { isItemReviewDueNow } from "../game/srs";
import { normalizeRecallText } from "../game/flashcards";
import { romajiVariants, shuffle } from "../game/logic";
import { speakJapanese } from "../game/speech";
import { KanjiDetail } from "./KanjiDetail";
import type {
  AppAction,
  AppState,
  FlashcardPoolFilter,
  KanjiCategory,
  KanjiN5Entry,
  QuestionKind,
  SaveData,
} from "../types";

interface JlptN5ScreenProps {
  state: AppState;
  dispatch: (action: AppAction) => void;
  save: SaveData;
}

type View = "home" | "library" | "kanji" | "typeKanji" | "reading";
type LibraryFilter = "all" | "core" | "supplementary" | KanjiCategory | "learning" | "mastered" | "due";

const SESSION_SIZE = 10;

function kanjiLevel(save: SaveData, character: string): number {
  return kanjiCombinedLevel(save.kanjiMastery[character]);
}

/** Weakest-first ordering for recall sessions: low mastery first, ties
 *  shuffled so repeat sessions don't always drill the same prefix. */
function weakestFirst(entries: readonly KanjiN5Entry[], save: SaveData): KanjiN5Entry[] {
  return shuffle([...entries]).sort(
    (a, b) => kanjiLevel(save, a.character) - kanjiLevel(save, b.character),
  );
}

function masteryPips(level: number) {
  return (
    <span
      className="flashcard-back__mastery"
      role="img"
      aria-label={`Mastery level ${level} of ${MASTERY_MAX_LEVEL}`}
    >
      {Array.from({ length: MASTERY_MAX_LEVEL }, (_, index) => (
        <span
          key={index}
          className={`flashcard-back__pip${index < level ? " is-filled" : ""}`}
          aria-hidden="true"
        />
      ))}
    </span>
  );
}

export function JlptN5Screen({ dispatch, save }: JlptN5ScreenProps) {
  const [view, setView] = useState<View>("home");
  const [selectedChar, setSelectedChar] = useState<string | null>(null);

  const goHome = () => {
    setView("home");
    setSelectedChar(null);
  };

  const selectedEntry = useMemo(
    () => KANJI_N5.find((entry) => entry.character === selectedChar) ?? null,
    [selectedChar],
  );
  const selectedIndex = selectedEntry
    ? KANJI_N5.findIndex((entry) => entry.character === selectedEntry.character)
    : -1;

  // ---- overview stats (all derived, nothing hardcoded) ----
  // Core (JLPT Sensei 80) and supplementary (`extra`) progress are tracked
  // separately so extras never dilute the core curriculum denominator.
  const stats = useMemo(() => {
    const seen = new Set(save.seenCorrect["kanji-n5"] ?? []);
    const empty = { total: 0, learned: 0, learning: 0, mastered: 0 };
    const core = { ...empty };
    const supplementary = { ...empty };
    let due = 0;
    for (const entry of KANJI_N5) {
      const bucket = entry.extra ? supplementary : core;
      bucket.total += 1;
      const record = save.kanjiMastery[entry.character];
      if (isKanjiMastered(record)) bucket.mastered += 1;
      else if (record) bucket.learning += 1;
      if (seen.has(entry.character)) bucket.learned += 1;
      if (isItemReviewDueNow(save.reviewSchedule, "kanji-n5", entry.character)) due += 1;
    }
    return { core, supplementary, due };
  }, [save.kanjiMastery, save.seenCorrect, save.reviewSchedule]);

  const startFlashcards = (patch?: {
    poolFilter?: FlashcardPoolFilter;
    itemIds?: readonly string[] | null;
  }) => {
    if (patch?.poolFilter !== undefined || patch?.itemIds !== undefined) {
      dispatch({
        type: "updateFlashcardPref",
        patch: {
          deckId: "kanji-n5",
          ...(patch.poolFilter !== undefined ? { poolFilter: patch.poolFilter } : {}),
          ...(patch.itemIds !== undefined ? { itemIds: patch.itemIds } : {}),
        },
      });
    }
    dispatch({ type: "openFlashcardSetup", from: "jlpt" });
  };

  const startDueReview = () => {
    dispatch({
      type: "updateFlashcardPref",
      patch: { deckId: "kanji-n5", poolFilter: "due", itemIds: null },
    });
    dispatch({ type: "startFlashcards", now: Date.now() });
  };

  const startStudy = () => {
    dispatch({ type: "openDeck", deckId: "kanji-n5" });
    dispatch({ type: "startLearn", now: Date.now() });
  };

  const openKanji = (character: string) => {
    setSelectedChar(character);
    setView("kanji");
  };

  const stepKanji = (delta: number) => {
    if (selectedIndex < 0) return;
    const next = KANJI_N5[(selectedIndex + delta + KANJI_N5.length) % KANJI_N5.length];
    setSelectedChar(next.character);
  };

  return (
    <main className="screen">
      {view !== "home" && (
        <button type="button" className="link-back" onClick={goHome}>
          <ArrowLeft size={15} aria-hidden="true" /> JLPT N5
        </button>
      )}

      {view === "home" && (
        <>
          <section className="deck-hero">
            <p className="eyebrow">Beginner curriculum</p>
            <h1>JLPT N5</h1>
            <p className="lede">
              Build your foundation through kanji recognition, readings, vocabulary, and active
              recall. {stats.core.total} core kanji + {stats.supplementary.total} supplementary
              in the curated dataset — a study list, not an official JLPT roster.
            </p>
          </section>

          <section className="summary__stats" aria-label="JLPT N5 progress">
            <div className="summary__stat">
              <span>Core kanji</span>
              <strong>{stats.core.total}</strong>
            </div>
            <div className="summary__stat">
              <span>Core learned</span>
              <strong>
                {stats.core.learned}/{stats.core.total}
              </strong>
            </div>
            <div className="summary__stat">
              <span>Core mastered</span>
              <strong>
                {stats.core.mastered}/{stats.core.total}
              </strong>
            </div>
            <div className="summary__stat">
              <span>Learning</span>
              <strong>{stats.core.learning + stats.supplementary.learning}</strong>
            </div>
            <div className="summary__stat">
              <span>Due review</span>
              <strong>{stats.due}</strong>
            </div>
          </section>
          <p className="deck-note">
            Supplementary collection: {stats.supplementary.learned}/{stats.supplementary.total}{" "}
            learned · {stats.supplementary.mastered} mastered — tracked separately from core
            progress.
          </p>

          <section className="deck-grid" aria-label="JLPT N5 activities">
            <button
              type="button"
              className="deck-card"
              style={{ ["--deck-color" as string]: "var(--deck-kanji)" }}
              onClick={() => startFlashcards()}
            >
              <span className="deck-card__native font-kana">カード</span>
              <span className="deck-card__name">Kanji Flashcards</span>
              <span className="deck-card__meta">Flip, grade, and schedule reviews</span>
            </button>
            <button
              type="button"
              className="deck-card"
              style={{ ["--deck-color" as string]: "var(--deck-kanji)" }}
              onClick={() => setView("library")}
            >
              <span className="deck-card__native font-kana">一覧</span>
              <span className="deck-card__name">Kanji Library</span>
              <span className="deck-card__meta">Searchable reference for every kanji</span>
            </button>
            <button
              type="button"
              className="deck-card"
              style={{ ["--deck-color" as string]: "var(--deck-kanji)" }}
              onClick={startStudy}
            >
              <span className="deck-card__native font-kana">学習</span>
              <span className="deck-card__name">Kanji Study</span>
              <span className="deck-card__meta">Guided cards through the pack sequence</span>
            </button>
            <button
              type="button"
              className="deck-card"
              style={{ ["--deck-color" as string]: "var(--deck-kanji)" }}
              onClick={() => setView("typeKanji")}
            >
              <span className="deck-card__native font-kana">漢字</span>
              <span className="deck-card__name">Type the Kanji</span>
              <span className="deck-card__meta">Produce the character from its meaning</span>
            </button>
            <button
              type="button"
              className="deck-card"
              style={{ ["--deck-color" as string]: "var(--deck-kanji)" }}
              onClick={() => setView("reading")}
            >
              <span className="deck-card__native font-kana">読み</span>
              <span className="deck-card__name">Reading Practice</span>
              <span className="deck-card__meta">Recall the reading of each kanji</span>
            </button>
            <button
              type="button"
              className="deck-card"
              style={{ ["--deck-color" as string]: "var(--deck-kanji)" }}
              onClick={() => dispatch({ type: "openDeck", deckId: "kanji-n5" })}
            >
              <span className="deck-card__native font-kana">問題</span>
              <span className="deck-card__name">Kanji Quiz</span>
              <span className="deck-card__meta">Speedrun &amp; survival rounds</span>
            </button>
            <button
              type="button"
              className="deck-card"
              style={{ ["--deck-color" as string]: "var(--deck-kanji)" }}
              disabled={stats.due === 0}
              onClick={startDueReview}
            >
              <span className="deck-card__native font-kana">復習</span>
              <span className="deck-card__name">Review due cards</span>
              <span className="deck-card__meta">
                {stats.due > 0 ? `${stats.due} kanji due for review` : "Nothing due right now"}
              </span>
            </button>
          </section>
        </>
      )}

      {view === "library" && <KanjiLibrary save={save} onOpen={openKanji} />}

      {view === "kanji" && selectedEntry && (
        <KanjiStudy
          entry={selectedEntry}
          index={selectedIndex}
          total={KANJI_N5.length}
          save={save}
          dispatch={dispatch}
          onPrev={() => stepKanji(-1)}
          onNext={() => stepKanji(1)}
        />
      )}

      {view === "typeKanji" && <KanjiRecallSession kind="meaning" save={save} dispatch={dispatch} onExit={goHome} />}
      {view === "reading" && <KanjiRecallSession kind="reading" save={save} dispatch={dispatch} onExit={goHome} />}
    </main>
  );
}

/* ---------- Kanji library ---------- */

function KanjiLibrary({
  save,
  onOpen,
}: {
  save: SaveData;
  onOpen: (character: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<LibraryFilter>("all");

  const shown = useMemo(() => {
    return KANJI_N5.filter((entry) => {
      if (filter === "learning" && isKanjiMastered(save.kanjiMastery[entry.character])) return false;
      if (filter === "mastered" && !isKanjiMastered(save.kanjiMastery[entry.character])) return false;
      if (filter === "core" && entry.extra) return false;
      if (filter === "supplementary" && !entry.extra) return false;
      if (
        filter === "due" &&
        !isItemReviewDueNow(save.reviewSchedule, "kanji-n5", entry.character)
      ) {
        return false;
      }
      if (
        filter !== "all" &&
        filter !== "core" &&
        filter !== "supplementary" &&
        filter !== "learning" &&
        filter !== "mastered" &&
        filter !== "due" &&
        entry.category !== filter
      ) {
        return false;
      }
      return kanjiMatchesQuery(entry, query);
    });
  }, [filter, query, save.kanjiMastery, save.reviewSchedule]);

  return (
    <>
      <section className="deck-hero">
        <h1>Kanji library</h1>
        <p className="lede">
          {shown.length} of {KANJI_N5.length} kanji — search by character, meaning, reading, or
          vocabulary.
        </p>
      </section>

      <section className="option-group">
        <input
          type="search"
          className="custom-set-search"
          placeholder="Search kanji, meaning, reading, or word…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label="Search kanji"
        />
        <div className="study-filters custom-set-filters" role="group" aria-label="Filter kanji">
          <button
            type="button"
            className={`chip${filter === "all" ? " is-active" : ""}`}
            onClick={() => setFilter("all")}
          >
            All
          </button>
          <button
            type="button"
            className={`chip${filter === "core" ? " is-active" : ""}`}
            onClick={() => setFilter("core")}
          >
            Core N5
          </button>
          <button
            type="button"
            className={`chip${filter === "supplementary" ? " is-active" : ""}`}
            onClick={() => setFilter("supplementary")}
          >
            Supplementary
          </button>
          {KANJI_CATEGORIES.map((category) => (
            <button
              key={category}
              type="button"
              className={`chip${filter === category ? " is-active" : ""}`}
              onClick={() => setFilter(category)}
            >
              {KANJI_CATEGORY_LABELS[category]}
            </button>
          ))}
          <button
            type="button"
            className={`chip${filter === "learning" ? " is-active" : ""}`}
            onClick={() => setFilter("learning")}
          >
            Learning
          </button>
          <button
            type="button"
            className={`chip${filter === "mastered" ? " is-active" : ""}`}
            onClick={() => setFilter("mastered")}
          >
            Mastered
          </button>
          <button
            type="button"
            className={`chip${filter === "due" ? " is-active" : ""}`}
            onClick={() => setFilter("due")}
          >
            Due
          </button>
        </div>
      </section>

      <div className="study-grid custom-set-grid">
        {shown.map((entry) => {
          const level = kanjiLevel(save, entry.character);
          return (
            <button
              key={entry.character}
              type="button"
              className="study-card tactile"
              onClick={() => onOpen(entry.character)}
            >
              <span className="study-card__glyph font-kana">{entry.character}</span>
              <span className="study-card__sub">{entry.meaning}</span>
              {level > 0 && masteryPips(level)}
            </button>
          );
        })}
        {shown.length === 0 && <p className="deck-note">No kanji match this search.</p>}
      </div>
    </>
  );
}

/* ---------- Individual kanji study ---------- */

function KanjiStudy({
  entry,
  index,
  total,
  save,
  dispatch,
  onPrev,
  onNext,
}: {
  entry: KanjiN5Entry;
  index: number;
  total: number;
  save: SaveData;
  dispatch: (action: AppAction) => void;
  onPrev: () => void;
  onNext: () => void;
}) {
  const mastery = getKanjiMastery(save.kanjiMastery, entry.character);
  const progress = kanjiMasteryProgress(mastery);
  const mastered = isKanjiMastered(mastery);

  const studyThis = () => {
    dispatch({ type: "openDeck", deckId: "kanji-n5" });
    dispatch({ type: "startCustomLearn", now: Date.now(), ids: [entry.character] });
  };

  return (
    <>
      <section className="study-detail">
        <div className="study-detail__head">
          <h2>
            {entry.character}{" "}
            <span className="deck-note">
              {index + 1}/{total} · {KANJI_CATEGORY_LABELS[entry.category]}
              {entry.extra ? " · extra" : ""}
            </span>
          </h2>
          <span className="study-detail__nav">
            <button
              type="button"
              className="icon-button"
              aria-label="Previous kanji"
              onClick={onPrev}
            >
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label="Next kanji"
              onClick={onNext}
            >
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          </span>
        </div>

        <KanjiDetail entry={entry} />

        <button
          type="button"
          className="icon-button"
          aria-label={`Hear ${entry.example.word}`}
          onClick={() => speakJapanese(entry.example.word)}
        >
          <Volume2 size={18} aria-hidden="true" /> Play word
        </button>

        <div className="study-detail__progress">
          <span className="mastery__label">
            {mastered ? "Mastered" : "Mastery"} {Math.round(progress * 100)}%
          </span>
          <span
            className="mastery__bar"
            role="progressbar"
            aria-valuenow={Math.round(progress * 100)}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <span className="mastery__fill" style={{ width: `${Math.round(progress * 100)}%` }} />
          </span>
          <span className="deck-note">
            Meaning {mastery.meaning.level}/{MASTERY_MAX_LEVEL} · Reading{" "}
            {mastery.reading.level}/{MASTERY_MAX_LEVEL}
          </span>
        </div>
      </section>

      <div className="summary__actions">
        <button type="button" className="btn-primary tactile" onClick={studyThis}>
          <Play size={18} aria-hidden="true" /> Study this kanji
        </button>
        <button
          type="button"
          className="btn-secondary tactile"
          onClick={() => {
            dispatch({
              type: "updateFlashcardPref",
              patch: { deckId: "kanji-n5", itemIds: [entry.character] },
            });
            dispatch({ type: "startFlashcards", now: Date.now() });
          }}
        >
          <Layers size={18} aria-hidden="true" /> Flashcard it
        </button>
      </div>
    </>
  );
}

/* ---------- Type the Kanji / Reading Practice ---------- */

interface RecallItem {
  entry: KanjiN5Entry;
  /** accepted normalized answers */
  accepted: string[];
  /** display-only canonical answer */
  canonical: string;
}

function buildRecallItems(kind: QuestionKind, save: SaveData): RecallItem[] {
  return weakestFirst(KANJI_N5, save)
    .slice(0, SESSION_SIZE)
    .map((entry) => {
      if (kind === "reading") {
        const kanaReadings = [...new Set([...entry.onyomi, ...entry.kunyomi].map((r) => r.kana))];
        const romaji = new Set<string>();
        for (const reading of kanjiAllReadings(entry)) {
          for (const variant of romajiVariants(reading)) {
            const normalized = normalizeRecallText(variant);
            if (normalized) romaji.add(normalized);
          }
        }
        return {
          entry,
          // kana answers compare raw (hiragana only); romaji compares
          // normalized — both accepted so IME users aren't forced into
          // one input mode
          accepted: [...kanaReadings, ...romaji],
          canonical: `${entry.kunyomi[0]?.kana ?? entry.onyomi[0]?.kana ?? ""} (${entry.example.reading})`,
        };
      }
      return {
        entry,
        accepted: [entry.character],
        canonical: entry.character,
      };
    });
}

/** Katakana → hiragana so reading answers accept either script. Most
 *  katakana sit 0x60 above hiragana; ヵ/ヶ are the exceptions (they would
 *  land on the small-kana codepoints), and voiced ヷ–ヺ / ー are left
 *  unchanged — they simply won't match, same as before. */
function toHiragana(value: string): string {
  return value.replace(/[ァ-ヶ]/g, (ch) => {
    if (ch === "ヵ") return "か";
    if (ch === "ヶ") return "け";
    const code = ch.codePointAt(0) ?? 0;
    return code >= 0x30a1 && code <= 0x30f4 ? String.fromCodePoint(code - 0x60) : ch;
  });
}

function recallMatches(input: string, accepted: readonly string[]): boolean {
  const trimmed = input.trim();
  if (!trimmed) return false;
  const normalized = trimmed.normalize("NFC");
  // kana answers compare in hiragana (katakana input folded first);
  // romaji answers compare normalized — both accepted so IME users
  // aren't forced into one input mode
  if (accepted.includes(toHiragana(normalized))) return true;
  return accepted.includes(normalizeRecallText(normalized));
}

function KanjiRecallSession({
  kind,
  save,
  dispatch,
  onExit,
}: {
  kind: QuestionKind;
  save: SaveData;
  dispatch: (action: AppAction) => void;
  onExit: () => void;
}) {
  const isReading = kind === "reading";
  // session queue is fixed at start/restart — mastery updates mid-session
  // must not reshuffle the cards being drilled
  const [items, setItems] = useState<RecallItem[]>(() => buildRecallItems(kind, save));
  const [index, setIndex] = useState(0);
  const [input, setInput] = useState("");
  const [revealed, setRevealed] = useState(false);
  const [lastCorrect, setLastCorrect] = useState<boolean | null>(null);
  const [results, setResults] = useState<boolean[]>([]);
  const composing = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const item = items[index] ?? null;
  const done = index >= items.length;

  useEffect(() => {
    if (!revealed) inputRef.current?.focus({ preventScroll: true });
  }, [index, revealed]);

  function restart() {
    setItems(buildRecallItems(kind, save));
    setIndex(0);
    setInput("");
    setRevealed(false);
    setLastCorrect(null);
    setResults([]);
  }

  function submit() {
    if (!item || revealed) return;
    const correct = recallMatches(input, item.accepted);
    setLastCorrect(correct);
    setRevealed(true);
    setResults((prev) => [...prev, correct]);
    dispatch({
      type: "markMastery",
      itemId: item.entry.character,
      kind,
      correct,
      // explicit SRS objective matching the flashcard variants: typing the
      // kanji from a meaning cue = production-meaning; typing the reading
      // from the glyph = reading recall
      objective: kind === "meaning" ? "production-meaning" : "reading",
    });
    if (correct) speakJapanese(item.entry.example.word);
  }

  function next() {
    setIndex((value) => value + 1);
    setInput("");
    setRevealed(false);
    setLastCorrect(null);
  }

  const correctCount = results.filter(Boolean).length;

  return (
    <>
      <section className="deck-hero">
        <h1>{isReading ? "Reading practice" : "Type the kanji"}</h1>
        <p className="lede">
          {isReading
            ? "Recall how each kanji is read — kana or romaji input both work."
            : "Produce the kanji character from its meaning. Japanese IME input is fully supported."}
        </p>
      </section>

      {!done && item && (
        <section className="flashcard-shell">
          <div className="flashcard-stage">
            <div className="flashcard-stack">
              <div className="flashcard-peek flashcard-peek--far" aria-hidden="true">
                <div className="flashcard-peek__card" />
              </div>
              <div className="flashcard-scene">
                <div className="flashcard-inner">
                  <div className="flashcard-face flashcard-face--front">
                    <p className="flashcard-face__tag">
                      {isReading ? "Reading practice" : "Type the kanji"} ·{" "}
                      {KANJI_CATEGORY_LABELS[item.entry.category]} · {index + 1}/{items.length}
                    </p>
                    {isReading ? (
                      <>
                        <p className="flashcard-face__glyph font-kana" lang="ja">
                          {item.entry.character}
                        </p>
                        <p className="flashcard-back__meanings">{item.entry.meaning}</p>
                        <p className="flashcard-back__note">Type the reading</p>
                      </>
                    ) : (
                      <>
                        <p className="flashcard-back__meanings" style={{ fontSize: "1.5rem" }}>
                          {item.entry.meaning}
                        </p>
                        <p className="flashcard-back__note">
                          Example: {item.entry.example.word} — {item.entry.example.meaning}
                        </p>
                        <p className="flashcard-back__note">Type the kanji</p>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <form
            className="flashcard-type"
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            <input
              ref={inputRef}
              className="typer-input flashcard-type__input"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onCompositionStart={() => {
                composing.current = true;
              }}
              onCompositionEnd={() => {
                composing.current = false;
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" && composing.current) {
                  event.preventDefault();
                }
              }}
              disabled={revealed}
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="go"
              inputMode="text"
              placeholder={isReading ? "reading (kana or romaji)" : "kanji character"}
              aria-label={isReading ? "Reading answer" : "Kanji answer"}
            />
            {!revealed ? (
              <button
                type="submit"
                className="btn-primary tactile flashcard-type__submit"
                disabled={input.trim().length === 0}
              >
                Answer
              </button>
            ) : (
              <button type="button" className="btn-primary tactile flashcard-type__submit" onClick={next}>
                Next
              </button>
            )}
          </form>

          {revealed && (
            <p
              className={`game-feedback${lastCorrect ? " game-feedback--correct" : " game-feedback--wrong"}`}
              role="status"
            >
              {lastCorrect
                ? "Correct!"
                : `Answer: ${item.canonical} — ${item.entry.character} (${item.entry.example.word})`}
            </p>
          )}
        </section>
      )}

      {done && (
        <section className="summary-screen">
          <h1 className="summary__title">Session complete</h1>
          <div className="summary__stats">
            <div className="summary__stat">
              <span>Correct</span>
              <strong>
                {correctCount}/{results.length}
              </strong>
            </div>
            <div className="summary__stat">
              <span>Accuracy</span>
              <strong>
                {results.length > 0 ? Math.round((correctCount / results.length) * 100) : 0}%
              </strong>
            </div>
          </div>
          <div className="summary__actions">
            <button type="button" className="btn-primary tactile" onClick={restart}>
              <RotateCcw size={18} aria-hidden="true" /> Practice again
            </button>
            <button type="button" className="btn-secondary tactile" onClick={onExit}>
              <X size={18} aria-hidden="true" /> Back to JLPT N5
            </button>
          </div>
        </section>
      )}
    </>
  );
}
