"use client";

import { useEffect, useState } from "react";
import {
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from "motion/react";
import { Volume2 } from "lucide-react";
import { speakJapanese } from "../game/speech";
import { MASTERY_MAX_LEVEL } from "../game/mastery";
import type { QuizQuestion } from "../types";

export interface FlashcardCardProps {
  question: QuizQuestion;
  /** next card in the queue — rendered as a peek card behind this one */
  nextQuestion?: QuizQuestion | null;
  /** front or back face showing (includes committed reveal) */
  flipped: boolean;
  /** back is showing, round live — horizontal swipe grades */
  canSwipe: boolean;
  /** tap/click flips (flip mode only, round live) */
  canFlip: boolean;
  /** grade direction for the fly-off exit: 1 = right/Got it, -1 = left/Again */
  exitDirection: 1 | -1 | null;
  /** item mastery level 0–MASTERY_MAX_LEVEL shown as pips on the back face */
  masteryLevel?: number | null;
  onTapFlip: () => void;
  onSwipeGrade: (correct: boolean) => void;
}

const SWIPE_COMMIT_PX = 100;
const SWIPE_COMMIT_VELOCITY = 500; // px/s
const EXIT_MS = 250;

function SoundButton({ speak }: { speak: string }) {
  return (
    <button
      type="button"
      className="icon-button flashcard-face__audio"
      aria-label="Play pronunciation"
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.stopPropagation();
        speakJapanese(speak);
      }}
    >
      <Volume2 size={22} aria-hidden="true" />
    </button>
  );
}

/** Top row inside each face — reserves layout space for the 44px sound
 *  button so it can never overlap the glyph, regardless of card size. */
function FaceTop({ speak }: { speak?: string }) {
  if (!speak) return null;
  return (
    <div className="flashcard-face__top">
      <SoundButton speak={speak} />
    </div>
  );
}

function CardBack({ question, masteryLevel }: { question: QuizQuestion; masteryLevel?: number | null }) {
  const card = question.card;
  return (
    <div className="flashcard-back">
      {masteryLevel != null && (
        <p
          className="flashcard-back__mastery"
          role="img"
          aria-label={`Mastery level ${masteryLevel} of ${MASTERY_MAX_LEVEL}`}
        >
          {Array.from({ length: MASTERY_MAX_LEVEL }, (_, index) => (
            <span
              key={index}
              className={`flashcard-back__pip${index < masteryLevel ? " is-filled" : ""}`}
              aria-hidden="true"
            />
          ))}
        </p>
      )}
      {card ? (
        <>
          {card.category && <p className="flashcard-back__tag">{card.category}</p>}
          {card.answerGlyph && (
            <p className="flashcard-back__glyph font-kana" lang="ja">
              {card.answerGlyph}
            </p>
          )}
          {card.answerNote && <p className="flashcard-back__note">{card.answerNote}</p>}
          {card.readings.length > 0 && (
            <p className="flashcard-back__readings">
              {card.readings.join(" · ")}
              {card.readingsKana && card.readingsKana.length > 0 && (
                <span className="flashcard-back__kana font-kana" lang="ja">
                  {" "}({card.readingsKana.join(" · ")})
                </span>
              )}
            </p>
          )}
          {card.meanings.length > 0 && (
            <p className="flashcard-back__meanings">{card.meanings.join("; ")}</p>
          )}
          {card.example && (
            <div className="flashcard-back__example">
              <p className="flashcard-back__example-word font-kana" lang="ja">
                {card.example.word}
                <span className="flashcard-back__example-reading"> {card.example.reading}</span>
              </p>
              <p className="flashcard-back__example-meaning">{card.example.meaning}</p>
            </div>
          )}
        </>
      ) : (
        <p className="flashcard-back__meanings">{question.answerLabel}</p>
      )}
    </div>
  );
}

