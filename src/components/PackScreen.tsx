"use client";

import { useMemo } from "react";
import { Brain, Heart, Layers, Lock, Play, RotateCcw, Type } from "lucide-react";
import {
  buildPacks,
  isPackUnlocked,
  packMasteredCount,
  PACK_SIZE_OPTIONS,
  unlockedKanjiIds,
} from "../data/packs";
import { weakKanjiIds } from "../game/mastery";
import { LearnSessionOptions } from "./LearnSessionOptions";
import type { AppAction, AppState, PackQuizKind, SaveData } from "../types";

interface PackScreenProps {
  state: AppState;
  dispatch: (action: AppAction) => void;
  save: SaveData;
}

const QUIZ_KINDS: { kind: PackQuizKind; label: string }[] = [
  { kind: "meaning", label: "Meaning" },
  { kind: "reading", label: "Reading" },
  { kind: "mixed", label: "Mixed" },
];

export function PackScreen({ state, dispatch, save }: PackScreenProps) {
  const packs = useMemo(() => buildPacks(state.packSize), [state.packSize]);
  const mastery = save.kanjiMastery;
  const weakCount = useMemo(() => weakKanjiIds(mastery).length, [mastery]);
  const unlockedCount = unlockedKanjiIds(packs, mastery).length;
  const selected = state.selectedPack !== null ? packs[state.selectedPack] ?? null : null;
  const selectedCount = state.selectedPack === null ? unlockedCount : (selected?.characters.length ?? 0);

  function startSurvival() {
    dispatch({
      type: "updateSurvivalPref",
      patch: { pool: state.selectedPack === null ? "allUnlocked" : "currentPack" },
    });
    dispatch({ type: "openSurvivalSetup" });
  }

  return (
    <main className="screen">
      <button
        type="button"
        className="link-back"
        onClick={() => dispatch({ type: "navigate", screen: "deck" })}
      >
        ← Kanji deck
      </button>

      <section className="deck-hero">
        <h1>Kanji packs</h1>
        <p className="lede">
          Learn kanji in small packs. Master 80% of a pack to unlock the next one.
        </p>
      </section>

      <section className="option-group">
        <h2>Pack size</h2>
        <div className="segmented" role="group" aria-label="Pack size">
          {PACK_SIZE_OPTIONS.map((size) => (
            <button
              key={size}
              type="button"
              className={`segmented__btn${state.packSize === size ? " is-active" : ""}`}
              aria-pressed={state.packSize === size}
              onClick={() => dispatch({ type: "setPackSize", size })}
            >
              {size}
            </button>
          ))}
        </div>
      </section>

      <section className="pack-grid" aria-label="Kanji packs">
        <button
          type="button"
          className={`pack-card pack-card--all tactile${state.selectedPack === null ? " is-selected" : ""}`}
          aria-pressed={state.selectedPack === null}
          onClick={() => dispatch({ type: "selectPack", index: null })}
        >
          <span className="pack-card__name">All unlocked</span>
          <span className="pack-card__glyphs font-kana">{unlockedCount} kanji</span>
          <span className="pack-card__meta">Everything you can currently practice</span>
        </button>

        {weakCount > 0 && (
          <button
            type="button"
            className="pack-card pack-card--weak tactile"
            onClick={() => dispatch({ type: "startWeakRound", now: Date.now() })}
          >
            <span className="pack-card__name">
              <RotateCcw size={16} aria-hidden="true" /> Review {weakCount} weak kanji
            </span>
            <span className="pack-card__meta">Mixed quiz over kanji you recently missed</span>
          </button>
        )}

        {packs.map((pack) => {
          const unlocked = isPackUnlocked(packs, pack.index, mastery);
          const mastered = packMasteredCount(pack.characters, mastery);
          const ratio = Math.round((mastered / pack.characters.length) * 100);
          const isSelected = state.selectedPack === pack.index;
          return (
            <button
              key={pack.index}
              type="button"
              className={`pack-card tactile${isSelected ? " is-selected" : ""}${unlocked ? "" : " is-locked"}`}
              disabled={!unlocked}
              aria-pressed={isSelected}
              onClick={() => dispatch({ type: "selectPack", index: pack.index })}
            >
              <span className="pack-card__name">
                {unlocked ? null : <Lock size={14} aria-hidden="true" />}
                {pack.name}
              </span>
              <span className="pack-card__glyphs font-kana">
                {pack.characters.slice(0, 8).join(" ")}
                {pack.characters.length > 8 ? " …" : ""}
              </span>
              <span className="pack-card__meta">
                {unlocked
                  ? `${mastered}/${pack.characters.length} mastered · ${ratio}%`
                  : "Master 80% of the previous pack"}
              </span>
              <span className="mastery__bar" role="progressbar" aria-valuenow={ratio} aria-valuemin={0} aria-valuemax={100}>
                <span className="mastery__fill" style={{ width: `${ratio}%` }} />
              </span>
            </button>
          );
        })}
      </section>

      <LearnSessionOptions state={state} dispatch={dispatch} save={save} />

      <section className="pack-actions" aria-label="Practice selected pack">
        <p className="pack-actions__target">
          {state.selectedPack === null ? "All unlocked" : selected?.name ?? "Pack"} · {selectedCount} kanji
        </p>
        <div className="mode-grid">
          <button type="button" className="mode-card tactile" onClick={() => dispatch({ type: "startLearn", now: Date.now() })}>
            <span className="mode-card__icon"><Layers size={22} aria-hidden="true" /></span>
            <span className="mode-card__name">Learn</span>
            <span className="mode-card__desc">Flashcards with readings and examples</span>
          </button>
          {QUIZ_KINDS.map(({ kind, label }) => (
            <button
              key={kind}
              type="button"
              className="mode-card tactile"
              onClick={() => dispatch({ type: "startPackQuiz", kind, now: Date.now() })}
            >
              <span className="mode-card__icon"><Play size={22} aria-hidden="true" /></span>
              <span className="mode-card__name">{label}</span>
              <span className="mode-card__desc">Quiz every kanji in the pack</span>
            </button>
          ))}
          <button type="button" className="mode-card tactile" onClick={startSurvival}>
            <span className="mode-card__icon"><Heart size={22} aria-hidden="true" /></span>
            <span className="mode-card__name">Survival</span>
            <span className="mode-card__desc">Hearts, combos, ramp — configure first</span>
          </button>
          <button
            type="button"
            className="mode-card tactile"
            onClick={() => dispatch({ type: "chooseMode", mode: "typeRomaji", now: Date.now() })}
          >
            <span className="mode-card__icon"><Type size={22} aria-hidden="true" /></span>
            <span className="mode-card__name">Type Romaji</span>
            <span className="mode-card__desc">Type readings for the whole deck</span>
          </button>
        </div>
        <p className="deck-note">
          <Brain size={14} aria-hidden="true" /> Kanji count as mastered when both meaning
          and reading reach level 3.
        </p>
      </section>
    </main>
  );
}
