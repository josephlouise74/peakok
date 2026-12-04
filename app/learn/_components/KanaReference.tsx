import Link from "next/link";
import { HIRAGANA_ENTRIES } from "../../../src/data/hiragana";
import { KATAKANA_ENTRIES } from "../../../src/data/katakana";
import { KANA_VOWEL_LABELS, buildKanaChart } from "../../../src/data/kanaChart";
import type { KanaScript } from "../../../src/types";

const SCRIPT_INFO: Record<
  KanaScript,
  { title: string; nativeName: string; description: string }
> = {
  hiragana: {
    title: "Hiragana Chart",
    nativeName: "ひらがな",
    description:
      "The complete hiragana gojuon chart with romaji and dakuten/handakuten variants — the first script every Japanese learner masters.",
  },
  katakana: {
    title: "Katakana Chart",
    nativeName: "カタカナ",
    description:
      "The complete katakana gojuon chart with romaji and dakuten/handakuten variants — used for loanwords, onomatopoeia, and emphasis.",
  },
};

export function KanaReferencePage({ script }: { script: KanaScript }) {
  const info = SCRIPT_INFO[script];
  const entries = script === "hiragana" ? HIRAGANA_ENTRIES : KATAKANA_ENTRIES;
  const { rows, extras } = buildKanaChart(entries);

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10">
      <nav className="mb-6 text-sm text-muted">
        <Link href="/" className="text-accent hover:underline">
          ← Pekok Nihongo
        </Link>
      </nav>

      <h1 className="text-3xl font-bold">{info.title}</h1>
      <p className="mt-1 text-lg font-kana">{info.nativeName}</p>
      <p className="mt-3 text-muted">{info.description}</p>

      <div className="mt-8 overflow-x-auto rounded-xl border border-border bg-surface">
        <table className="w-full border-collapse text-center">
          <thead>
            <tr className="border-b border-border text-sm text-muted">
              <th className="px-3 py-2" />
              {KANA_VOWEL_LABELS.map((vowel) => (
                <th key={vowel} className="px-3 py-2 font-medium">
                  {vowel}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ row, cells }) => (
              <tr key={row} className="border-b border-border last:border-0">
                <th className="px-3 py-2 text-sm font-medium text-muted">{row}</th>
                {cells.map((cell, columnIndex) =>
                  cell ? (
                    <td key={columnIndex} className="px-3 py-2 align-top">
                      <span className="font-kana text-2xl">{cell.primary.kana}</span>
                      <span className="ml-2 text-xs text-muted">{cell.primary.romaji}</span>
                      {cell.variants.length > 0 && (
                        <div className="mt-1 space-y-0.5">
                          {cell.variants.map((variant) => (
                            <div key={variant.id} className="text-sm">
                              <span className="font-kana">{variant.kana}</span>
                              <span className="ml-1.5 text-xs text-muted">{variant.romaji}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </td>
                  ) : (
                    <td key={columnIndex} />
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {extras.length > 0 && (
        <p className="mt-4 text-sm text-muted">
          Additional symbols:{" "}
          {extras.map((entry) => (
            <span key={entry.id} className="mr-3 inline-block">
              <span className="font-kana">{entry.kana}</span> ({entry.romaji})
            </span>
          ))}
        </p>
      )}

      <p className="mt-8">
        <Link
          href="/"
          className="inline-block rounded-lg bg-accent px-4 py-2 font-medium text-accent-foreground hover:opacity-90"
        >
          Practice {info.title.replace(" Chart", "")} →
        </Link>
      </p>
    </main>
  );
}
