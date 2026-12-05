"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { LobbyScreen } from "../../src/components/LobbyScreen";
import { DeckScreen } from "../../src/components/DeckScreen";
import { StudyScreen } from "../../src/components/StudyScreen";
import { GameScreen } from "../../src/components/GameScreen";
import { SummaryScreen } from "../../src/components/SummaryScreen";
import { TypeRomajiScreen } from "../../src/components/TypeRomajiScreen";
import { PackScreen } from "../../src/components/PackScreen";
import { LearnScreen } from "../../src/components/LearnScreen";
import { CustomSetScreen } from "../../src/components/CustomSetScreen";
import { SurvivalSetupScreen } from "../../src/components/SurvivalSetupScreen";
import { FlashcardSetupScreen } from "../../src/components/FlashcardSetupScreen";
import { FlashcardScreen } from "../../src/components/FlashcardScreen";
import { TopBar } from "../../src/components/TopBar";
import { getDeckEntries } from "../../src/data/decks";
import {
  duplicateCustomSet,
  loadSetCharacters,
  removeCustomSet,
  renameCustomSet,
  sanitizeKanjiIds,
  toggleKanjiId,
  upsertCustomSet,
} from "../../src/data/customSets";
import { answerFeedback, applyFeedback } from "../../src/game/feedback";
import { appReducer, initialAppState } from "../../src/game/reducer";
import { recordKanaAnswer, recordKanjiAnswer } from "../../src/game/mastery";
import { defaultSave, loadSave, writeSave } from "../../src/game/save";
import { playSfx, setSfxMuted } from "../../src/game/sfx";
import { applyTheme } from "../../src/game/theme";
import type { DeckId, SaveData } from "../../src/types";

function quizTotal(deckId: DeckId): number {
  return getDeckEntries(deckId, true).filter((entry) => !("quiz" in entry) || entry.quiz).length;
}

function resultKey(deckId: string, mode: string, challenge: string | null): string {
  return `${deckId}:${mode}${challenge ? `:${challenge}` : ""}`;
}

