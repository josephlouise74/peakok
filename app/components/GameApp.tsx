"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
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
import { JlptN5Screen } from "../../src/components/JlptN5Screen";
import { ProgressScreen } from "../../src/components/ProgressScreen";
import { HistoryScreen } from "../../src/components/HistoryScreen";
import { SessionDetailScreen } from "../../src/components/SessionDetailScreen";
import { MistakesScreen } from "../../src/components/MistakesScreen";
import { AccountScreen } from "../../src/components/AccountScreen";
import {
  MultiplayerScreen,
  type MpAnswerRecord,
} from "../../src/components/multiplayer/MultiplayerScreen";
import { MpHistoryScreen } from "../../src/components/multiplayer/MpHistoryScreen";
import { MpStatsScreen } from "../../src/components/multiplayer/MpStatsScreen";
import { MpMistakesScreen } from "../../src/components/multiplayer/MpMistakesScreen";
import { MpPracticeDoneScreen } from "../../src/components/multiplayer/MpPracticeDoneScreen";
import { AuthModal } from "../../src/components/AuthModal";
import { TopBar } from "../../src/components/TopBar";
import { AdminDashboard } from "../../src/components/admin/AdminDashboard";
import { AdminUserProfile } from "../../src/components/admin/AdminUserProfile";
import { AdminSessionDetail } from "../../src/components/admin/AdminSessionDetail";
import { useIsAdmin } from "../../src/components/useAdminStatus";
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
import {
  appendSession,
  buildRoundSession,
  loadHistory,
  mergeCloudSessions,
  readHistoryKey,
} from "../../src/game/history";
import { runSync } from "../../src/game/historySync";
import { saveSyncMeta, type SyncStatus } from "../../src/game/syncStatus";
import { GUEST_HISTORY_KEY, GUEST_SAVE_KEY, getOwnerId, setOwnerId } from "../../src/game/owner";
import { mergeSaveData } from "../../src/game/saveMerge";
import { appReducer, initialAppState } from "../../src/game/reducer";
import { recordKanaAnswer, recordKanjiAnswer } from "../../src/game/mastery";
import { withReviewRecord } from "../../src/game/srs";
import { defaultSave, loadSave, sanitizeSaveData, writeSave } from "../../src/game/save";
import { useAuthUser } from "../../src/components/useAuthUser";
import { playSfx, setSfxMuted } from "../../src/game/sfx";
import { applyTheme } from "../../src/game/theme";
import type { DeckId, SaveData } from "../../src/types";

