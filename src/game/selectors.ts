import { entriesForMode, entryKey, KANA_ENTRIES, MODE_LABELS } from "../data/kana";
import { bestScoreFor, scoreKey } from "./storage";
import type { BestScore, GameMode, GameSettings, GameState, KanaEntry, ScriptChoice, TileState } from "../types";
import { getResult } from "./reducer";

export function currentEntry(state: GameState): KanaEntry | null {
  return state.sequence[state.currentIndex] ?? null;
}

export function tileStates(state: GameState): TileState[] {
  const sequenceKeys = new Set(state.sequence.map(entryKey));
  const promptKey = currentEntry(state) ? entryKey(currentEntry(state) as KanaEntry) : null;
  return KANA_ENTRIES
    .filter((entry) => sequenceKeys.has(entryKey(entry)))
    .map((entry) => {
      const key = entryKey(entry);
      const wrongForPrompt = promptKey ? state.wrongAttempts[promptKey] ?? [] : [];
      let status: TileState["status"] = "idle";
      if (state.answered[key]) status = "correct";
      else if (state.phase === "finished" && state.finishReason !== "completed") status = "revealed";
      else if (wrongForPrompt.includes(key)) status = "wrong";
      return {
        key,
        entry,
        status,
        disabled: state.phase !== "playing" || state.answered[key] || wrongForPrompt.includes(key),
      };
    });
}

export function canFinish(state: GameState): boolean {
  return state.phase === "playing" && state.pendingFinish;
}

export function bestScoresByMode(
  scores: Partial<Record<string, BestScore>>,
  script: ScriptChoice,
): Record<GameMode, BestScore | null> {
  const modes = Object.keys(MODE_LABELS) as GameMode[];
  return modes.reduce((result, mode) => {
    const prefix = `${mode}:${script}:`;
    const candidates = Object.entries(scores)
      .filter(([key, score]) => key.startsWith(prefix) && score !== undefined)
      .map(([, score]) => score as BestScore);
    result[mode] = candidates.reduce<BestScore | null>((best, score) => (
      !best || score.correct > best.correct || (score.correct === best.correct && score.elapsedMs < best.elapsedMs) ? score : best
    ), null);
    return result;
  }, {} as Record<GameMode, BestScore | null>);
}

export function settingsForMode(settings: GameSettings, mode: GameMode): GameSettings {
  return { ...settings, mode };
}

export function modeEntries(mode: GameMode, script: ScriptChoice): readonly KanaEntry[] {
  return entriesForMode(mode, script);
}

export function resultForState(state: GameState) {
  return getResult(state);
}

export function scoreKeyForDisplay(settings: GameSettings): string {
  return scoreKey(settings);
}

export function bestForCurrent(settings: GameSettings, scores: Partial<Record<string, BestScore>>): BestScore | null {
  return bestScoreFor(settings, scores);
}