export function GameApp() {
  const [state, baseDispatch] = useReducer(appReducer, undefined, initialAppState);
  const [save, setSave] = useState<SaveData>(defaultSave);
  const [hydrated, setHydrated] = useState(false);
  const processedRound = useRef(0);
  const answersSeen = useRef(0);

  // wrapped dispatch keeps prefs mirrored into the save blob at the source
  const dispatch = useCallback((action: Parameters<typeof baseDispatch>[0]) => {
    baseDispatch(action);
    if (action.type === "toggleSound") {
      setSave((prev) => ({ ...prev, prefs: { ...prev.prefs, sound: !prev.prefs.sound } }));
    } else if (action.type === "setTheme") {
      setSave((prev) => ({ ...prev, prefs: { ...prev.prefs, theme: action.theme } }));
    } else if (action.type === "setPackSize") {
      setSave((prev) => ({ ...prev, packSize: action.size }));
    } else if (action.type === "updateSurvivalPref") {
      setSave((prev) => ({
        ...prev,
        survivalPrefs: { ...prev.survivalPrefs, ...action.patch },
      }));
    } else if (action.type === "updateLearnPref") {
      setSave((prev) => ({
        ...prev,
        learnPrefs: { ...prev.learnPrefs, ...action.patch },
      }));
    } else if (action.type === "toggleCustomChar") {
      setSave((prev) => ({
        ...prev,
        customSelection: toggleKanjiId(prev.customSelection, action.character),
      }));
    } else if (action.type === "setCustomSelection") {
      setSave((prev) => ({ ...prev, customSelection: sanitizeKanjiIds(action.characters) }));
    } else if (action.type === "saveCustomSet") {
      setSave((prev) => ({
        ...prev,
        customSets: upsertCustomSet(prev.customSets, action.name, prev.customSelection, action.now),
      }));
    } else if (action.type === "renameCustomSet") {
      setSave((prev) => ({
        ...prev,
        customSets: renameCustomSet(prev.customSets, action.id, action.name, action.now),
      }));
    } else if (action.type === "duplicateCustomSet") {
      setSave((prev) => ({
        ...prev,
        customSets: duplicateCustomSet(prev.customSets, action.id, action.now),
      }));
    } else if (action.type === "deleteCustomSet") {
      setSave((prev) => ({ ...prev, customSets: removeCustomSet(prev.customSets, action.id) }));
    } else if (action.type === "loadCustomSet") {
      setSave((prev) => {
        const characters = loadSetCharacters(prev.customSets, action.id);
        return characters ? { ...prev, customSelection: characters } : prev;
      });
    } else if (action.type === "markMastery") {
      setSave((prev) => ({
        ...prev,
        kanjiMastery: {
          ...prev.kanjiMastery,
          [action.itemId]: recordKanjiAnswer(
            prev.kanjiMastery[action.itemId],
            action.kind,
            action.correct,
            Date.now(),
          ),
        },
      }));
    } else if (action.type === "timeout") {
      playSfx("wrong");
      navigator.vibrate?.([40, 60, 40]);
    }
  }, [baseDispatch]);

  // load persisted save once on mount, then hydrate prefs into the reducer
  useEffect(() => {
    const loaded = loadSave();
    const frame = window.requestAnimationFrame(() => {
      dispatch({ type: "hydrate", save: loaded });
      setSave(loaded);
      setHydrated(true);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [dispatch]);

  // persist whenever the save blob changes (never during render/SSR)
  useEffect(() => {
    if (hydrated) writeSave(save);
  }, [save, hydrated]);

  // keep reducer-side mirrors (kanjiMastery, packSize, survivalPrefs,
  // seenCorrect, custom sets, learnPrefs) in sync so pool resolution always
  // uses fresh data — deliberate two-store mirror, dispatch is required here
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (hydrated) dispatch({ type: "syncSave", save });
  }, [save, hydrated, dispatch]);

  // per-question timer: fire `timeout` when the deadline passes
  useEffect(() => {
    if (
      state.questionDeadline === null ||
      state.committed ||
      state.roundEnded ||
      (state.screen !== "quiz" && state.screen !== "survival")
    ) {
      return;
    }
    const delay = Math.max(0, state.questionDeadline - Date.now());
    const id = window.setTimeout(() => dispatch({ type: "timeout", now: Date.now() }), delay);
    return () => window.clearTimeout(id);
  }, [
    state.questionDeadline,
    state.committed,
    state.roundEnded,
    state.screen,
    state.currentIndex,
    dispatch,
  ]);

  // apply theme to <html> and keep sfx mute in sync; re-apply on OS theme changes
  useEffect(() => {
    applyTheme(state.theme);
    setSfxMuted(!state.soundOn);
    if (state.theme !== "system") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyTheme(state.theme);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [state.theme, state.soundOn]);

  // round timer
  useEffect(() => {
    if (state.screen !== "quiz" && state.screen !== "survival" && state.screen !== "flashcards") return;
    const id = window.setInterval(() => dispatch({ type: "tick", now: Date.now() }), 250);
    return () => window.clearInterval(id);
  }, [state.screen, dispatch]);

  // mastery: mark items answered correctly at least once; kanji/kana get
  // per-item level tracking. Flashcard answers carry originDeckId so mixed
  // sessions credit the deck each card actually belongs to.
  useEffect(() => {
    const fresh = state.answers.slice(answersSeen.current);
    answersSeen.current = state.answers.length;
    if (fresh.length === 0) return;
    setSave((prev) => {
      const seenCorrect = { ...prev.seenCorrect };
      const mastery = { ...prev.mastery };
      const kanjiMastery = { ...prev.kanjiMastery };
      const kanaMastery = { ...prev.kanaMastery };
      const vocabMastery = { ...prev.vocabMastery };
      const byDeck = new Map<DeckId, typeof fresh>();
      for (const answer of fresh) {
        const deckId = answer.originDeckId ?? state.deckId;
        if (!deckId) continue;
        const list = byDeck.get(deckId) ?? [];
        list.push(answer);
        byDeck.set(deckId, list);
      }
      const now = Date.now();
      for (const [deckId, records] of byDeck) {
        const seen = [...(seenCorrect[deckId] ?? [])];
        let seenChanged = false;
        for (const answer of records) {
          if (answer.isCorrect && !seen.includes(answer.itemId)) {
            seen.push(answer.itemId);
            seenChanged = true;
          }
        }
        if (seenChanged) {
          seenCorrect[deckId] = seen;
          const total = quizTotal(deckId);
          mastery[deckId] = total > 0 ? Math.round((seen.length / total) * 100) : 0;
        }
        if (deckId === "kanji-n5") {
          for (const answer of records) {
            kanjiMastery[answer.itemId] = recordKanjiAnswer(
              kanjiMastery[answer.itemId],
              answer.kind ?? "meaning",
              answer.isCorrect,
              now,
            );
          }
        } else if (deckId === "vocab-opposites") {
          for (const answer of records) {
            vocabMastery[answer.itemId] = recordKanaAnswer(
              vocabMastery[answer.itemId],
              answer.isCorrect,
              now,
            );
          }
        } else {
          for (const answer of records) {
            kanaMastery[answer.itemId] = recordKanaAnswer(
              kanaMastery[answer.itemId],
              answer.isCorrect,
              now,
            );
          }
        }
      }
      return { ...prev, seenCorrect, mastery, kanjiMastery, kanaMastery, vocabMastery };
    });
  }, [state.answers, state.deckId]);

  // round results → bests + lifetime stats, applied once per round
  useEffect(() => {
    if (
      state.screen !== "summary" ||
      !state.roundEnded ||
      (!state.deckId && state.mode !== "flashcards") ||
      !state.mode ||
      state.mode === "study" ||
      processedRound.current === state.roundId
    ) {
      return;
    }
    processedRound.current = state.roundId;
    const { mode, challenge, score, elapsedMs, correctCount, bestCombo, lives } = state;
    // mixed flashcard sessions have no single deckId — key bests/stats under
    // the synthetic "mixed" deck while per-item mastery credits origin decks
    const keyDeck =
      mode === "flashcards" && state.flashcardConfig?.deckId === "mixed" ? "mixed" : state.deckId;
    const key = resultKey(keyDeck ?? "unknown", mode, challenge);
    setSave((prev) => {
      const previous = prev.bests[key];
      const bests = { ...prev.bests };
      if (
        !previous ||
        score > previous.score ||
        (score === previous.score && elapsedMs < previous.timeMs)
      ) {
        bests[key] = { score, timeMs: elapsedMs };
      }
      const statsEntry = prev.stats[key] ?? { played: 0, correct: 0, bestCombo: 0 };
      return {
        ...prev,
        bests,
        stats: {
          ...prev.stats,
          [key]: {
            played: statsEntry.played + 1,
            correct: statsEntry.correct + correctCount,
            bestCombo: Math.max(statsEntry.bestCombo, bestCombo),
          },
        },
      };
    });
    playSfx(mode === "survival" && lives <= 0 ? "gameOver" : "roundClear");
  }, [state]);

  // keyboard controls
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;

      if (state.screen === "quiz" || state.screen === "survival" || state.screen === "flashcards") {
        if (/^[1-6]$/.test(event.key)) {
          const feedback = answerFeedback(state, Number(event.key) - 1);
          if (feedback) applyFeedback(feedback, dispatch);
        } else if (state.screen === "flashcards") {
          if (event.key === "r" || event.key === "R") {
            dispatch({ type: "restartRound", now: Date.now() });
          } else if (event.key === "Escape") {
            dispatch({ type: "exitToLobby" });
          }
        } else if (event.key === "r" || event.key === "R") {
          dispatch({ type: "restartRound", now: Date.now() });
        } else if (event.key === "Escape") {
          dispatch({ type: "exitToLobby" });
        }
      } else if (state.screen === "summary") {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          dispatch({ type: "restartRound", now: Date.now() });
        } else if (event.key === "r" || event.key === "R") {
          dispatch({ type: "restartRound", now: Date.now() });
        } else if (event.key === "Escape") {
          dispatch({ type: "navigate", screen: "deck" });
        }
      } else if (state.screen === "study" || state.screen === "customSet") {
        if (event.key === "Escape") dispatch({ type: "navigate", screen: "deck" });
      } else if (state.screen === "deck") {
        if (event.key === "Escape") dispatch({ type: "exitToLobby" });
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [state, dispatch]);

  return (
    <>
      <TopBar state={state} dispatch={dispatch} />
      <div className={state.screen === "typer" ? "app-main app-main--wide" : "app-main"}>
        {state.screen === "lobby" && <LobbyScreen state={state} dispatch={dispatch} save={save} />}
        {state.screen === "deck" && <DeckScreen state={state} dispatch={dispatch} save={save} />}
        {state.screen === "study" && <StudyScreen state={state} dispatch={dispatch} />}
        {(state.screen === "quiz" || state.screen === "survival") && (
          <GameScreen state={state} dispatch={dispatch} />
        )}
        {state.screen === "typer" && (
          <TypeRomajiScreen
            key={`${state.deckId}:${state.includeDakuten}`}
            deckId={state.deckId}
            includeDakuten={state.includeDakuten}
            dispatch={dispatch}
          />
        )}
        {state.screen === "summary" && <SummaryScreen state={state} dispatch={dispatch} save={save} />}
        {state.screen === "packs" && <PackScreen state={state} dispatch={dispatch} save={save} />}
        {state.screen === "learn" && (
          <LearnScreen
            key={`${state.learnIds?.join("|") ?? ""}:${state.learnPrefs.sessionSize}:${state.learnPrefs.order}:${state.learnForceAll}`}
            state={state}
            dispatch={dispatch}
            save={save}
          />
        )}
        {state.screen === "customSet" && (
          <CustomSetScreen state={state} dispatch={dispatch} save={save} />
        )}
        {state.screen === "survivalSetup" && (
          <SurvivalSetupScreen state={state} dispatch={dispatch} save={save} />
        )}
        {state.screen === "flashcardSetup" && (
          <FlashcardSetupScreen state={state} dispatch={dispatch} save={save} />
        )}
        {state.screen === "flashcards" && <FlashcardScreen state={state} dispatch={dispatch} />}
      </div>
    </>
  );
}
