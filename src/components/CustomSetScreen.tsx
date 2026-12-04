"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, Copy, Info, Pencil, Play, Save, Trash2, X } from "lucide-react";
import { KANJI_CATEGORIES, KANJI_CATEGORY_LABELS, KANJI_N5 } from "../data/kanjiN5";
import { CUSTOM_SET_NAME_MAX, kanjiMatchesQuery } from "../data/customSets";
import { isKanjiMastered } from "../game/mastery";
import { KanjiDetail } from "./KanjiDetail";
import { LearnSessionOptions } from "./LearnSessionOptions";
import type { AppAction, AppState, KanjiCategory, KanjiN5Entry, PackQuizKind, SaveData } from "../types";

interface CustomSetScreenProps {
  state: AppState;
  dispatch: (action: AppAction) => void;
  save: SaveData;
}

type Filter = "all" | KanjiCategory | "unmastered";

const KIND_OPTIONS: { value: PackQuizKind; label: string }[] = [
  { value: "meaning", label: "Meaning" },
  { value: "reading", label: "Reading" },
  { value: "mixed", label: "Mixed" },
];

const ALL_KANJI_IDS = KANJI_N5.map((entry) => entry.character);

export function CustomSetScreen({ state, dispatch, save }: CustomSetScreenProps) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [infoChar, setInfoChar] = useState<string | null>(null);
  const [setName, setSetName] = useState("");
  const [editingSetId, setEditingSetId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [playKindOpen, setPlayKindOpen] = useState(false);
  const [quizKind, setQuizKind] = useState<PackQuizKind>("mixed");

  const selected = useMemo(() => new Set(state.customSelection), [state.customSelection]);
  const selectedCount = state.customSelection.length;

  const shown = useMemo(() => {
    return KANJI_N5.filter((entry) => {
      if (filter === "unmastered" && isKanjiMastered(save.kanjiMastery[entry.character])) {
        return false;
      }
      if (filter !== "all" && filter !== "unmastered" && entry.category !== filter) {
        return false;
      }
      return kanjiMatchesQuery(entry, query);
    });
  }, [filter, query, save.kanjiMastery]);

  const infoEntry = useMemo(
    () => KANJI_N5.find((entry) => entry.character === infoChar) ?? null,
    [infoChar],
  );

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") dispatch({ type: "navigate", screen: "deck" });
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dispatch]);

  function toggle(character: string) {
    dispatch({ type: "toggleCustomChar", character });
  }

  const allShownSelected =
    shown.length > 0 && shown.every((entry) => selected.has(entry.character));
  const allDeckSelected = KANJI_N5.every((entry) => selected.has(entry.character));

  /** Bulk select/deselect: adds the ids when not all are selected, removes
   *  exactly those ids when they all are — other selections are preserved. */
  function applyBulk(ids: readonly string[], deselect: boolean) {
    if (deselect) {
      const drop = new Set(ids);
      dispatch({
        type: "setCustomSelection",
        characters: state.customSelection.filter((c) => !drop.has(c)),
      });
    } else {
      dispatch({ type: "setCustomSelection", characters: [...state.customSelection, ...ids] });
    }
  }

  const defaultSetName = `Set ${state.customSets.length + 1}`;

  return (
    <main className="screen custom-set-screen">
      <button
        type="button"
        className="link-back"
        onClick={() => dispatch({ type: "navigate", screen: "deck" })}
      >
        ← Kanji deck
      </button>

      <section className="deck-hero">
        <h1>Custom study set</h1>
        <p className="lede">
          Hand-pick kanji to study as flashcards or quiz on — your selection is saved.
        </p>
      </section>

      <section className="option-group custom-sets">
        <h2>Saved sets</h2>
        {state.customSets.length === 0 && (
          <p className="deck-note">No saved sets yet — pick kanji below, then save them here.</p>
        )}
        <ul className="custom-sets__list">
          {state.customSets.map((set) => (
            <li key={set.id} className="custom-sets__row">
              {editingSetId === set.id ? (
                <form
                  className="custom-sets__rename"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (!editName.trim()) return;
                    dispatch({ type: "renameCustomSet", id: set.id, name: editName, now: Date.now() });
                    setEditingSetId(null);
                    setEditName("");
                  }}
                >
                  <input
                    value={editName}
                    onChange={(event) => setEditName(event.target.value)}
                    maxLength={CUSTOM_SET_NAME_MAX}
                    aria-label="Set name"
                    autoFocus
                  />
                  <button type="submit" className="btn-secondary tactile" disabled={!editName.trim()}>
                    Save
                  </button>
                </form>
              ) : (
                <>
                  <button
                    type="button"
                    className="custom-sets__load"
                    onClick={() => dispatch({ type: "loadCustomSet", id: set.id })}
                    title="Load this set into the selection"
                  >
                    <strong>{set.name}</strong>
                    <span>{set.characters.length} kanji</span>
                  </button>
                  <span className="custom-sets__actions">
                    <button
                      type="button"
                      className="icon-button icon-button--small"
                      aria-label={`Rename ${set.name}`}
                      onClick={() => {
                        setEditingSetId(set.id);
                        setEditName(set.name);
                        setConfirmDeleteId(null);
                      }}
                    >
                      <Pencil size={15} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="icon-button icon-button--small"
                      aria-label={`Duplicate ${set.name}`}
                      onClick={() => dispatch({ type: "duplicateCustomSet", id: set.id, now: Date.now() })}
                    >
                      <Copy size={15} aria-hidden="true" />
                    </button>
                    {confirmDeleteId === set.id ? (
                      <button
                        type="button"
                        className="btn-secondary custom-sets__confirm"
                        onClick={() => {
                          dispatch({ type: "deleteCustomSet", id: set.id });
                          setConfirmDeleteId(null);
                        }}
                      >
                        Delete?
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="icon-button icon-button--small"
                        aria-label={`Delete ${set.name}`}
                        onClick={() => setConfirmDeleteId(set.id)}
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    )}
                  </span>
                </>
              )}
            </li>
          ))}
        </ul>
        <form
          className="custom-sets__save"
          onSubmit={(event) => {
            event.preventDefault();
            if (selectedCount === 0) return;
            dispatch({
              type: "saveCustomSet",
              name: setName.trim() || defaultSetName,
              now: Date.now(),
            });
            setSetName("");
          }}
        >
          <input
            value={setName}
            onChange={(event) => setSetName(event.target.value)}
            maxLength={CUSTOM_SET_NAME_MAX}
            placeholder={selectedCount > 0 ? defaultSetName : "Select kanji first"}
            aria-label="New set name"
            disabled={selectedCount === 0}
          />
          <button
            type="submit"
            className="btn-secondary tactile"
            disabled={selectedCount === 0}
          >
            <Save size={16} aria-hidden="true" /> Save set
          </button>
        </form>
      </section>

      <section className="option-group">
        <h2>Pick kanji</h2>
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
            className={`chip${filter === "unmastered" ? " is-active" : ""}`}
            onClick={() => setFilter("unmastered")}
          >
            Not mastered
          </button>
        </div>
        <div className="custom-set-bulk">
          <button
            type="button"
            className="link-back"
            onClick={() => applyBulk(shown.map((e) => e.character), allShownSelected)}
            disabled={shown.length === 0}
          >
            {allShownSelected ? "Deselect shown" : `Select all shown (${shown.length})`}
          </button>
          <button
            type="button"
            className="link-back"
            onClick={() => applyBulk(ALL_KANJI_IDS, allDeckSelected)}
          >
            {allDeckSelected ? "Deselect all" : `Select all (${KANJI_N5.length})`}
          </button>
          <button
            type="button"
            className="link-back"
            onClick={() => dispatch({ type: "setCustomSelection", characters: [] })}
            disabled={selectedCount === 0}
          >
            Clear
          </button>
        </div>
      </section>

      {infoEntry && (
        <section className="study-detail custom-set-detail" aria-label="Kanji details">
          <div className="study-detail__head">
            <h2>{infoEntry.character}</h2>
            <button
              type="button"
              className="icon-button"
              aria-label="Close details"
              onClick={() => setInfoChar(null)}
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
          <KanjiDetail entry={infoEntry} />
        </section>
      )}

      <div className="study-grid custom-set-grid">
        {shown.map((entry: KanjiN5Entry) => {
          const isSelected = selected.has(entry.character);
          return (
            <div key={entry.character} className="custom-tile">
              <button
                type="button"
                className={`study-card tactile${isSelected ? " is-selected" : ""}`}
                aria-pressed={isSelected}
                onClick={() => toggle(entry.character)}
              >
                <span className="study-card__glyph font-kana">{entry.character}</span>
                <span className="study-card__sub">{entry.meaning}</span>
                {isSelected && (
                  <span className="custom-tile__check" aria-hidden="true">
                    <Check size={14} />
                  </span>
                )}
              </button>
              <button
                type="button"
                className="custom-tile__info"
                aria-label={`Details for ${entry.character}`}
                aria-expanded={infoChar === entry.character}
                onClick={() => setInfoChar(infoChar === entry.character ? null : entry.character)}
              >
                <Info size={12} aria-hidden="true" />
              </button>
            </div>
          );
        })}
        {shown.length === 0 && <p className="deck-note">No kanji match this search.</p>}
      </div>

      <LearnSessionOptions state={state} dispatch={dispatch} save={save} />

      <div className="custom-set-bar">
        <span className="custom-set-bar__count">
          Selected: <strong>{selectedCount}</strong>
        </span>
        {selectedCount === 0 && <span className="custom-set-bar__hint">Pick at least one kanji</span>}
        <button
          type="button"
          className="btn-secondary tactile"
          onClick={() => dispatch({ type: "setCustomSelection", characters: [] })}
          disabled={selectedCount === 0}
        >
          Clear
        </button>
        <button
          type="button"
          className="btn-secondary tactile"
          disabled={selectedCount === 0}
          onClick={() => dispatch({ type: "startCustomLearn", now: Date.now() })}
        >
          Study
        </button>
        <button
          type="button"
          className="btn-primary tactile"
          disabled={selectedCount === 0}
          aria-expanded={playKindOpen}
          onClick={() => setPlayKindOpen((open) => !open)}
        >
          <Play size={16} aria-hidden="true" /> Play
        </button>
        {playKindOpen && selectedCount > 0 && (
          <div className="custom-set-bar__kinds" role="group" aria-label="Quiz type">
            {KIND_OPTIONS.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                className={`chip${quizKind === value ? " is-active" : ""}`}
                aria-pressed={quizKind === value}
                onClick={() => {
                  setQuizKind(value);
                  dispatch({ type: "startCustomSetQuiz", kind: value, now: Date.now() });
                }}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
