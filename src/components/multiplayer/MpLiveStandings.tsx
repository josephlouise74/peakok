"use client";

import { useEffect, useState } from "react";
import { ChevronRight } from "lucide-react";
import type { MpMatchPlayer } from "../../game/mpApi";

/** Human label for a match-player terminal/live status in standings. */
export function matchStatusLabel(status: string | undefined): string | null {
  switch (status) {
    case "finished":
      return "Finished";
    case "surrendered":
      return "Surrendered";
    case "forfeited":
      return "Forfeited";
    case "disconnected":
      return "Disconnected";
    default:
      return null;
  }
}

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia(query).matches : true,
  );
  useEffect(() => {
    const mq = window.matchMedia(query);
    const onChange = () => setMatches(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [query]);
  return matches;
}

/**
 * Live in-match standings. Order is the server's broadcast order (score
 * desc) — position is a provisional rank until finalizeMatch assigns
 * official placements to finishers only.
 *
 * While `collapsible` is set (active play) the list can be folded away so it
 * never pushes the question off-screen on narrow viewports: open by default
 * on wide screens, closed on mobile until the header is tapped.
 */
export function MpLiveStandings({
  standings,
  meId,
  questionCount,
  answeringNames,
  collapsible = false,
}: {
  standings: MpMatchPlayer[];
  meId?: string | null;
  questionCount: number;
  answeringNames: string[];
  collapsible?: boolean;
}) {
  const wide = useMediaQuery("(min-width: 40rem)");
  const [userOpen, setUserOpen] = useState<boolean | null>(null);
  const open = collapsible ? (userOpen ?? wide) : true;

  return (
    <aside className="mp-standings" aria-label="Live standings">
      {collapsible ? (
        <button
          type="button"
          className="mp-standings__toggle"
          aria-expanded={open}
          onClick={() => setUserOpen(!open)}
        >
          <span>Standings</span>
          <span className="mp-standings__count">{standings.length}</span>
          <ChevronRight size={14} aria-hidden="true" className={open ? "is-open" : ""} />
        </button>
      ) : (
        <h2>Standings</h2>
      )}
      {open && (
        <ol>
          {standings.map((p, i) => {
            const statusLabel = matchStatusLabel(p.status);
            const name = p.displayName ?? p.display_name ?? "";
            return (
              <li key={p.id} className={p.id === meId ? "is-self" : ""}>
                <span>
                  {i + 1}. {name}
                  {statusLabel && <em className="mp-status"> {statusLabel}</em>}
                  {answeringNames.includes(name) && (
                    <em className="mp-answering" title="answering…">
                      {" "}
                      · locked in
                    </em>
                  )}
                </span>
                <span className="mp-standing__meta">
                  {p.score.toLocaleString()} pts · {p.answered_count ?? 0}/{questionCount} ·{" "}
                  {p.correct_count ?? 0}✓
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </aside>
  );
}
