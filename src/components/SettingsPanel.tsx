"use client";

import type { GameSettings } from "../types";

interface SettingsPanelProps {
  open: boolean;
  onToggle: () => void;
  settings: GameSettings;
  onChange: (settings: GameSettings) => void;
}

function Choice<T extends string>({
  label,
  value,
  options,
  onSelect,
}: {
  label: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onSelect: (value: T) => void;
}) {
  return (
    <div className="setting-choice">
      <span>{label}</span>
      <div className="segmented" role="group" aria-label={label}>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            className={value === option.value ? "is-active" : ""}
            aria-pressed={value === option.value}
            onClick={() => onSelect(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function SettingsPanel({ open, onToggle, settings, onChange }: SettingsPanelProps) {
  return (
    <section className="settings-panel" aria-labelledby="settings-heading">
      <button type="button" className="settings-toggle" aria-expanded={open} aria-controls="settings-content" onClick={onToggle}>
        <span id="settings-heading">Settings</span>
        <span aria-hidden="true">{open ? "−" : "+"}</span>
      </button>
      {open && (
        <div id="settings-content" className="settings-content">
          <Choice
            label="Order"
            value={settings.order}
            options={[
              { value: "forced", label: "Forced" },
              { value: "random", label: "Random" },
            ]}
            onSelect={(order) => onChange({ ...settings, order })}
          />
          <Choice
            label="Timer"
            value={settings.timer}
            options={[
              { value: "practice", label: "Practice" },
              { value: "five", label: "5:00" },
              { value: "ten", label: "10:00" },
            ]}
            onSelect={(timer) => onChange({ ...settings, timer })}
          />
          <div className="setting-toggles">
            <button type="button" className="setting-toggle-option" aria-pressed={settings.showHints} onClick={() => onChange({ ...settings, showHints: !settings.showHints })}>
              <span className="toggle-dot" aria-hidden="true" /> Romaji hints
            </button>
            <button type="button" className="setting-toggle-option" aria-pressed={settings.reverse} onClick={() => onChange({ ...settings, reverse: !settings.reverse })}>
              <span className="toggle-dot" aria-hidden="true" /> Reverse mode
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
