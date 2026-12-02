"use client";

import { Moon, Sun } from "lucide-react";
import type { ThemePreference } from "../types";

interface ThemeToggleProps {
  theme: ThemePreference;
  onChange: (theme: ThemePreference) => void;
}

export function ThemeToggle({ theme, onChange }: ThemeToggleProps) {
  const next = theme === "dark" ? "light" : theme === "light" ? "system" : "dark";
  const label = theme === "system" ? "System theme" : theme === "dark" ? "Dark theme" : "Light theme";

  return (
    <button
      type="button"
      className="theme-toggle"
      aria-label={`Theme: ${label}. Activate for ${next} theme.`}
      title={label}
      onClick={() => onChange(next)}
    >
      {theme === "dark" ? <Moon size={18} aria-hidden="true" /> : <Sun size={18} aria-hidden="true" />}
      <span>{label}</span>
    </button>
  );
}
