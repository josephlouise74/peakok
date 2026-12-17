import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "About",
  description: "About Osup Nihongo - a free Japanese learning game for hiragana, katakana, and JLPT N5 kanji.",
  alternates: { canonical: "/about" },
};

const GITHUB_REPO = "https://github.com/josephlouise74/peakok";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="text-xl font-semibold">{title}</h2>
      <div className="text-muted mt-3 space-y-3">{children}</div>
    </section>
  );
}

export default function AboutPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10">
      <nav className="text-muted mb-6 text-sm">
        <Link href="/" className="text-accent hover:underline">
          ← Osup Nihongo
        </Link>
      </nav>

      <h1 className="text-3xl font-bold">About Osup Nihongo</h1>
      <p className="text-muted mt-2 text-sm">
        A free Japanese learning game built for beginners
      </p>

      <Section title="What is Osup Nihongo?">
        <p>
          Osup Nihongo is a completely free web-based Japanese learning game that helps you master
          hiragana, katakana, and JLPT N5 kanji through interactive practice. Whether you&apos;re
          just starting your Japanese journey or preparing for the JLPT N5 exam, this app provides
          multiple game modes to make learning engaging and effective.
        </p>
      </Section>

      <Section title="Features">
        <ul className="list-inside list-disc space-y-2">
          <li>
            <strong>Three Decks:</strong> Hiragana, Katakana, and JLPT N5 Kanji
          </li>
          <li>
            <strong>Multiple Game Modes:</strong> Study, Speedrun, Survival, Flashcards, Learn
            Session, and Typing practice
          </li>
          <li>
            <strong>Progress Tracking:</strong> Mastery system, best scores, and session statistics
            saved locally
          </li>
          <li>
            <strong>Optional Sync:</strong> Create an account to sync progress across devices via
            Supabase
          </li>
          <li>
            <strong>Multiplayer:</strong> Challenge friends in real-time quiz battles
          </li>
          <li>
            <strong>Free Forever:</strong> No subscriptions, no paywalls — supported by advertising
          </li>
        </ul>
      </Section>

      <Section title="How it works">
        <p>
          Your progress is stored locally in your browser&apos;s local storage by default. This
          means your data stays on your device and is never sent to servers unless you choose to
          create an account. If you sign in, your progress syncs to our Supabase backend so you can
          continue learning on any device.
        </p>
        <p>
          The app is built with Next.js 16, React 19, and Tailwind CSS. It&apos;s deployed as a
          static site on Vercel, making it fast and accessible worldwide.
        </p>
      </Section>

      <Section title="Open Source">
        <p>
          Osup Nihongo is open source software. The code is available on GitHub under an MIT
          license, meaning you can view, modify, and contribute to the project.
        </p>
        <p>
          <a
            href={GITHUB_REPO}
            target="_blank"
            rel="noopener noreferrer"
            className="text-accent hover:underline"
          >
            View on GitHub
          </a>
        </p>
      </Section>

      <Section title="Support">
        <p>
          Found a bug? Have a feature request? Want to contribute? Please{" "}
          <a
            href={`${GITHUB_REPO}/issues`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-accent hover:underline"
          >
            open an issue on GitHub
          </a>
          .
        </p>
      </Section>

      <Section title="Privacy & Data">
        <p>
          We take your privacy seriously. Your learning progress is stored locally by default. We
          use Google AdSense to display ads, which may use cookies for personalized advertising. You
          can manage your ad preferences at any time. See our{" "}
          <Link href="/privacy" className="text-accent hover:underline">
            Privacy Policy
          </Link>{" "}
          for details.
        </p>
      </Section>

      <p className="mt-10">
        <Link
          href="/"
          className="bg-accent text-accent-foreground inline-block rounded-lg px-4 py-2 font-medium hover:opacity-90"
        >
          Start Learning
        </Link>
      </p>
    </main>
  );
}
