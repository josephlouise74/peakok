"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from "react";
import { entriesForMode, MODE_LABELS, SCRIPT_LABELS } from "../../src/data/kana";
import { gameReducer, getResult, initialGameState } from "../../src/game/reducer";
import { bestScoreFor, defaultPersistedState, readPersistedState, scoreKey, writePersistedState } from "../../src/game/storage";
import type { GameMode, GameSettings, KanaEntry, PersistedState, ThemePreference } from "../../src/types";
import { ResultScreen } from "../../src/components/ResultScreen";
import { StartScreen } from "../../src/components/StartScreen";
import { QuizScreen } from "../../src/components/QuizScreen";
import { ThemeToggle } from "../../src/components/ThemeToggle";

const PERSISTED_DEFAULT = defaultPersistedState();
let persistedSnapshot: PersistedState = PERSISTED_DEFAULT;
let persistedRaw: string | null = null;

function getPersistedSnapshot(): PersistedState {
  if (typeof window === "undefined") return PERSISTED_DEFAULT;
  try {
    const raw = window.localStorage.getItem("hiragana-click-quiz:v1");
    if (raw === persistedRaw) return persistedSnapshot;
    persistedRaw = raw;
    persistedSnapshot = readPersistedState();
    return persistedSnapshot;
  } catch {
    return PERSISTED_DEFAULT;
  }
}

function applyTheme(theme: ThemePreference) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (theme === "system") {
    root.removeAttribute("data-theme");
    root.style.colorScheme = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  } else {
    root.setAttribute("data-theme", theme);
    root.style.colorScheme = theme;
  }
}

function subscribeToStorage(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener("hiragana-click-quiz:storage", onStoreChange);
  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener("hiragana-click-quiz:storage", onStoreChange);
  };
}

export function GameApp() {
  const persisted = useSyncExternalStore(
    subscribeToStorage,
    getPersistedSnapshot,
    () => PERSISTED_DEFAULT,
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [localSettings, setLocalSettings] = useState<GameSettings | null>(null);
  const [localTheme, setLocalTheme] = useState<ThemePreference | null>(null);
  const [retryEntries, setRetryEntries] = useState<KanaEntry[] | null>(null);
  const [state, dispatch] = useReducer(gameReducer, undefined, initialGameState);
  const savedScoreKey = useRef<string | null>(null);

  const settings = localSettings ?? persisted.settings;
  const theme = localTheme ?? persisted.theme;

  useEffect(() => {
    applyTheme(theme);
    writePersistedState({ ...persisted, settings, theme });
  }, [persisted, settings, theme]);

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => { if (theme === "system") applyTheme("system"); };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [theme]);

  useEffect(() => {
    if (state.phase !== "playing") return;
    const interval = window.setInterval(() => dispatch({ type: "tick", now: Date.now() }), 250);
    return () => window.clearInterval(interval);
  }, [state.phase]);

  const result = useMemo(() => getResult(state), [state]);

  useEffect(() => {
    if (!result || !state.settings || state.settings.timer === "practice" || savedScoreKey.current === scoreKey(state.settings)) return;
    savedScoreKey.current = scoreKey(state.settings);
    const current = readPersistedState();
    const existing = bestScoreFor(state.settings, current.bestScores);
    if (existing && existing.correct >= result.correct) return;
    const nextScore = {
      correct: result.correct,
      total: result.total,
      percentage: result.percentage,
      elapsedMs: result.elapsedMs,
      updatedAt: Date.now(),
    };
    const bestScores = { ...current.bestScores, [scoreKey(state.settings)]: nextScore };
    writePersistedState({ ...current, bestScores, settings, theme });
  }, [result, settings, state.settings, theme]);

  const startGame = useCallback((entriesOverride?: KanaEntry[]) => {
    const entries = entriesOverride ?? entriesForMode(settings.mode, settings.script);
    savedScoreKey.current = null;
    dispatch({
      type: "start",
      settings,
      entries,
      randomIndex: () => {
        if (typeof crypto !== "undefined" && "getRandomValues" in crypto) {
          const values = new Uint32Array(1);
          crypto.getRandomValues(values);
          return values[0] / 0x100000000;
        }
        return Math.random();
      },
    });
  }, [settings]);

  const changeMode = useCallback((mode: GameMode) => {
    setLocalSettings((current) => ({ ...(current ?? persisted.settings), mode }));
    setRetryEntries(null);
  }, [persisted.settings]);

  const updateSettings = useCallback((next: GameSettings) => {
    setLocalSettings(next);
    setRetryEntries(null);
  }, []);

  const changeTheme = useCallback((nextTheme: ThemePreference) => {
    setLocalTheme(nextTheme);
    applyTheme(nextTheme);
  }, []);

  if (state.phase === "finished" && result) {
    return (
      <ResultScreen
        result={result}
        settingsMode={`${MODE_LABELS[state.settings?.mode ?? settings.mode]} · ${SCRIPT_LABELS[state.settings?.script ?? settings.script]}`}
        onReplay={() => startGame()}
        onRetryMissed={() => {
          const missed = result.missed;
          setRetryEntries(missed);
          dispatch({ type: "reset" });
          window.setTimeout(() => startGame(missed), 0);
        }}
        onChangeMode={() => {
          dispatch({ type: "reset" });
          setRetryEntries(null);
        }}
      />
    );
  }

  if (state.phase === "playing") {
    return (
      <QuizScreen
        state={state}
        dispatch={dispatch}
        onExit={() => {
          dispatch({ type: "reset" });
          setRetryEntries(null);
        }}
      />
    );
  }

  return (
    <div className="app-shell">
      <StartScreen
        settings={settings}
        bestScores={persisted.bestScores}
        theme={theme}
        settingsOpen={settingsOpen}
        onSettingsOpenChange={setSettingsOpen}
        onSettingsChange={updateSettings}
        onModeChange={changeMode}
        onThemeChange={changeTheme}
        onPlay={() => startGame(retryEntries ?? undefined)}
      />
      <footer className="app-footer">
        <ThemeToggle theme={theme} onChange={changeTheme} />
      </footer>
    </div>
  );
}
