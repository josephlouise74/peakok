import type { Metadata } from "next";
import Link from "next/link";
import { PrivacySettingsButton } from "../../src/components/ads/PrivacySettingsButton";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "How Osup Nihongo handles your data: local progress storage, optional accounts, cookies, and Google AdSense advertising.",
  alternates: { canonical: "/privacy" },
};

const LAST_UPDATED = "December 15, 2026";
const SITE_URL = "https://pekok-nihongo.vercel.app";
const ADSENSE_PUBLISHER_ID = "ca-pub-2163045877780738";
const GITHUB_REPO = "https://github.com/josephlouise74/peakok";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="text-xl font-semibold">{title}</h2>
      <div className="text-muted mt-3 space-y-3">{children}</div>
    </section>
  );
}

export default function PrivacyPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10">
      <nav className="text-muted mb-6 text-sm">
        <Link href="/" className="text-accent hover:underline">
          ← Osup Nihongo
        </Link>
      </nav>

      <h1 className="text-3xl font-bold">Privacy Policy</h1>
      <p className="text-muted mt-2 text-sm">Last updated: {LAST_UPDATED}</p>

      <Section title="Who we are">
        <p>
          Osup Nihongo ({SITE_URL}) is a free Japanese-learning web app covering hiragana,
          katakana, and JLPT N5 kanji. This policy explains what data the app handles and how
          advertising works on the site.
        </p>
      </Section>

      <Section title="Guest play and local storage">
        <p>
          You can play entirely as a guest — no account or sign-up is required. Your progress,
          settings, and history are stored{" "}
          <strong>only in your browser&apos;s local storage</strong> on your device. They are never
          sent to our servers unless you choose to create an account.
        </p>
        <p>
          Locally stored data includes your save state (mastery, best scores, session stats,
          preferences such as theme and sound), session history, and multiplayer room references
          under keys such as <code>pekok-save-v1</code>, <code>pekok-history-v1</code>,{" "}
          <code>pekok-owner-id</code>, and per-user variants like{" "}
          <code>pekok-user:&lt;id&gt;:save:v1</code>. Clearing your browser storage or site data
          permanently deletes this information.
        </p>
      </Section>

      <Section title="Optional accounts (Supabase)">
        <p>
          If you sign in, progress syncs to our Supabase backend so it follows you across devices.
          Account data (such as your user ID, progress, and session records in tables like{" "}
          <code>user_progress</code> and <code>game_sessions</code>) is stored on Supabase
          infrastructure and protected by row-level security. You can delete your local data at any
          time; deleting your account removes associated server-side data.
        </p>
      </Section>

      <Section title="Cookies and similar technologies">
        <p>
          The app itself uses <strong>local storage, not tracking cookies</strong>, for game
          progress and preferences. We also store a small consent preference (
          <code>pekok-consent-v1</code>) recording whether you accepted or declined advertising
          cookies.
        </p>
        <p>
          Because we show ads through Google AdSense, Google and its partners may use cookies or
          similar identifiers to serve and measure ads, including personalized ads based on your
          visits to this and other sites. Google&apos;s use of advertising cookies enables it and
          its partners to serve ads based on your visit to this site and/or other sites on the
          Internet.
        </p>
        <p>
          You can manage ad personalization at any time via{" "}
          <a
            href="https://www.google.com/settings/ads"
            target="_blank"
            rel="noopener noreferrer"
            className="text-accent hover:underline"
          >
            Google Ads Settings
          </a>{" "}
          or opt out of personalized advertising through{" "}
          <a
            href="https://www.aboutads.info/choices/"
            target="_blank"
            rel="noopener noreferrer"
            className="text-accent hover:underline"
          >
            aboutads.info
          </a>
          . You can review or withdraw your advertising consent at any time using the button
          below. If you allow ads but turn off personalization, only non-personalized
          (contextual) ads are served; turning off ad measurement disables ads entirely. You
          can also clear site data in your browser.
        </p>
        <PrivacySettingsButton />
      </Section>

      <Section title="Advertising (Google AdSense)">
        <p>
          This site displays ads served by Google AdSense (publisher ID{" "}
          <code>{ADSENSE_PUBLISHER_ID}</code>). Ad requests are only made after you grant consent
          in the privacy dialog. Google may collect information such as your IP address, browser
          type, and ad interactions to serve ads and prevent fraud. For details on how Google
          collects and uses data, see Google&apos;s{" "}
          <a
            href="https://policies.google.com/technologies/ads"
            target="_blank"
            rel="noopener noreferrer"
            className="text-accent hover:underline"
          >
            Advertising Privacy &amp; Terms
          </a>{" "}
          and{" "}
          <a
            href="https://policies.google.com/privacy"
            target="_blank"
            rel="noopener noreferrer"
            className="text-accent hover:underline"
          >
            Privacy Policy
          </a>
          .
        </p>
      </Section>

      <Section title="Data retention and your choices">
        <p>
          Local data stays on your device until you clear it or uninstall the browser profile.
          Account data is retained while your account exists. To exercise any privacy rights or ask
          questions about your data, contact us (below). We respond as quickly as we can.
        </p>
      </Section>

      <Section title="Contact">
        <p>
          Privacy questions or data requests:{" "}
          <a
            href={`${GITHUB_REPO}/issues`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-accent hover:underline"
          >
            open an issue on GitHub
          </a>{" "}
          or reach the maintainer through the repository at{" "}
          <a
            href={GITHUB_REPO}
            target="_blank"
            rel="noopener noreferrer"
            className="text-accent hover:underline"
          >
            {GITHUB_REPO.replace("https://", "")}
          </a>
          .
        </p>
      </Section>

      <p className="mt-10">
        <Link
          href="/"
          className="bg-accent text-accent-foreground inline-block rounded-lg px-4 py-2 font-medium hover:opacity-90"
        >
          Back to Osup Nihongo
        </Link>
      </p>
    </main>
  );
}
