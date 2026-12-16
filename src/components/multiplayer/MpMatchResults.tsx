import type { MpMatchPlayer, MpReviewQuestion } from "../../game/mpApi";

/**
 * Shared post-match presentation used by BOTH the live results view and the
 * historical Match Details screen — one implementation of standings ordering
 * and question review so the two can never drift apart.
 *
 * Standings respect the server-stored `rank` (ties keep their recorded
 * placement); score is only a tiebreak for rows missing a rank.
 */

export function MpStandingsList({
  standings,
  meId,
  showMeta = true,
}: {
  standings: MpMatchPlayer[];
  meId?: string | null;
  /** live match shows answered/total; history can hide it */
  showMeta?: boolean;
}) {
  const ordered = [...standings].sort(
    (a, b) => (a.rank ?? 999) - (b.rank ?? 999) || b.score - a.score,
  );
  return (
    <ol className="mp-results__list">
      {ordered.map((p, i) => (
        <li key={p.id} className={meId && p.id === meId ? "is-self" : ""}>
          <span className="mp-rank">#{p.rank ?? i + 1}</span>
          <span className="mp-name">{p.displayName ?? p.display_name}</span>
          <span className="mp-score">{p.score.toLocaleString()} pts</span>
          {showMeta && (
            <span className="mp-acc">
              {p.correct_count ?? 0}/{p.answered_count ?? 0}
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}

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
