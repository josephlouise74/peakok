import Link from "next/link";
import { GameApp } from "./components/GameApp";

export default function Home() {
  return (
    <div className="app-shell">
      <GameApp />
      <footer className="mx-auto w-full max-w-3xl px-4 pb-8 pt-4 text-sm text-muted">
        <nav className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <span>References:</span>
          <Link href="/learn/hiragana" className="text-accent hover:underline">
            Hiragana chart
          </Link>
          <Link href="/learn/katakana" className="text-accent hover:underline">
            Katakana chart
          </Link>
          <Link href="/learn/kanji-n5" className="text-accent hover:underline">
            JLPT N5 kanji list
          </Link>
        </nav>
      </footer>
    </div>
  );
}