export function FlashcardCard({
  question,
  nextQuestion,
  flipped,
  canSwipe,
  canFlip,
  exitDirection,
  masteryLevel,
  onTapFlip,
  onSwipeGrade,
}: FlashcardCardProps) {
  const reduceMotion = useReducedMotion();
  const [dragging, setDragging] = useState(false);
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-180, 180], reduceMotion ? [0, 0] : [-8, 8]);
  const againOpacity = useTransform(x, [-120, -30], [1, 0]);
  const gotitOpacity = useTransform(x, [30, 120], [0, 1]);

  // fly-off exit once the grade commits (opacity handled by `animate`);
  // reduced motion skips the horizontal flight entirely
  useEffect(() => {
    if (exitDirection === null || reduceMotion) return;
    const distance = exitDirection * Math.max(window.innerWidth, 480);
    void animate(x, distance, { duration: EXIT_MS / 1000, ease: "easeIn" });
  }, [exitDirection, reduceMotion, x]);

  const faceMotion = (isBack: boolean) => {
    if (!reduceMotion) return { opacity: 1, visibility: "visible" as const };
    const show = flipped === isBack;
    return {
      opacity: show ? 1 : 0,
      visibility: (show ? "visible" : "hidden") as "visible" | "hidden",
    };
  };

  const handleDragEnd = (_event: unknown, info: { offset: { x: number }; velocity: { x: number } }) => {
    const dx = info.offset.x;
    if (Math.abs(dx) > SWIPE_COMMIT_PX || Math.abs(info.velocity.x) > SWIPE_COMMIT_VELOCITY) {
      const direction = dx >= 0 ? 1 : -1;
      onSwipeGrade(direction === 1);
    }
  };

  return (
    <div className="flashcard-stack">
      {/* far stack card — pure depth cue, always present so the deck reads
          as a stack even on the last card of a session */}
      <div className="flashcard-peek flashcard-peek--far" aria-hidden="true">
        <div className="flashcard-peek__card" />
      </div>
      {nextQuestion && (
        <div className="flashcard-peek" aria-hidden="true">
          <div className="flashcard-peek__card">
            <p className="flashcard-peek__tag">{nextQuestion.promptHint ?? "Up next"}</p>
            <p className="flashcard-peek__glyph font-kana" lang="ja">
              {nextQuestion.prompt}
            </p>
          </div>
        </div>
      )}

      <motion.div
        className={`flashcard-scene${dragging ? " flashcard-scene--dragging" : ""}`}
        style={{ x, rotate }}
        drag={canSwipe ? "x" : false}
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={0.55}
        dragMomentum={false}
        onDragStart={() => setDragging(true)}
        onDragEnd={(event, info) => {
          setDragging(false);
          handleDragEnd(event, info);
        }}
        onTap={canFlip ? onTapFlip : undefined}
        initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
        animate={{
          opacity: exitDirection !== null ? 0 : 1,
          scale: reduceMotion || exitDirection === null ? 1 : 0.9,
        }}
        transition={{
          duration: exitDirection !== null ? EXIT_MS / 1000 : 0.3,
          ease: "easeOut",
        }}
        role="button"
        aria-pressed={flipped}
        aria-label={flipped ? "Flashcard answer shown — activate to flip back" : "Flashcard — activate to flip"}
      >
        <motion.div className="flashcard-tint flashcard-tint--again" style={{ opacity: againOpacity }} aria-hidden="true" />
        <motion.div className="flashcard-tint flashcard-tint--gotit" style={{ opacity: gotitOpacity }} aria-hidden="true" />

        <motion.div
          className={`flashcard-inner${flipped ? " is-flipped" : ""}${reduceMotion ? " is-flat" : ""}`}
          animate={{ rotateY: flipped && !reduceMotion ? 180 : 0 }}
          transition={
            reduceMotion
              ? { duration: 0.15 }
              : { type: "spring", stiffness: 260, damping: 26 }
          }
          style={{ transformStyle: "preserve-3d" }}
        >
          <motion.div
            className="flashcard-face flashcard-face--front"
            aria-hidden={flipped || undefined}
            animate={faceMotion(false)}
          >
            <FaceTop speak={question.speak} />
            <p className="flashcard-face__tag">{question.promptHint}</p>
            <p
              className="flashcard-face__glyph font-kana"
              lang="ja"
              aria-live="polite"
              aria-label={question.itemLabel}
            >
              {question.prompt}
            </p>
          </motion.div>
          <motion.div
            className="flashcard-face flashcard-face--back"
            aria-hidden={!flipped || undefined}
            animate={faceMotion(true)}
          >
            <FaceTop speak={question.speak} />
            <CardBack question={question} masteryLevel={masteryLevel} />
          </motion.div>
        </motion.div>
      </motion.div>
    </div>
  );
}