function quizTotal(deckId: DeckId): number {
  return getDeckEntries(deckId).filter((entry) => !("quiz" in entry) || entry.quiz).length;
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
  const historyProcessed = useRef(0);
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  // multiplayer invite deep link: ?room=CODE opens the multiplayer screen;
  // MultiplayerScreen itself previews/joins from there
  const inviteHandled = useRef(false);
  useEffect(() => {
    if (inviteHandled.current || !hydrated) return;
    const code = new URLSearchParams(window.location.search).get("room");
    if (!code || !/^[A-Za-z2-9]{8}$/i.test(code)) return;
    inviteHandled.current = true;
    baseDispatch({ type: "navigate", screen: "multiplayer" });
  }, [hydrated]);

  // auth + cloud sync — single authoritative source via useAuthUser
  const {
    user,
    client: supabaseClient,
    configured: authConfigured,
    loading: authLoading,
  } = useAuthUser();
  const [guestDismissed, setGuestDismissed] = useState(false);
  const [syncInfo, setSyncInfo] = useState<SyncStatus>({
    state: "idle",
    lastSyncAt: null,
    pending: 0,
  });
  const authModalOpen = !authLoading && !user && !guestDismissed;
  // UI hint only — the admin-api Edge Function re-verifies on every request
  const isAdmin = useIsAdmin(user, supabaseClient);
  const authRef = useRef({ user, supabaseClient });
  useEffect(() => {
    authRef.current = { user, supabaseClient };
  }, [user, supabaseClient]);
  const lastUserId = useRef<string | null | undefined>(undefined);
  const syncTimer = useRef<number | null>(null);
  const syncing = useRef(false);

  // apply a sync-merged save only if the account that started the sync is
  // still the active one — prevents account A's data landing under account B
  const applySyncedSave = useCallback(
    (expectedUid: string) => (merged: SaveData) => {
      if (authRef.current.user?.id === expectedUid) setSave(merged);
    },
    [],
  );

  // runSync is best-effort and resolves even when the project is paused —
  // "synced" is only claimed when a completed pass leaves zero pending uploads
  const runSyncTracked = useCallback(
    (client: SupabaseClient, uid: string, save?: SaveData) => {
      setSyncInfo((s) => ({ ...s, state: "syncing" }));
      return runSync(client, uid, save ?? loadSave(), applySyncedSave(uid))
        .then(() => {
          const pending = loadHistory().filter((s) => s.syncedAt === null).length;
          const lastSyncAt = Date.now();
          saveSyncMeta(uid, lastSyncAt);
          setSyncInfo({ state: pending > 0 ? "pending" : "synced", lastSyncAt, pending });
        })
        .catch(() => setSyncInfo((s) => ({ ...s, state: "error" })));
    },
    [applySyncedSave],
  );

  const scheduleCloudSync = useCallback(() => {
    const { user: u, supabaseClient: client } = authRef.current;
    if (!u || !client || syncing.current) return;
    if (syncTimer.current !== null) window.clearTimeout(syncTimer.current);
    syncTimer.current = window.setTimeout(() => {
      syncTimer.current = null;
      // the active account may have changed while the debounce was pending
      if (authRef.current.user?.id !== u.id) return;
      syncing.current = true;
      void runSyncTracked(client, u.id).finally(() => {
        syncing.current = false;
      });
    }, 1500);
  }, [runSyncTracked]);

  // auth transitions: guest ↔ account store switch + migration + initial sync
  useEffect(() => {
    if (authLoading) return;
    const uid = user?.id ?? null;
    if (lastUserId.current === uid) return;
    lastUserId.current = uid;

    // deferred so store switching + setSave don't run synchronously in the
    // effect body (react-hooks/set-state-in-effect)
    const id = window.setTimeout(() => {
      const previousOwner = getOwnerId();
      if (uid) {
        if (previousOwner === uid) {
          // same account returning — resume normal sync
          if (supabaseClient) {
            void runSyncTracked(supabaseClient, uid);
          }
        } else {
          // account-scoped stores become the live stores for this uid
          setOwnerId(uid);
          if (previousOwner === null) {
            // FIRST sign-in on this device: import guest data once
            // (guest keys themselves are never touched)
            let guestSave: SaveData | null = null;
            try {
              const raw = window.localStorage.getItem(GUEST_SAVE_KEY);
              if (raw) guestSave = sanitizeSaveData(JSON.parse(raw));
            } catch {
              guestSave = null;
            }
            const guestSessions = readHistoryKey(GUEST_HISTORY_KEY);
            const accountSave = loadSave();
            const mergedSave = guestSave ? mergeSaveData(accountSave, guestSave, "a") : accountSave;
            mergeCloudSessions(guestSessions);
            setSave(mergedSave);
            writeSave(mergedSave);
            if (supabaseClient) {
              void runSyncTracked(supabaseClient, uid, mergedSave);
            }
          } else {
            // DIFFERENT account on the same device (Decision G owner guard):
            // switch to that account's stores — never auto-import guest data;
            // it stays preserved in the guest keys for an explicit choice.
            const accountSave = loadSave();
            setSave(accountSave);
            if (supabaseClient) {
              void runSyncTracked(supabaseClient, uid, accountSave);
            }
          }
        }
      } else {
        // signed out → guest stores become live again; account data untouched
        if (previousOwner) {
          setOwnerId(null);
          setSave(loadSave());
        }
        // a sign-out (or first guest resolution) may resurface the auth prompt
        setGuestDismissed(false);
      }
    }, 0);
    return () => window.clearTimeout(id);
  }, [user?.id, authLoading, supabaseClient, applySyncedSave, runSyncTracked]);

  // retry pending uploads when connectivity returns
  useEffect(() => {
    const onOnline = () => scheduleCloudSync();
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [scheduleCloudSync]);

  // record an abandoned round before exitToLobby/restartRound destroys it
  const recordAbandonedIfActive = useCallback(() => {
    const current = stateRef.current;
    if (
      (current.mode === "speedrun" ||
        current.mode === "survival" ||
        current.mode === "flashcards") &&
      current.roundStartedAt !== null &&
      !current.roundEnded &&
      current.questions.length > 0
    ) {
      const record = buildRoundSession(current, {
        status: "abandoned",
        endReason: "explicit_exit",
      });
      if (record) {
        appendSession(record);
        scheduleCloudSync();
      }
    }
  }, [scheduleCloudSync]);

  const handleTyperSession = useCallback(
    (record: Parameters<typeof appendSession>[0]) => {
      appendSession(record);
      scheduleCloudSync();
    },
    [scheduleCloudSync],
  );

  // wrapped dispatch keeps prefs mirrored into the save blob at the source
  const dispatch = useCallback(
    (action: Parameters<typeof baseDispatch>[0]) => {
      if (
        (action.type === "exitToLobby" || action.type === "restartRound") &&
        stateRef.current.roundStartedAt !== null &&
        !stateRef.current.roundEnded
      ) {
        recordAbandonedIfActive();
      }
      baseDispatch(action);
      if (action.type === "toggleSound") {
        setSave((prev) => ({ ...prev, prefs: { ...prev.prefs, sound: !prev.prefs.sound } }));
      } else if (action.type === "setTheme") {
        setSave((prev) => ({ ...prev, prefs: { ...prev.prefs, theme: action.theme } }));
      } else if (action.type === "setKanaTypes") {
        setSave((prev) => ({ ...prev, kanaTypes: [...action.types] }));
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
          customSets: upsertCustomSet(
            prev.customSets,
            action.name,
            prev.customSelection,
            action.now,
          ),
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
        // kanji recall sessions (Type the Kanji, Reading Practice) feed the
        // same progress stores as graded rounds: per-kind mastery,
        // seen-correct on success, and — only when the caller supplies an
        // explicit SRS objective — the Leitner schedule. Guided exposure
        // (LearnScreen self-grading) omits `objective` so it updates mastery
        // without pretending a specific recall skill was assessed.
        const now = Date.now();
        setSave((prev) => {
          const kanjiSeen = prev.seenCorrect["kanji-n5"] ?? [];
          const seenCorrect =
            action.correct && !kanjiSeen.includes(action.itemId)
              ? { ...prev.seenCorrect, "kanji-n5": [...kanjiSeen, action.itemId] }
              : prev.seenCorrect;
          const mastery =
            seenCorrect === prev.seenCorrect
              ? prev.mastery
              : {
                  ...prev.mastery,
                  "kanji-n5": Math.round(
                    ((seenCorrect["kanji-n5"]?.length ?? 0) / quizTotal("kanji-n5")) * 100,
                  ),
                };
          return {
            ...prev,
            seenCorrect,
            mastery,
            kanjiMastery: {
              ...prev.kanjiMastery,
              [action.itemId]: recordKanjiAnswer(
                prev.kanjiMastery[action.itemId],
                action.kind,
                action.correct,
                now,
              ),
            },
            reviewSchedule: action.objective
              ? withReviewRecord(
                  prev.reviewSchedule,
                  "kanji-n5",
                  action.itemId,
                  action.objective,
                  action.correct,
                  now,
                )
              : prev.reviewSchedule,
          };
        });
      } else if (action.type === "timeout") {
        playSfx("wrong");
        navigator.vibrate?.([40, 60, 40]);
      }
    },
    [baseDispatch, recordAbandonedIfActive],
  );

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
    if (
      state.screen !== "quiz" &&
      state.screen !== "survival" &&
      state.screen !== "flashcards" &&
      state.screen !== "mpPractice"
    )
      return;
    const id = window.setInterval(() => dispatch({ type: "tick", now: Date.now() }), 250);
    return () => window.clearInterval(id);
  }, [state.screen, dispatch]);

  // mastery: mark items answered correctly at least once; kanji/kana get
  // per-item level tracking. Flashcard answers carry originDeckId so mixed
  // sessions credit the deck each card actually belongs to. Flashcard grades
  // also feed the Leitner review schedule (SaveData.reviewSchedule).
  useEffect(() => {
    const fresh = state.answers.slice(answersSeen.current);
    answersSeen.current = state.answers.length;
    if (fresh.length === 0) return;
    const isFlashcardRound = state.mode === "flashcards";
    setSave((prev) => {
      const seenCorrect = { ...prev.seenCorrect };
      const mastery = { ...prev.mastery };
      const kanjiMastery = { ...prev.kanjiMastery };
      const kanaMastery = { ...prev.kanaMastery };
      const vocabMastery = { ...prev.vocabMastery };
      let reviewSchedule = isFlashcardRound ? { ...prev.reviewSchedule } : prev.reviewSchedule;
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
        if (isFlashcardRound) {
          for (const answer of records) {
            // per-objective SRS key; withReviewRecord migrates legacy
            // `${deckId}:${itemId}` records into the first objective slot
            reviewSchedule = withReviewRecord(
              reviewSchedule,
              deckId,
              answer.itemId,
              answer.objective,
              answer.isCorrect,
              now,
            );
          }
        }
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
      return { ...prev, seenCorrect, mastery, kanjiMastery, kanaMastery, vocabMastery, reviewSchedule };
    });
  }, [state.answers, state.deckId, state.mode]);

  // multiplayer match answers credit solo seen/mastery progress once per match
  const handleMpAnswers = useCallback((deckId: string, records: MpAnswerRecord[]) => {
    const key = deckId as DeckId;
    setSave((prev) => {
      const seenCorrect = { ...prev.seenCorrect };
      const mastery = { ...prev.mastery };
      const kanjiMastery = { ...prev.kanjiMastery };
      const kanaMastery = { ...prev.kanaMastery };
      const vocabMastery = { ...prev.vocabMastery };
      const seen = [...(seenCorrect[key] ?? [])];
      let seenChanged = false;
      for (const record of records) {
        if (record.isCorrect && !seen.includes(record.itemId)) {
          seen.push(record.itemId);
          seenChanged = true;
        }
      }
      if (seenChanged) {
        seenCorrect[key] = seen;
        const total = quizTotal(key);
        mastery[key] = total > 0 ? Math.round((seen.length / total) * 100) : 0;
      }
      const now = Date.now();
      if (key === "kanji-n5") {
        for (const record of records) {
          kanjiMastery[record.itemId] = recordKanjiAnswer(
            kanjiMastery[record.itemId],
            record.kind ?? "meaning",
            record.isCorrect,
            now,
          );
        }
      } else if (key === "vocab-opposites") {
        for (const record of records) {
          vocabMastery[record.itemId] = recordKanaAnswer(
            vocabMastery[record.itemId],
            record.isCorrect,
            now,
          );
        }
      } else {
        for (const record of records) {
          kanaMastery[record.itemId] = recordKanaAnswer(
            kanaMastery[record.itemId],
            record.isCorrect,
            now,
          );
        }
      }
      return { ...prev, seenCorrect, mastery, kanjiMastery, kanaMastery, vocabMastery };
    });
  }, []);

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

  // completed round → local game history, once per roundId (same guard
  // pattern as the bests/stats effect above)
  useEffect(() => {
    if (
      state.screen !== "summary" ||
      !state.roundEnded ||
      (state.mode !== "speedrun" && state.mode !== "survival" && state.mode !== "flashcards") ||
      historyProcessed.current === state.roundId
    ) {
      return;
    }
    historyProcessed.current = state.roundId;
    const record = buildRoundSession(state, { status: "completed" });
    if (record) {
      appendSession(record);
      scheduleCloudSync();
    }
  }, [state, scheduleCloudSync]);

  // keyboard controls
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (authModalOpen) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;

      if (
        state.screen === "quiz" ||
        state.screen === "survival" ||
        state.screen === "flashcards" ||
        state.screen === "mpPractice"
      ) {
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
      } else if (state.screen === "jlptN5") {
        if (event.key === "Escape") {
          event.preventDefault();
          dispatch({ type: "exitToLobby" });
        }
      } else if (state.screen === "mpPracticeDone") {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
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
      } else if (
        state.screen === "progress" ||
        state.screen === "history" ||
        state.screen === "session" ||
        state.screen === "mistakes" ||
        state.screen === "account" ||
        state.screen === "multiplayer" ||
        state.screen === "mpHistory" ||
        state.screen === "mpStats" ||
        state.screen === "mpMistakes" ||
        state.screen === "admin" ||
        state.screen === "adminUser" ||
        state.screen === "adminSession"
      ) {
        if (event.key === "Escape") {
          dispatch(
            state.screen === "progress" ||
              state.screen === "account" ||
              state.screen === "multiplayer" ||
              state.screen === "admin"
              ? { type: "exitToLobby" }
              : state.screen === "session" || state.screen === "mpHistory"
                ? { type: "navigate", screen: "history" }
                : state.screen === "mpStats" || state.screen === "mpMistakes"
                  ? { type: "navigate", screen: "progress" }
                  : state.screen === "adminUser"
                    ? { type: "navigate", screen: "admin" }
                    : state.screen === "adminSession"
                      ? {
                          type: "navigate",
                          screen: state.adminUserId ? "adminUser" : "admin",
                        }
                      : { type: "navigate", screen: "progress" },
          );
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [state, dispatch, authModalOpen]);

  return (
    <>
      {authLoading ? (
        <div className="auth-loading" role="status" aria-label="Checking sign-in">
          <div className="auth-loading__inner">
            <span className="auth-loading__glyph font-kana" aria-hidden="true">
              あ
            </span>
            <span className="auth-loading__label">Osup Nihongo</span>
          </div>
        </div>
      ) : (
        <>
          <TopBar state={state} dispatch={dispatch} isAdmin={isAdmin === true} />
          <div className={state.screen === "typer" ? "app-main app-main--wide" : "app-main"}>
            {state.screen === "lobby" && (
              <LobbyScreen state={state} dispatch={dispatch} save={save} />
            )}
            {state.screen === "deck" && (
              <DeckScreen state={state} dispatch={dispatch} save={save} />
            )}
            {state.screen === "study" && <StudyScreen state={state} dispatch={dispatch} />}
            {(state.screen === "quiz" ||
              state.screen === "survival" ||
              state.screen === "mpPractice") && <GameScreen state={state} dispatch={dispatch} />}
            {state.screen === "mpPracticeDone" && (
              <MpPracticeDoneScreen state={state} dispatch={dispatch} />
            )}
            {state.screen === "typer" && (
              <TypeRomajiScreen
                key={`${state.deckId}:${state.kanaTypes.join(",")}`}
                deckId={state.deckId}
                kanaTypes={state.kanaTypes}
                dispatch={dispatch}
                onSession={handleTyperSession}
              />
            )}
            {state.screen === "summary" && (
              <SummaryScreen state={state} dispatch={dispatch} save={save} />
            )}
            {state.screen === "packs" && (
              <PackScreen state={state} dispatch={dispatch} save={save} />
            )}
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
            {state.screen === "jlptN5" && (
              <JlptN5Screen state={state} dispatch={dispatch} save={save} />
            )}
            {state.screen === "progress" && (
              <ProgressScreen state={state} dispatch={dispatch} save={save} />
            )}
            {state.screen === "history" && <HistoryScreen state={state} dispatch={dispatch} />}
            {state.screen === "session" && (
              <SessionDetailScreen state={state} dispatch={dispatch} />
            )}
            {state.screen === "mistakes" && <MistakesScreen state={state} dispatch={dispatch} />}
            {state.screen === "multiplayer" && (
              <MultiplayerScreen
                dispatch={dispatch}
                auth={{
                  user,
                  client: supabaseClient,
                  configured: authConfigured,
                  loading: authLoading,
                }}
                onMpAnswers={handleMpAnswers}
              />
            )}
            {state.screen === "mpHistory" && (
              <MpHistoryScreen
                dispatch={dispatch}
                auth={{
                  user,
                  client: supabaseClient,
                  configured: authConfigured,
                  loading: authLoading,
                }}
              />
            )}
            {state.screen === "mpStats" && (
              <MpStatsScreen
                dispatch={dispatch}
                auth={{
                  user,
                  client: supabaseClient,
                  configured: authConfigured,
                  loading: authLoading,
                }}
              />
            )}
            {state.screen === "mpMistakes" && (
              <MpMistakesScreen
                dispatch={dispatch}
                auth={{
                  user,
                  client: supabaseClient,
                  configured: authConfigured,
                  loading: authLoading,
                }}
              />
            )}
            {state.screen === "account" && (
              <AccountScreen
                state={state}
                dispatch={dispatch}
                save={save}
                auth={{ user, configured: authConfigured, loading: authLoading }}
                isAdmin={isAdmin === true}
                sync={user ? syncInfo : null}
                onRetrySync={
                  user && supabaseClient
                    ? () => void runSyncTracked(supabaseClient, user.id)
                    : undefined
                }
              />
            )}
            {state.screen === "admin" && supabaseClient && isAdmin === true && (
              <AdminDashboard dispatch={dispatch} client={supabaseClient} />
            )}
            {state.screen === "adminUser" && supabaseClient && isAdmin === true && (
              <AdminUserProfile
                key={state.adminUserId}
                state={state}
                dispatch={dispatch}
                client={supabaseClient}
              />
            )}
            {state.screen === "adminSession" && supabaseClient && isAdmin === true && (
              <AdminSessionDetail
                key={`${state.adminUserId}:${state.adminSessionId}`}
                state={state}
                dispatch={dispatch}
                client={supabaseClient}
              />
            )}
            {(state.screen === "admin" ||
              state.screen === "adminUser" ||
              state.screen === "adminSession") &&
              (isAdmin !== true || !supabaseClient) && (
                <main className="screen admin-screen">
                  <section className="lobby-hero">
                    <p className="eyebrow">Administration</p>
                    <h1>Not available</h1>
                    <p className="lede">
                      {isAdmin === null
                        ? "Checking administrator access…"
                        : "Administrator access is required for this area."}
                    </p>
                  </section>
                  <button
                    type="button"
                    className="btn-secondary tactile"
                    onClick={() => dispatch({ type: "exitToLobby" })}
                  >
                    Back to lobby
                  </button>
                </main>
              )}
          </div>
        </>
      )}
      <AuthModal
        open={authModalOpen}
        configured={authConfigured}
        onDismiss={() => setGuestDismissed(true)}
      />
    </>
  );
}
