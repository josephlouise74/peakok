import type { Metadata } from "next";
import Link from "next/link";
import { KANJI_CATEGORIES, KANJI_N5 } from "../../../src/data/kanjiN5";
import type { KanjiCategory, KanjiN5Entry, KanjiReading } from "../../../src/types";

// the reference page lists only the 80 core JLPT Sensei N5 kanji;
// `extra` entries are supplementary practice content
const N5_KANJI = KANJI_N5.filter((entry) => !entry.extra);

export const metadata: Metadata = {
  title: "JLPT N5 Kanji List",
  description: `All ${N5_KANJI.length} JLPT N5 kanji with meanings, onyomi and kunyomi readings, and example words — plus interactive practice.`,
  alternates: { canonical: "/learn/kanji-n5" },
};

const CATEGORY_LABELS: Record<KanjiCategory, string> = {
  numbers: "Numbers",
  time: "Time",
  people: "People",
  body: "Body",
  nature: "Nature",
  places: "Places",
  "verbs-adjectives": "Verbs & Adjectives",
  core: "Core",
};

function getKanjiByCategory(category: KanjiCategory): readonly KanjiN5Entry[] {
  return N5_KANJI.filter((entry) => entry.category === category);
}

function ReadingList({ readings }: { readings: readonly KanjiReading[] }) {
  if (readings.length === 0) return <span className="text-muted">—</span>;
  return (
    <>
      {readings.map((reading, index) => (
        <span key={reading.romaji}>
          {index > 0 && ", "}
          <span className="font-kana">{reading.kana}</span>{" "}
          <span className="text-muted text-xs">({reading.romaji})</span>
        </span>
      ))}
    </>
  );
}

export default function KanjiN5Page() {
  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-10">
      <nav className="text-muted mb-6 text-sm">
        <Link href="/" className="text-accent hover:underline">
          ← Pekok Nihongo
        </Link>
        <span className="mx-2" aria-hidden="true">
          ·
        </span>
        <Link href="/privacy" className="text-accent hover:underline">
          Privacy Policy
        </Link>
      </nav>

      <h1 className="text-3xl font-bold">JLPT N5 Kanji List</h1>
      <p className="text-muted mt-3 max-w-2xl">
        All {N5_KANJI.length} kanji on the JLPT N5 syllabus, grouped by topic, with onyomi
        (Chinese-derived) and kunyomi (native Japanese) readings plus an example word for each.
      </p>

      <nav className="mt-6 flex flex-wrap gap-2 text-sm">
        {KANJI_CATEGORIES.map((category) => (
          <a
            key={category}
            href={`#${category}`}
            className="border-border bg-surface text-muted hover:text-foreground rounded-full border px-3 py-1"
          >
            {CATEGORY_LABELS[category]} ({getKanjiByCategory(category).length})
          </a>
        ))}
      </nav>

      {KANJI_CATEGORIES.map((category) => {
        const entries = getKanjiByCategory(category);
        if (entries.length === 0) return null;
        return (
          <section key={category} id={category} className="mt-10 scroll-mt-6">
            <h2 className="text-xl font-semibold">
              {CATEGORY_LABELS[category]}
              <span className="text-muted ml-2 text-sm font-normal">{entries.length} kanji</span>
            </h2>
            <div className="border-border bg-surface mt-3 overflow-x-auto rounded-xl border">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-border text-muted border-b">
                    <th className="px-3 py-2 font-medium">Kanji</th>
                    <th className="px-3 py-2 font-medium">Meaning</th>
                    <th className="px-3 py-2 font-medium">On&apos;yomi</th>
                    <th className="px-3 py-2 font-medium">Kun&apos;yomi</th>
                    <th className="px-3 py-2 font-medium">Example</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((entry) => (
                    <tr
                      key={entry.character}
                      className="border-border border-b align-top last:border-0"
                    >
                      <td className="px-3 py-2">
                        <span className="font-kana text-xl">{entry.character}</span>
                      </td>
                      <td className="px-3 py-2">{entry.meaning}</td>
                      <td className="px-3 py-2">
                        <ReadingList readings={entry.onyomi} />
                      </td>
                      <td className="px-3 py-2">
                        <ReadingList readings={entry.kunyomi} />
                      </td>
                      <td className="px-3 py-2">
                        <span className="font-kana">{entry.example.word}</span>{" "}
                        <span className="font-kana text-muted">{entry.example.reading}</span>
                        <span className="text-muted block text-xs">{entry.example.meaning}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}

      <p className="mt-10">
        <Link
          href="/"
          className="bg-accent text-accent-foreground inline-block rounded-lg px-4 py-2 font-medium hover:opacity-90"
        >
          Practice N5 Kanji →
        </Link>
      </p>
    </main>
  );
}
