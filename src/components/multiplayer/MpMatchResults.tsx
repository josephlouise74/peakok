import type { MpMatchInfo, MpMatchPlayer, MpReviewQuestion } from "../../game/mpApi";
import { getDeck } from "../../data/decks";
import type { DeckId } from "../../types";
import { formatMs } from "../../game/logic";
import { describeMpContent, mpModeLabel } from "../../game/mpQuestions";
import { formatDateTime } from "../historyFormat";

/** Reason a non-ranked player appears in the Did Not Finish section.
 *  Exported for the live standings/results views. */
export function dnfReason(status: string | undefined): string {
  switch (status) {
    case "surrendered":
      return "Surrendered";
    case "forfeited":
      return "Forfeited";
    case "disconnected":
      return "Disconnected";
    default:
      return "Did not finish";
  }
}

export interface MpOutcome {
  title: string;
  /** visual tone for the header title */
  tone: "win" | "place" | "completed" | "dnf" | "ended";
}

const ORDINALS = ["", "1st", "2nd", "3rd"] as const;

/** Personalized results header, driven ONLY by saved status/rank — a DNF
 *  player can never be labeled a winner, and an all-DNF match reports
 *  "No Winner" instead of inventing a podium. */
export function matchOutcome(
  me: MpMatchPlayer | null | undefined,
  standings: MpMatchPlayer[],
  matchStatus: string,
): MpOutcome {
  if (matchStatus === "in_progress") return { title: "Match in progress", tone: "ended" };
  if (me?.status === "surrendered") return { title: "You Surrendered", tone: "dnf" };
  if (me?.status === "forfeited") return { title: "You Forfeited", tone: "dnf" };
  if (me?.rank === 1 || me?.rank === 2 || me?.rank === 3) {
    return { title: `${ORDINALS[me.rank]} Place`, tone: me.rank === 1 ? "win" : "place" };
  }
  if (matchStatus !== "completed") {
    return { title: "Match Ended Early", tone: "ended" };
  }
  const hasWinner = standings.some((p) => p.rank != null);
  if (!hasWinner && standings.length > 0) return { title: "No Winner", tone: "dnf" };
  return { title: "Match Completed", tone: "completed" };
}

/** Split a standings board into official finishers (rank recorded —
 *  finisher-only since v2, but historical matches keep their recorded
 *  ranks verbatim, forfeited included) and Did Not Finish rows. */
export function splitStandings(standings: MpMatchPlayer[]): {
  finishers: MpMatchPlayer[];
  dnf: MpMatchPlayer[];
} {
  const finishers = standings
    .filter((p) => p.rank != null)
    .sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0));
  const dnf = standings
    .filter((p) => p.rank == null)
    .sort(
      (a, b) => b.score - a.score || (a.display_name ?? "").localeCompare(b.display_name ?? ""),
    );
  return { finishers, dnf };
}

function fmtDuration(ms: number | null | undefined): string | null {
  return ms != null && ms > 0 ? formatMs(ms) : null;
}

