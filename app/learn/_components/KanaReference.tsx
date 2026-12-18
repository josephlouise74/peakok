import Link from "next/link";
import { HIRAGANA_ENTRIES } from "../../../src/data/hiragana";
import { KATAKANA_ENTRIES } from "../../../src/data/katakana";
import { KANA_VOWEL_LABELS, buildKanaChart } from "../../../src/data/kanaChart";
import type { KanaScript } from "../../../src/types";

const SCRIPT_INFO: Record<KanaScript, { title: string; nativeName: string; description: string }> =
  {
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
  const { rows, yoon, extended, extras } = buildKanaChart(entries);

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10">
      <nav className="text-muted mb-6 text-sm">
        <Link href="/" className="text-accent hover:underline">
          ← Osup Nihongo
        </Link>
        <span className="mx-2" aria-hidden="true">
          ·
        </span>
        <Link href="/privacy" className="text-accent hover:underline">
          Privacy Policy
        </Link>
      </nav>

      <h1 className="text-3xl font-bold">{info.title}</h1>
      <p className="font-kana mt-1 text-lg">{info.nativeName}</p>
      <p className="text-muted mt-3">{info.description}</p>

      <div className="border-border bg-surface mt-8 overflow-x-auto rounded-xl border">
        <table className="w-full border-collapse text-center">
          <thead>
            <tr className="border-border text-muted border-b text-sm">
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
              <tr key={row} className="border-border border-b last:border-0">
                <th className="text-muted px-3 py-2 text-sm font-medium">{row}</th>
                {cells.map((cell, columnIndex) =>
                  cell ? (
                    <td key={columnIndex} className="px-3 py-2 align-top">
                      <span className="font-kana text-2xl">{cell.primary.kana}</span>
                      <span className="text-muted ml-2 text-xs">{cell.primary.romaji}</span>
                      {cell.variants.length > 0 && (
                        <div className="mt-1 space-y-0.5">
                          {cell.variants.map((variant) => (
                            <div key={variant.id} className="text-sm">
                              <span className="font-kana">{variant.kana}</span>
                              <span className="text-muted ml-1.5 text-xs">{variant.romaji}</span>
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

      {yoon.length > 0 && (
        <section className="mt-8" aria-label="Yōon combinations">
          <h2 className="text-lg font-semibold">Yōon combinations</h2>
          <p className="text-muted mt-1 text-sm">
            Small ゃ / ゅ / ょ joined to i-dan kana — the contracted sounds.
          </p>
          <ul className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6">
            {yoon.map((entry) => (
              <li
                key={entry.id}
                className="border-border bg-surface flex items-baseline justify-center gap-1.5 rounded-lg border px-2 py-2"
              >
                <span className="font-kana text-xl">{entry.kana}</span>
                <span className="text-muted text-xs">{entry.romaji}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {extended.length > 0 && (
        <section className="mt-8" aria-label="Extended katakana sounds">
          <h2 className="text-lg font-semibold">Extended sounds</h2>
          <p className="text-muted mt-1 text-sm">
            {script === "katakana"
              ? "Foreign-loanword combinations — small vowel kana and f/v/w digraphs used for words like ファイル (file) and コンピューター."
              : "Rare extended sounds built on ゔ, used in a handful of foreign loanwords."}
          </p>
          <ul className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6">
            {extended.map((entry) => (
              <li
                key={entry.id}
                className="border-border bg-surface flex items-baseline justify-center gap-1.5 rounded-lg border px-2 py-2"
              >
                <span className="font-kana text-xl">{entry.kana}</span>
                <span className="text-muted text-xs">{entry.romaji}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {extras.length > 0 && (
        <p className="text-muted mt-4 text-sm">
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
          className="bg-accent text-accent-foreground inline-block rounded-lg px-4 py-2 font-medium hover:opacity-90"
        >
          Practice {info.title.replace(" Chart", "")} →
        </Link>
      </p>
    </main>
  );
}
