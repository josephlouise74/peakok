"use client";

import { entriesForMode, MODE_LABELS, SCRIPT_LABELS } from "../data/kana";
import { bestScoresByMode } from "../game/selectors";
import type { BestScore, GameMode, GameSettings, ScriptChoice, ThemePreference } from "../types";
import { SettingsPanel } from "./SettingsPanel";
import { ThemeToggle } from "./ThemeToggle";

interface StartScreenProps {
  settings: GameSettings;
  bestScores: Partial<Record<string, BestScore>>;
  theme: ThemePreference;
  settingsOpen: boolean;
  onSettingsOpenChange: (open: boolean) => void;
  onSettingsChange: (settings: GameSettings) => void;
  onModeChange: (mode: GameMode) => void;
  onThemeChange: (theme: ThemePreference) => void;
  onPlay: () => void;
}

const SCRIPT_OPTIONS: Array<{ value: ScriptChoice; label: string }> = [
  { value: "hiragana", label: "Hiragana" },
  { value: "katakana", label: "Katakana" },
  { value: "both", label: "Both" },
];

export function StartScreen({
  settings,
  bestScores,
  theme,
  settingsOpen,
  onSettingsOpenChange,
  onSettingsChange,
  onModeChange,
  onThemeChange,
  onPlay,
}: StartScreenProps) {
  const scores = bestScoresByMode(bestScores, settings.script);
  return (
    <main className="start-screen">
      <header className="start-header">
        <div>
          <p className="eyebrow">Japanese reading practice</p>
          <h1>Hiragana Click Quiz</h1>
          <p className="lede">Match each prompt to its tile. Learn the shapes through repetition.</p>
        </div>
        <ThemeToggle theme={theme} onChange={onThemeChange} />
      </header>

      <section className="script-picker" aria-label="Choose a script">
        <div className="segmented" role="group" aria-label="Script">
          {SCRIPT_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              className={settings.script === option.value ? "is-active" : ""}
              aria-pressed={settings.script === option.value}
              onClick={() => onSettingsChange({ ...settings, script: option.value })}
            >
              {option.label}
            </button>
          ))}
        </div>
      </section>

      <section className="mode-picker" aria-label="Choose a quiz mode">
        {(Object.keys(MODE_LABELS) as GameMode[]).map((mode) => {
          const best = scores[mode];
          const count = entriesForMode(mode, settings.script).length;
          return (
            <button
              key={mode}
              type="button"
              className={`mode-card ${settings.mode === mode ? "is-selected" : ""}`}
              aria-pressed={settings.mode === mode}
              onClick={() => onModeChange(mode)}
            >
              <span className="mode-name">{MODE_LABELS[mode]}</span>
              <span className="mode-count">{count} kana</span>
              <span className="mode-best">
                {best ? `Best ${best.correct}/${best.total}` : "No timed best yet"}
              </span>
            </button>
          );
        })}
      </section>

      <SettingsPanel
        open={settingsOpen}
        onToggle={() => onSettingsOpenChange(!settingsOpen)}
        settings={settings}
        onChange={onSettingsChange}
      />

      <div className="start-actions">
        <button type="button" className="play-button" onClick={onPlay}>
          Play {MODE_LABELS[settings.mode]} · {SCRIPT_LABELS[settings.script]}
        </button>
        <p className="practice-note">Practice runs count up and never affect best scores.</p>
      </div>
    </main>
  );
}
