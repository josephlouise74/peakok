import type { BestScore, GameSettings, PersistedState, ThemePreference } from "../types";

export const STORAGE_KEY = "hiragana-click-quiz:v1";

export const DEFAULT_SETTINGS: GameSettings = {
  mode: "basic",
  script: "hiragana",
  order: "forced",
  timer: "ten",
  showHints: false,
  reverse: false,
};

export function defaultPersistedState(): PersistedState {
  return {
    version: 1,
    settings: DEFAULT_SETTINGS,
    bestScores: {},
    theme: "system",
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function oneOf<T extends string>(value: unknown, options: readonly T[], fallback: T): T {
  return typeof value === "string" && options.includes(value as T) ? value as T : fallback;
}

function validSettings(value: unknown): GameSettings {
  const input = isRecord(value) ? value : {};
  return {
    mode: oneOf(input.mode, ["basic", "dakuten", "combos", "all"] as const, DEFAULT_SETTINGS.mode),
    script: oneOf(input.script, ["hiragana", "katakana", "both"] as const, DEFAULT_SETTINGS.script),
    order: oneOf(input.order, ["forced", "random"] as const, DEFAULT_SETTINGS.order),
    timer: oneOf(input.timer, ["practice", "five", "ten"] as const, DEFAULT_SETTINGS.timer),
    showHints: typeof input.showHints === "boolean" ? input.showHints : DEFAULT_SETTINGS.showHints,
    reverse: typeof input.reverse === "boolean" ? input.reverse : DEFAULT_SETTINGS.reverse,
  };
}

function validBestScores(value: unknown): Partial<Record<string, BestScore>> {
  if (!isRecord(value)) return {};
  const result: Partial<Record<string, BestScore>> = {};
  for (const [key, raw] of Object.entries(value)) {
    if (!isRecord(raw)) continue;
    const correct = typeof raw.correct === "number" && Number.isFinite(raw.correct) ? Math.max(0, Math.floor(raw.correct)) : 0;
    const total = typeof raw.total === "number" && Number.isFinite(raw.total) ? Math.max(0, Math.floor(raw.total)) : 0;
    const percentage = typeof raw.percentage === "number" && Number.isFinite(raw.percentage) ? Math.max(0, Math.min(100, Math.round(raw.percentage))) : 0;
    const elapsedMs = typeof raw.elapsedMs === "number" && Number.isFinite(raw.elapsedMs) ? Math.max(0, Math.floor(raw.elapsedMs)) : 0;
    const updatedAt = typeof raw.updatedAt === "number" && Number.isFinite(raw.updatedAt) ? Math.floor(raw.updatedAt) : 0;
    if (total > 0) result[key] = { correct, total, percentage, elapsedMs, updatedAt };
  }
  return result;
}

export function parsePersistedState(raw: string | null): PersistedState {
  if (!raw) return defaultPersistedState();
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || parsed.version !== 1) return defaultPersistedState();
    return {
      version: 1,
      settings: validSettings(parsed.settings),
      bestScores: validBestScores(parsed.bestScores),
      theme: oneOf<ThemePreference>(parsed.theme, ["system", "light", "dark"] as const, "system"),
    };
  } catch {
    return defaultPersistedState();
  }
}

export function readPersistedState(): PersistedState {
  if (typeof window === "undefined") return defaultPersistedState();
  try {
    return parsePersistedState(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return defaultPersistedState();
  }
}

export function writePersistedState(state: PersistedState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    window.dispatchEvent(new Event("hiragana-click-quiz:storage"));
  } catch {
    // The game remains fully playable when storage is unavailable.
  }
}

export function scoreKey(settings: GameSettings): string {
  return [settings.mode, settings.script, settings.order, settings.timer, settings.reverse ? "reverse" : "forward", settings.showHints ? "hints" : "plain"].join(":");
}

export function bestScoreFor(settings: GameSettings, scores: Partial<Record<string, BestScore>>): BestScore | null {
  return scores[scoreKey(settings)] ?? null;
}
