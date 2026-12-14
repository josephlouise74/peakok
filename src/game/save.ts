import { DEFAULT_PACK_SIZE } from "../data/packs";
import { sanitizeCustomSets, sanitizeKanjiIds } from "../data/customSets";
import { currentSaveKey } from "./owner";
import type { DeckId, KanaItemMastery, LearnPrefs, PackSize, SaveData, ThemePref } from "../types";

export const SAVE_KEY = "pekok-save-v1";

const DECK_IDS: readonly DeckId[] = ["hiragana", "katakana", "kanji-n5", "vocab-opposites"];

export function defaultSave(): SaveData {
  return {
    prefs: { theme: "system", sound: true },
    mastery: { hiragana: 0, katakana: 0, "kanji-n5": 0, "vocab-opposites": 0 },
    bests: {},
    stats: {},
    seenCorrect: { hiragana: [], katakana: [], "kanji-n5": [], "vocab-opposites": [] },
    kanjiMastery: {},
    survivalPrefs: {
      pool: "currentPack",
      customFrom: 1,
      customTo: 10,
      ramp: true,
      questionType: "mixed",
      lives: 3,
      choices: 4,
      timer: "off",
    },
    packSize: DEFAULT_PACK_SIZE,
    customSets: [],
    customSelection: [],
    learnPrefs: { sessionSize: "all", order: "inOrder" },
    kanaMastery: {},
    vocabMastery: {},
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function mergeSave(raw: unknown): SaveData {
  const base = defaultSave();
  if (!isRecord(raw)) return base;

  const prefs = isRecord(raw.prefs) ? raw.prefs : {};
  const theme: ThemePref =
    prefs.theme === "light" || prefs.theme === "dark" || prefs.theme === "system"
      ? prefs.theme
      : base.prefs.theme;

  const mastery = { ...base.mastery };
  if (isRecord(raw.mastery)) {
    for (const id of DECK_IDS) {
      const value = raw.mastery[id];
      if (typeof value === "number" && Number.isFinite(value)) {
        mastery[id] = Math.min(100, Math.max(0, value));
      }
    }
  }

  const bests: SaveData["bests"] = {};
  if (isRecord(raw.bests)) {
    for (const [key, value] of Object.entries(raw.bests)) {
      if (isRecord(value) && typeof value.score === "number" && typeof value.timeMs === "number") {
        bests[key] = { score: value.score, timeMs: value.timeMs };
      }
    }
  }

  const stats: SaveData["stats"] = {};
  if (isRecord(raw.stats)) {
    for (const [key, value] of Object.entries(raw.stats)) {
      if (isRecord(value)) {
        stats[key] = {
          played: typeof value.played === "number" ? value.played : 0,
          correct: typeof value.correct === "number" ? value.correct : 0,
          bestCombo: typeof value.bestCombo === "number" ? value.bestCombo : 0,
        };
      }
    }
  }

  const seenCorrect = { ...base.seenCorrect };
  if (isRecord(raw.seenCorrect)) {
    for (const id of DECK_IDS) {
      const value = raw.seenCorrect[id];
      if (Array.isArray(value)) {
        seenCorrect[id] = value.filter((item): item is string => typeof item === "string");
      }
    }
  }

  const packSize: PackSize =
    raw.packSize === 10 || raw.packSize === 20 || raw.packSize === 25
      ? raw.packSize
      : base.packSize;

  const learnPrefsRaw = isRecord(raw.learnPrefs) ? raw.learnPrefs : {};
  const sessionSize =
    learnPrefsRaw.sessionSize === 15 ||
    learnPrefsRaw.sessionSize === 30 ||
    learnPrefsRaw.sessionSize === 50 ||
    learnPrefsRaw.sessionSize === "all"
      ? learnPrefsRaw.sessionSize
      : base.learnPrefs.sessionSize;
  const learnPrefs: LearnPrefs = {
    sessionSize,
    order: learnPrefsRaw.order === "shuffled" ? "shuffled" : "inOrder",
  };

  return {
    prefs: { theme, sound: typeof prefs.sound === "boolean" ? prefs.sound : base.prefs.sound },
    mastery,
    bests,
    stats,
    seenCorrect,
    kanjiMastery: isRecord(raw.kanjiMastery)
      ? (raw.kanjiMastery as SaveData["kanjiMastery"])
      : base.kanjiMastery,
    survivalPrefs: isRecord(raw.survivalPrefs)
      ? { ...base.survivalPrefs, ...(raw.survivalPrefs as Partial<SaveData["survivalPrefs"]>) }
      : base.survivalPrefs,
    packSize,
    customSets: sanitizeCustomSets(raw.customSets),
    customSelection: sanitizeKanjiIds(
      Array.isArray(raw.customSelection)
        ? raw.customSelection.filter((c): c is string => typeof c === "string")
        : [],
    ),
    learnPrefs,
    kanaMastery: isRecord(raw.kanaMastery)
      ? (raw.kanaMastery as Record<string, KanaItemMastery>)
      : base.kanaMastery,
    vocabMastery: isRecord(raw.vocabMastery)
      ? (raw.vocabMastery as Record<string, KanaItemMastery>)
      : base.vocabMastery,
  };
}

/** Sanitize an unknown blob (localStorage or cloud jsonb) into SaveData. */
export function sanitizeSaveData(raw: unknown): SaveData {
  return mergeSave(raw);
}

/** Defensive load — corrupted or missing data never crashes the app. */
export function loadSave(): SaveData {
  if (typeof window === "undefined") return defaultSave();
  try {
    const raw = window.localStorage.getItem(currentSaveKey());
    if (!raw) return defaultSave();
    return mergeSave(JSON.parse(raw));
  } catch {
    return defaultSave();
  }
}

export function writeSave(save: SaveData): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(currentSaveKey(), JSON.stringify(save));
  } catch {
    // storage full or unavailable — persistence is best-effort
  }
}