/** Personal result card: placement, score, counts, accuracy, duration. */
export function MpResultsOverview({
  me,
  match,
  roomName,
  playerCount,
}: {
  me: MpMatchPlayer | null;
  match: MpMatchInfo;
  roomName?: string | null;
  /** live standings may be fresher than match.standings — pass when known */
  playerCount?: number;
}) {
  const answered = me?.answered_count ?? 0;
  const correct = me?.correct_count ?? 0;
  const accuracy = answered > 0 ? Math.round((correct / answered) * 100) : null;
  const duration =
    fmtDuration(me?.duration_ms) ??
    (match.startedAt && match.endedAt
      ? formatMs(Date.parse(match.endedAt) - Date.parse(match.startedAt))
      : null);
  const deckId = match.settings.deckId as DeckId;
  const deckName = getDeck(deckId)?.name ?? match.settings.deckId;
  const cfgDesc = describeMpContent(deckId, match.settings.content);
  const rows: [string, string][] = [
    ["Placement", me?.rank != null ? `#${me.rank}` : dnfReason(me?.status)],
    ["Score", `${(me?.score ?? 0).toLocaleString()} pts`],
    ["Correct", `${correct} / ${answered} answered`],
    ...(accuracy != null ? ([["Accuracy", `${accuracy}%`]] as [string, string][]) : []),
    ...(duration ? ([["Duration", duration]] as [string, string][]) : []),
    ["Mode", mpModeLabel(match.settings.mode)],
    ["Deck", cfgDesc ? `${deckName} (${cfgDesc})` : deckName],
    ...(match.matchIndex != null
      ? ([["Match", `#${match.matchIndex}`]] as [string, string][])
      : []),
    ...(roomName ? ([["Room", roomName]] as [string, string][]) : []),
    ["Players", String(playerCount ?? match.standings?.length ?? 0)],
    ["Played", formatDateTime(Date.parse(match.endedAt ?? match.startedAt))],
  ];
  return (
    <dl className="mp-overview">
      {rows.map(([k, v]) => (
        <div key={k} className="mp-overview__row">
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Final standings split into finishers (official rank) and a separate,
 *  explicitly non-competitive Did Not Finish list. */
export function MpResultsStandings({ standings }: { standings: MpMatchPlayer[] }) {
  const { finishers, dnf } = splitStandings(standings);
  return (
    <div className="mp-result-standings">
      <h2 className="mp-result-standings__title">Final standings</h2>
      {finishers.length === 0 ? (
        <p className="mp-result-standings__empty">No finishers this match.</p>
      ) : (
        <ol className="mp-results__list">
          {finishers.map((p) => (
            <li key={p.id} className={p.rank === 1 ? "is-winner" : ""}>
              <span className="mp-rank">#{p.rank}</span>
              <span className="mp-name">{p.displayName ?? p.display_name}</span>
              <span className="mp-score">{p.score.toLocaleString()} pts</span>
              <span className="mp-acc">
                {p.correct_count ?? 0}/{p.answered_count ?? 0}
                {fmtDuration(p.duration_ms) ? ` · ${fmtDuration(p.duration_ms)}` : ""}
              </span>
            </li>
          ))}
        </ol>
      )}
      {dnf.length > 0 && (
        <>
          <h2 className="mp-result-standings__title mp-result-standings__title--dnf">
            Did not finish
          </h2>
          <p className="mp-result-standings__note">
            Non-competitive — ordered by score for readability.
          </p>
          <ol className="mp-results__list">
            {dnf.map((p) => (
              <li key={p.id}>
                <span className="mp-rank">
                  <em className="mp-dnf">{dnfReason(p.status)}</em>
                </span>
                <span className="mp-name">{p.displayName ?? p.display_name}</span>
                <span className="mp-score">{p.score.toLocaleString()} pts</span>
                <span className="mp-acc">
                  {p.correct_count ?? 0}/{p.answered_count ?? 0}
                  {fmtDuration(p.duration_ms) ? ` · ${fmtDuration(p.duration_ms)}` : ""}
                </span>
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}

/** True when the review contains at least one timed self pick — gates the
 *  Performance section/nav chip so empty shells never render. */
export function reviewHasTiming(review: MpReviewQuestion[] | null | undefined): boolean {
  return Boolean(review?.some((r) => r.picks.some((p) => p.isSelf === true && p.responseMs > 0)));
}

/** Response-time metrics computed from the caller's own review picks
 *  (isSelf + responseMs are server-stored per answer). Renders nothing when
 *  no timed data exists — metrics are never fabricated. */
export function MpResultsPerformance({
  review,
}: {
  review: MpReviewQuestion[] | null | undefined;
}) {
  if (!review || review.length === 0) return null;
  const selfMs = review
    .flatMap((r) => r.picks)
    .filter((p) => p.isSelf === true)
    .map((p) => p.responseMs)
    .filter((ms) => ms > 0);
  if (selfMs.length === 0) return null;
  const avg = selfMs.reduce((a, b) => a + b, 0) / selfMs.length;
  const fastest = Math.min(...selfMs);
  return (
    <dl className="mp-overview mp-overview--perf">
      <div className="mp-overview__row">
        <dt>Answers timed</dt>
        <dd>{selfMs.length}</dd>
      </div>
      <div className="mp-overview__row">
        <dt>Average response</dt>
        <dd>{(avg / 1000).toFixed(1)}s</dd>
      </div>
      <div className="mp-overview__row">
        <dt>Fastest answer</dt>
        <dd>{(fastest / 1000).toFixed(1)}s</dd>
      </div>
    </dl>
  );
}

/**
 * Shared post-match presentation used by BOTH the live results view and the
 * historical Match Details screen — one implementation of outcome header,
 * overview, standings/DNF split, performance and question review so the two
 * can never drift apart.
 */

export function MpQuestionReview({ review }: { review: MpReviewQuestion[] }) {
  if (!review || review.length === 0) return null;
  return (
    <section className="mp-review" aria-label="Question review">
      <h2>Question review</h2>
      <ol className="mp-review__list">
        {review.map((q) => (
          <li key={q.index} className="mp-review__item">
            <p className="mp-review__prompt font-kana">
              {q.index + 1}. {q.prompt}
            </p>
            {q.typePrompt && <p className="mp-review__type">{q.typePrompt}</p>}
            <p className="mp-review__answer">Answer: {q.answerLabel ?? "—"}</p>
            {q.acceptedAnswers && q.acceptedAnswers.length > 0 && (
              <p className="mp-review__accepted">Accepted: {q.acceptedAnswers.join(", ")}</p>
            )}
            <ul className="mp-review__picks">
              {q.picks.map((p, i) => (
                <li key={i} className={p.isCorrect ? "mp-correct" : "mp-wrong"}>
                  {p.name}: {p.optionLabel}
                  {p.isCorrect ? " ✓" : " ✗"}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </section>
  );
}
