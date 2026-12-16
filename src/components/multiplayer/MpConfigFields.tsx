"use client";

import { useMemo, useState } from "react";
import { KANJI_N5 } from "../../data/kanjiN5";
import { DECKS } from "../../data/decks";
import {
  MP_KANA_ROW_LABELS,
  MP_KANA_ROWS,
  MP_KANA_TYPE_LABELS,
  MP_KANA_TYPES,
  MP_MODE_LABELS,
  MP_PLAY_MODES,
  describeMpContent,
  isMpPlayMode,
  mpPoolSize,
  mpTypeRomajiPoolSize,
  resolveMpQuestionCount,
  type MpContentConfig,
  type MpDeckId,
  type MpKanaRow,
  type MpKanaType,
  type MpPlayMode,
} from "../../game/mpQuestions";

/** The gameplay portion of room settings editable in create/lobby UIs. */
export interface MpGameConfig {
  mode: MpPlayMode;
  deckId: MpDeckId;
  content: MpContentConfig;
  questionCount: number;
}

interface MpConfigFieldsProps {
  value: MpGameConfig;
  onChange: (next: MpGameConfig) => void;
  disabled?: boolean;
}

function isKanaDeck(deckId: MpDeckId): boolean {
  return deckId === "hiragana" || deckId === "katakana";
}

/** Content appropriate for a deck: kana decks get explicit kanaTypes
 *  (default = every category) plus any row refinement, kanji gets kanjiIds
 *  only in custom mode, vocab gets nothing. */
function contentForDeck(deckId: MpDeckId, prev: MpContentConfig): MpContentConfig {
  if (isKanaDeck(deckId)) {
    const out: MpContentConfig = {
      kanaTypes: prev.kanaTypes?.length ? [...prev.kanaTypes] : [...MP_KANA_TYPES],
    };
    if (prev.kanaRows?.length) out.kanaRows = [...prev.kanaRows];
    return out;
  }
  if (deckId === "kanji-n5") {
    return prev.kanjiIds?.length ? { kanjiIds: [...prev.kanjiIds] } : {};
  }
  return {};
}

/** Starting-point presets — they only populate the same editable fields;
 *  nothing is locked and the server validates the result like any other. */
interface MpPreset {
  id: string;
  label: string;
  config: MpGameConfig;
}

const MP_PRESETS: readonly MpPreset[] = [
  {
    id: "hira-beginner",
    label: "Hiragana Beginner",
    config: {
      mode: "speedrun",
      deckId: "hiragana",
      content: { kanaTypes: ["basic"] },
      questionCount: 10,
    },
  },
  {
    id: "hira-advanced",
    label: "Hiragana Advanced",
    config: {
      mode: "speedrun",
      deckId: "hiragana",
      content: { kanaTypes: ["basic", "dakuten", "handakuten", "yoon"] },
      questionCount: 20,
    },
  },
  {
    id: "kata-beginner",
    label: "Katakana Beginner",
    config: {
      mode: "speedrun",
      deckId: "katakana",
      content: { kanaTypes: ["basic"] },
      questionCount: 10,
    },
  },
  {
    id: "kanji-custom",
    label: "Kanji Custom Study",
    config: {
      mode: "speedrun",
      deckId: "kanji-n5",
      content: {},
      questionCount: 10,
    },
  },
];

/**
 * Shared room game-configuration controls: play mode, deck, kana category
 * toggles, custom kanji picker, and question count — with a live pool-size /
 * effective-count readout. Used by the create-room form and the host's
 * lobby settings editor.
 */
