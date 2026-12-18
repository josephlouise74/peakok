import type { KanaEntry, KanaRow } from "../types";

export const KANA_ROW_ORDER: readonly KanaRow[] = [
  "a",
  "ka",
  "sa",
  "ta",
  "na",
  "ha",
  "ma",
  "ya",
  "ra",
  "wa",
  "n",
];

export const KANA_VOWEL_LABELS = ["a", "i", "u", "e", "o"] as const;

export interface KanaCell {
  primary: KanaEntry;
  /** dakuten / handakuten variants sharing this column */
  variants: readonly KanaEntry[];
}

type MutableKanaCell = { primary: KanaEntry; variants: KanaEntry[] };

export interface KanaChartRow {
  row: KanaRow;
  /** 5 columns (a, i, u, e, o); null where the gojuon has no syllable */
  cells: readonly (KanaCell | null)[];
}

/**
 * Build a gojuon chart model from kana entries. Basic entries are placed by
 * their order within the row (a→o columns); dakuten/handakuten entries reuse
 * the same column index within their type group, matching the standard chart
 * layout. Entries with no row (e.g. katakana ー) go to `extras`.
 */
export function buildKanaChart(entries: readonly KanaEntry[]): {
  rows: readonly KanaChartRow[];
  /** yōon combos — carry a base row for filtering but don't fit the grid */
  yoon: readonly KanaEntry[];
  /** foreign-loanword extended sounds (外来音) — also row-less */
  extended: readonly KanaEntry[];
  extras: readonly KanaEntry[];
} {
  const charted = entries.filter((entry) => entry.row !== null);
  const yoon = entries.filter((entry) => entry.type === "yoon");
  const extended = entries.filter((entry) => entry.type === "extended");
  const extras = entries.filter(
    (entry) => entry.row === null && entry.type !== "yoon" && entry.type !== "extended",
  );

  const rows: KanaChartRow[] = KANA_ROW_ORDER.map((row) => {
    const rowEntries = charted.filter((entry) => entry.row === row);
    const cells: (MutableKanaCell | null)[] = Array.from({ length: 5 }, () => null);

    rowEntries
      .filter((entry) => entry.type === "basic")
      .forEach((entry, index) => {
        if (index < cells.length) cells[index] = { primary: entry, variants: [] };
      });

    for (const type of ["dakuten", "handakuten"] as const) {
      rowEntries
        .filter((entry) => entry.type === type)
        .forEach((entry, index) => {
          const cell = cells[index];
          if (cell) cell.variants.push(entry);
        });
    }

    return { row, cells };
  });

  return { rows, yoon, extended, extras };
}
