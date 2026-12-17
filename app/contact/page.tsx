import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Contact",
  description: "Contact the Osup Nihongo team with questions, feedback, or support requests.",
  alternates: { canonical: "/contact" },
};

const GITHUB_REPO = "https://github.com/josephlouise74/peakok";
const SITE_URL = "https://pekok-nihongo.vercel.app";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="text-xl font-semibold">{title}</h2>
      <div className="text-muted mt-3 space-y-3">{children}</div>
    </section>
  );
}

export default function ContactPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10">
      <nav className="text-muted mb-6 text-sm">
        <Link href="/" className="text-accent hover:underline">
          ← Osup Nihongo
        </Link>
      </nav>

      <h1 className="text-3xl font-bold">Contact</h1>
      <p className="text-muted mt-2 text-sm">
        Get in touch with questions, feedback, or support requests
      </p>

      <Section title="GitHub Issues (Recommended)">
        <p>
          For bug reports, feature requests, or general discussions, the best way to reach us is
          through GitHub Issues. This allows us to track and respond to your feedback publicly,
          which helps other users who might have similar questions.
        </p>
        <p>
          <a
            href={`${GITHUB_REPO}/issues`}
            target="_blank"
            rel="noopener noreferrer"
            className="bg-accent text-accent-foreground inline-block rounded-lg px-4 py-2 font-medium hover:opacity-90"
          >
            Open an Issue on GitHub
          </a>
        </p>
      </Section>

      <Section title="GitHub Repository">
        <p>
          You can also visit our GitHub repository to view the source code, contribute to the
          project, or check existing issues and discussions.
        </p>
        <p>
          <a
            href={GITHUB_REPO}
            target="_blank"
            rel="noopener noreferrer"
            className="text-accent hover:underline"
          >
            {GITHUB_REPO.replace("https://", "")}
          </a>
        </p>
      </Section>

      <Section title="Privacy & Data Requests">
        <p>
          For privacy-related questions, data deletion requests, or inquiries about how we handle
          your information, please refer to our{" "}
          <Link href="/privacy" className="text-accent hover:underline">
            Privacy Policy
          </Link>
          . You can also open a GitHub issue with the &quot;privacy&quot; label for urgent
          matters.
        </p>
      </Section>

      <Section title="Response Time">
        <p>
          We are a small team and do our best to respond to inquiries as quickly as possible.
          GitHub issues are typically reviewed within a few days. For urgent security concerns,
          please mark your issue with the &quot;security&quot; label.
        </p>
      </Section>

      <Section title="Site Information">
        <ul className="list-inside list-disc space-y-1">
          <li>
            <strong>Site:</strong> {SITE_URL}
          </li>
          <li>
            <strong>Repository:</strong> {GITHUB_REPO.replace("https://", "")}
          </li>
          <li>
            <strong>License:</strong> MIT (Open Source)
          </li>
        </ul>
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