export function MpConfigFields({ value, onChange, disabled }: MpConfigFieldsProps) {
  const { mode, deckId, content, questionCount } = value;
  const [kanjiFilter, setKanjiFilter] = useState("");

  const typeSupported = deckId !== "vocab-opposites";
  const effectiveMode: MpPlayMode = mode === "typeRomaji" && !typeSupported ? "speedrun" : mode;

  const kanaSelected: MpKanaType[] = isKanaDeck(deckId)
    ? content.kanaTypes?.length
      ? [...content.kanaTypes]
      : [...MP_KANA_TYPES]
    : [];
  const kanaRowsSelected: MpKanaRow[] = isKanaDeck(deckId)
    ? ((content.kanaRows?.length ? [...content.kanaRows] : []) as MpKanaRow[])
    : [];
  const kanjiCustom = deckId === "kanji-n5" && (content.kanjiIds?.length ?? 0) > 0;
  const kanjiSelected = useMemo(() => new Set(content.kanjiIds ?? []), [content.kanjiIds]);

  const poolSize =
    effectiveMode === "typeRomaji"
      ? mpTypeRomajiPoolSize(deckId, content)
      : mpPoolSize(deckId, content);
  const requestedCount = resolveMpQuestionCount(deckId, questionCount);
  const effectiveCount = Math.min(requestedCount, poolSize);
  const capped = requestedCount > poolSize;
  const contentLabel = describeMpContent(deckId, contentForDeck(deckId, content));

  function emit(patch: Partial<MpGameConfig>) {
    const next = { ...value, ...patch };
    if (patch.deckId && patch.deckId !== deckId) {
      next.content = contentForDeck(next.deckId, content);
    }
    // vocab-opposites has no typer — never emit an unsupported combo
    if (next.mode === "typeRomaji" && next.deckId === "vocab-opposites") {
      next.mode = "speedrun";
    }
    onChange(next);
  }

  function kanaContentPatch(patch: Partial<MpContentConfig>): MpContentConfig {
    // kana emits always carry the full kana content shape so row/category
    // toggles never silently drop each other
    const base = contentForDeck(deckId, content);
    return { ...base, ...patch };
  }

  function toggleKanaType(t: MpKanaType) {
    const set = new Set(kanaSelected);
    if (set.has(t)) set.delete(t);
    else set.add(t);
    // keep MP_KANA_TYPES order for stable settings payloads
    const ordered = MP_KANA_TYPES.filter((x) => set.has(x));
    emit({ content: kanaContentPatch({ kanaTypes: ordered }) });
  }

  function toggleKanaRow(r: MpKanaRow) {
    const set = new Set(kanaRowsSelected);
    if (set.has(r)) set.delete(r);
    else set.add(r);
    const ordered = MP_KANA_ROWS.filter((x) => set.has(x));
    const next = kanaContentPatch({});
    // empty selection = no row restriction (all rows) — omit the key
    if (ordered.length > 0) next.kanaRows = ordered;
    else delete next.kanaRows;
    emit({ content: next });
  }

  function toggleKanji(character: string) {
    const set = new Set(kanjiSelected);
    if (set.has(character)) set.delete(character);
    else set.add(character);
    emit({
      content:
        set.size > 0
          ? { kanjiIds: KANJI_N5.filter((k) => set.has(k.character)).map((k) => k.character) }
          : {},
    });
  }

  const filteredKanji = useMemo(() => {
    const q = kanjiFilter.trim().toLowerCase();
    if (!q) return KANJI_N5;
    return KANJI_N5.filter(
      (k) =>
        k.character.includes(q) ||
        k.meaning.toLowerCase().includes(q) ||
        k.onyomi.some((r) => r.romaji.toLowerCase().includes(q)) ||
        k.kunyomi.some((r) => r.romaji.toLowerCase().includes(q)),
    );
  }, [kanjiFilter]);

  return (
    <div className="mp-config">
      <div className="mp-config__presets" role="group" aria-label="Configuration presets">
        <span className="mp-config__presets-label">Presets</span>
        {MP_PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            className="btn-ghost tactile mp-config__preset"
            disabled={disabled}
            onClick={() => onChange({ ...p.config })}
          >
            {p.label}
          </button>
        ))}
      </div>

      <label className="mp-field">
        <span>Game mode</span>
        <select
          value={effectiveMode}
          disabled={disabled}
          onChange={(e) => {
            const m = e.target.value;
            if (isMpPlayMode(m)) emit({ mode: m });
          }}
        >
          {MP_PLAY_MODES.map((m) => (
            <option key={m} value={m} disabled={m === "typeRomaji" && !typeSupported}>
              {MP_MODE_LABELS[m]}
              {m === "typeRomaji" && !typeSupported ? " (unavailable)" : ""}
            </option>
          ))}
        </select>
      </label>
      {effectiveMode === "typeRomaji" && (
        <p className="lobby-hint">Everyone races to type the romaji for each prompt.</p>
      )}

      <label className="mp-field">
        <span>Deck</span>
        <select
          value={deckId}
          disabled={disabled}
          onChange={(e) => emit({ deckId: e.target.value as MpDeckId })}
        >
          {DECKS.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      </label>

      {isKanaDeck(deckId) && (
        <fieldset className="mp-config__group" disabled={disabled}>
          <legend>Kana categories</legend>
          {MP_KANA_TYPES.map((t) => (
            <label key={t} className="mp-check">
              <input
                type="checkbox"
                checked={kanaSelected.includes(t)}
                onChange={() => toggleKanaType(t)}
              />
              <span>{MP_KANA_TYPE_LABELS[t]}</span>
            </label>
          ))}
          {kanaSelected.length === 0 && (
            <p className="mp-config__warn">Select at least one category.</p>
          )}
          <details className="mp-config__rows">
            <summary>Limit to specific rows (optional)</summary>
            <div className="mp-config__rows-grid">
              {MP_KANA_ROWS.map((r) => (
                <label key={r} className="mp-check">
                  <input
                    type="checkbox"
                    checked={kanaRowsSelected.includes(r)}
                    onChange={() => toggleKanaRow(r)}
                  />
                  <span>{MP_KANA_ROW_LABELS[r]}</span>
                </label>
              ))}
            </div>
            <p className="lobby-hint">
              Rows apply on top of the categories above — e.g. &ldquo;K row&rdquo; keeps か行 and
              きゃ行 together. Leave all unchecked for every row.
            </p>
          </details>
        </fieldset>
      )}

      {deckId === "kanji-n5" && (
        <fieldset className="mp-config__group" disabled={disabled}>
          <legend>Kanji selection</legend>
          <label className="mp-check">
            <input
              type="checkbox"
              checked={kanjiCustom}
              onChange={(e) =>
                emit({
                  content: e.target.checked
                    ? { kanjiIds: [...KANJI_N5.map((k) => k.character)] }
                    : {},
                })
              }
            />
            <span>Custom selection</span>
          </label>
          {kanjiCustom && (
            <div className="mp-kanji-picker">
              <input
                type="search"
                value={kanjiFilter}
                onChange={(e) => setKanjiFilter(e.target.value)}
                placeholder="Filter by kanji, meaning, or reading…"
                aria-label="Filter kanji"
              />
              <div className="mp-kanji-picker__bar">
                <span>{kanjiSelected.size} selected</span>
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => emit({ content: { kanjiIds: KANJI_N5.map((k) => k.character) } })}
                >
                  All
                </button>
                <button type="button" className="btn-ghost" onClick={() => emit({ content: {} })}>
                  Reset
                </button>
              </div>
              {kanjiSelected.size === 0 && (
                <p className="mp-config__warn">Select at least one kanji.</p>
              )}
              <ul className="mp-kanji-picker__list">
                {filteredKanji.map((k) => (
                  <li key={k.character}>
                    <label className="mp-check">
                      <input
                        type="checkbox"
                        checked={kanjiSelected.has(k.character)}
                        onChange={() => toggleKanji(k.character)}
                      />
                      <span className="font-kana">{k.character}</span>
                      <span className="mp-kanji-picker__meta">
                        {k.meaning}
                        {k.kunyomi[0] ? ` · ${k.kunyomi[0].romaji}` : ""}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </fieldset>
      )}

      <label className="mp-field">
        <span>Questions</span>
        <select
          value={questionCount}
          disabled={disabled}
          onChange={(e) => emit({ questionCount: Number(e.target.value) })}
        >
          <option value={10}>10</option>
          <option value={20}>20 (or pool max)</option>
        </select>
      </label>

      <p className="lobby-hint">
        {poolSize} unique item{poolSize === 1 ? "" : "s"} in pool
        {contentLabel ? ` (${contentLabel})` : ""} → {effectiveCount} question
        {effectiveCount === 1 ? "" : "s"} per player
        {capped && poolSize > 0
          ? ` — your pool only has ${poolSize}, so ${requestedCount} was capped (never duplicated)`
          : ""}
      </p>
    </div>
  );
}
