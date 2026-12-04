import { KANJI_N5 } from "./kanjiN5";
import type { CustomStudySet, KanjiN5Entry } from "../types";

export const CUSTOM_SET_NAME_MAX = 30;

const KANJI_CHAR_SET = new Set(KANJI_N5.map((entry) => entry.character));
const KANJI_INDEX = new Map(KANJI_N5.map((entry, index) => [entry.character, index]));

export function isKanjiCharacter(value: string): boolean {
  return KANJI_CHAR_SET.has(value);
}

/** Keep only real kanji characters, dedupe, and return them in dataset order
 *  so selections/sets are canonical regardless of tap order. */
export function sanitizeKanjiIds(ids: readonly string[]): string[] {
  const wanted = new Set(ids.filter(isKanjiCharacter));
  const out: string[] = [];
  for (const entry of KANJI_N5) {
    if (wanted.has(entry.character)) out.push(entry.character);
  }
  return out;
}

function sanitizeSetName(name: unknown): string | null {
  if (typeof name !== "string") return null;
  const trimmed = name.trim().slice(0, CUSTOM_SET_NAME_MAX);
  return trimmed.length > 0 ? trimmed : null;
}

/** Defensive merge for persisted customSets — drops malformed entries,
 *  invalid characters, and sets left with zero valid kanji. */
export function sanitizeCustomSets(raw: unknown): CustomStudySet[] {
  if (!Array.isArray(raw)) return [];
  const out: CustomStudySet[] = [];
  const seenIds = new Set<string>();
  for (const item of raw) {
    if (typeof item !== "object" || item === null) continue;
    const record = item as Record<string, unknown>;
    const id = typeof record.id === "string" && record.id.length > 0 ? record.id : null;
    const name = sanitizeSetName(record.name);
    const characters = Array.isArray(record.characters)
      ? sanitizeKanjiIds(record.characters.filter((c): c is string => typeof c === "string"))
      : [];
    if (!id || seenIds.has(id) || !name || characters.length === 0) continue;
    seenIds.add(id);
    out.push({
      id,
      name,
      characters,
      createdAt: typeof record.createdAt === "number" ? record.createdAt : 0,
      updatedAt: typeof record.updatedAt === "number" ? record.updatedAt : 0,
    });
  }
  return out;
}

/** Case-insensitive OR-match across character, meaning, onyomi/kunyomi
 *  (romaji AND kana), and the example word/reading. */
export function kanjiMatchesQuery(entry: KanjiN5Entry, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (entry.character.toLowerCase().includes(q)) return true;
  if (entry.meaning.toLowerCase().includes(q)) return true;
  for (const reading of [...entry.onyomi, ...entry.kunyomi]) {
    if (reading.romaji.toLowerCase().includes(q) || reading.kana.includes(q)) return true;
  }
  if (entry.example.word.toLowerCase().includes(q)) return true;
  if (entry.example.reading.toLowerCase().includes(q)) return true;
  return false;
}

/** Question count for a custom-set round: small pools cycle so every run is
 *  a real session — 1→10, 5→15, ≥10→30. */
export function customSetTargetCount(poolSize: number): number {
  return Math.min(30, Math.max(10, poolSize * 3));
}

export function newCustomSetId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `set-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function toggleKanjiId(selection: readonly string[], character: string): string[] {
  const current = new Set(selection);
  if (current.has(character)) current.delete(character);
  else current.add(character);
  return sanitizeKanjiIds([...current]);
}

export function upsertCustomSet(
  sets: readonly CustomStudySet[],
  name: string,
  characters: readonly string[],
  now: number,
): CustomStudySet[] {
  const cleanName = sanitizeSetName(name);
  const cleanChars = sanitizeKanjiIds(characters);
  if (!cleanName || cleanChars.length === 0) return [...sets];
  return [
    ...sets,
    {
      id: newCustomSetId(),
      name: cleanName,
      characters: cleanChars,
      createdAt: now,
      updatedAt: now,
    },
  ];
}

export function renameCustomSet(
  sets: readonly CustomStudySet[],
  id: string,
  name: string,
  now: number,
): CustomStudySet[] {
  const cleanName = sanitizeSetName(name);
  if (!cleanName) return [...sets];
  return sets.map((set) =>
    set.id === id ? { ...set, name: cleanName, updatedAt: now } : set,
  );
}

export function duplicateCustomSet(
  sets: readonly CustomStudySet[],
  id: string,
  now: number,
): CustomStudySet[] {
  const source = sets.find((set) => set.id === id);
  if (!source) return [...sets];
  const name = `${source.name} copy`.slice(0, CUSTOM_SET_NAME_MAX);
  return [
    ...sets,
    {
      id: newCustomSetId(),
      name,
      characters: [...source.characters],
      createdAt: now,
      updatedAt: now,
    },
  ];
}

export function removeCustomSet(sets: readonly CustomStudySet[], id: string): CustomStudySet[] {
  return sets.filter((set) => set.id !== id);
}

/** Characters of a saved set, sanitized; null when the id is unknown. */
export function loadSetCharacters(
  sets: readonly CustomStudySet[],
  id: string,
): string[] | null {
  const set = sets.find((entry) => entry.id === id);
  return set ? sanitizeKanjiIds(set.characters) : null;
}

export function kanjiDatasetIndex(character: string): number {
  return KANJI_INDEX.get(character) ?? Number.MAX_SAFE_INTEGER;
}
