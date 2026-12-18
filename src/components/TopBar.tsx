"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BarChart3,
  Ellipsis,
  Flame,
  Heart,
  Monitor,
  Moon,
  ShieldCheck,
  Swords,
  Sun,
  UserRound,
  Volume2,
  VolumeX,
} from "lucide-react";
import { getDeck, SURVIVAL_MAX_LIVES, SURVIVAL_TARGET_CORRECT } from "../data/decks";
import { formatMs } from "../game/logic";
import type { AppAction, AppState } from "../types";

interface TopBarProps {
  state: AppState;
  dispatch: (action: AppAction) => void;
  isAdmin?: boolean;
}

function backAction(state: AppState): AppAction {
  switch (state.screen) {
    case "deck":
    case "study":
      return state.screen === "study"
        ? { type: "navigate", screen: "deck" }
        : { type: "exitToLobby" };
    case "typer":
      return { type: "navigate", screen: "deck" };
    case "packs":
      return { type: "navigate", screen: "deck" };
    case "learn":
      return state.learnSource === "custom"
        ? { type: "navigate", screen: "customSet" }
        : { type: "navigate", screen: "packs" };
    case "customSet":
      return { type: "navigate", screen: "deck" };
    case "survivalSetup":
      return { type: "navigate", screen: "deck" };
    case "flashcardSetup":
      return state.flashcardFrom === "deck"
        ? { type: "navigate", screen: "deck" }
        : state.flashcardFrom === "jlpt"
          ? { type: "navigate", screen: "jlptN5" }
          : { type: "exitToLobby" };
    case "flashcards":
    case "quiz":
    case "survival":
    case "mpPractice":
    case "mpPracticeDone":
    case "summary":
      return { type: "exitToLobby" };
    case "progress":
      return { type: "exitToLobby" };
    case "history":
    case "mistakes":
    case "mpStats":
    case "mpMistakes":
    case "account":
      return { type: "navigate", screen: "progress" };
    case "mpHistory":
      return { type: "navigate", screen: "history" };
    case "adminUser":
      return { type: "navigate", screen: "admin" };
    case "adminSession":
      return { type: "navigate", screen: state.adminUserId ? "adminUser" : "admin" };
    case "admin":
      return { type: "exitToLobby" };
    case "session":
      return { type: "navigate", screen: "history" };
    default:
      return { type: "exitToLobby" };
  }
}

function showBack(state: AppState): boolean {
  return state.screen !== "lobby";
}

function progressLabel(state: AppState): string {
  if (state.mode === "survival") {
    return `Correct ${state.correctCount}/${SURVIVAL_TARGET_CORRECT}`;
  }
  if (state.mode === "flashcards") {
    return `Card ${state.currentIndex + 1}/${state.questions.length}`;
  }
  return `Question ${state.currentIndex + 1}/${state.questions.length}`;
}

function progressRatio(state: AppState): number {
  if (state.questions.length === 0) return 0;
  if (state.mode === "survival") {
    return Math.min(1, state.correctCount / SURVIVAL_TARGET_CORRECT);
  }
  return Math.min(1, state.answeredCount / state.questions.length);
}

const THEME_OPTIONS = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
] as const;

/** Tweens the displayed score toward `target` so chip digits count up
 *  instead of jumping. */
function useCountUp(target: number, duration = 320): number {
  const [value, setValue] = useState(target);
  const prev = useRef(target);

  useEffect(() => {
    const from = prev.current;
    prev.current = target;
    if (from === target) {
      setValue(target);
      return;
    }
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setValue(Math.round(from + (target - from) * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);

  return value;
}

function TopBarMenu({ state, dispatch, isAdmin }: TopBarProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div className="topbar__menu" ref={rootRef}>
      <button
        type="button"
        className="icon-button"
        aria-label="Menu"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((value) => !value)}
      >
        <Ellipsis size={20} aria-hidden="true" />
      </button>
      {open && (
        <div className="topbar__menu-panel" role="menu" aria-label="Menu">
          <div className="topbar__menu-group" role="group" aria-label="Account">
            <span className="topbar__menu-label">Account</span>
            <button
              type="button"
              role="menuitem"
              className="topbar__menu-item"
              onClick={() => {
                setOpen(false);
                dispatch({ type: "navigate", screen: "account" });
              }}
            >
              <UserRound size={18} aria-hidden="true" />
              <span>My Profile</span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="topbar__menu-item"
              onClick={() => {
                setOpen(false);
                dispatch({ type: "navigate", screen: "progress" });
              }}
            >
              <BarChart3 size={18} aria-hidden="true" />
              <span>Progress</span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="topbar__menu-item"
              onClick={() => {
                setOpen(false);
                dispatch({ type: "navigate", screen: "multiplayer" });
              }}
            >
              <Swords size={18} aria-hidden="true" />
              <span>Multiplayer</span>
            </button>
            {isAdmin && (
              <button
                type="button"
                role="menuitem"
                className="topbar__menu-item"
                onClick={() => {
                  setOpen(false);
                  dispatch({ type: "openAdmin" });
                }}
              >
                <ShieldCheck size={18} aria-hidden="true" />
                <span>Admin Dashboard</span>
              </button>
            )}
          </div>
          <div className="topbar__menu-sep" role="separator" />
          <div className="topbar__menu-group" role="group" aria-label="Preferences">
            <span className="topbar__menu-label">Preferences</span>
            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={state.soundOn}
              className="topbar__menu-item"
              onClick={() => dispatch({ type: "toggleSound" })}
            >
              {state.soundOn ? (
                <Volume2 size={18} aria-hidden="true" />
              ) : (
                <VolumeX size={18} aria-hidden="true" />
              )}
              <span>Sound {state.soundOn ? "on" : "off"}</span>
            </button>
            <div className="topbar__menu-themes" role="group" aria-label="Theme">
              {THEME_OPTIONS.map(({ value, label, icon: Icon }) => (
                <button
                  key={value}
                  type="button"
                  className={`topbar__menu-theme${state.theme === value ? " is-active" : ""}`}
                  aria-pressed={state.theme === value}
                  onClick={() => dispatch({ type: "setTheme", theme: value })}
                >
                  <Icon size={16} aria-hidden="true" />
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="topbar__menu-sep" role="separator" />
          <div className="topbar__menu-group" role="group" aria-label="References">
            <span className="topbar__menu-label">References</span>
            <Link
              href="/learn/hiragana"
              className="topbar__menu-item topbar__menu-item--link"
              role="menuitem"
              onClick={() => setOpen(false)}
            >
              Hiragana chart
            </Link>
            <Link
              href="/learn/katakana"
              className="topbar__menu-item topbar__menu-item--link"
              role="menuitem"
              onClick={() => setOpen(false)}
            >
              Katakana chart
            </Link>
            <Link
              href="/learn/kanji-n5"
              className="topbar__menu-item topbar__menu-item--link"
              role="menuitem"
              onClick={() => setOpen(false)}
            >
              JLPT N5 kanji list
            </Link>
          </div>
          <div className="topbar__menu-sep" role="separator" />
          <div className="topbar__menu-group" role="group" aria-label="About">
            <span className="topbar__menu-label">About</span>
            <Link
              href="/about"
              className="topbar__menu-item topbar__menu-item--link"
              role="menuitem"
              onClick={() => setOpen(false)}
            >
              About Osup Nihongo
            </Link>
            <Link
              href="/contact"
              className="topbar__menu-item topbar__menu-item--link"
              role="menuitem"
              onClick={() => setOpen(false)}
            >
              Contact
            </Link>
          </div>
          <div className="topbar__menu-sep" role="separator" />
          <div className="topbar__menu-group" role="group" aria-label="Legal">
            <span className="topbar__menu-label">Legal</span>
            <Link
              href="/privacy"
              className="topbar__menu-item topbar__menu-item--link"
              role="menuitem"
              onClick={() => setOpen(false)}
            >
              Privacy Policy
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

export function TopBar({ state, dispatch, isAdmin }: TopBarProps) {
  const inRound =
    state.screen === "quiz" ||
    state.screen === "survival" ||
    state.screen === "flashcards" ||
    state.screen === "mpPractice";
  const deck = state.deckId ? getDeck(state.deckId) : null;
  const scoreDisplay = useCountUp(state.score);

  return (
    <header className="topbar">
      <div className="topbar__row topbar__row--main">
        <div className="topbar__left">
          {showBack(state) && (
            <button
              type="button"
              className="icon-button"
              aria-label="Back"
              onClick={() => dispatch(backAction(state))}
            >
              <ArrowLeft size={20} aria-hidden="true" />
            </button>
          )}
          {deck && state.screen !== "lobby" && (
            <span className="deck-badge" style={{ borderColor: `var(${deck.colorToken})` }}>
              <span className="deck-badge__dot" style={{ background: `var(${deck.colorToken})` }} />
              {deck.nativeName}
            </span>
          )}
        </div>

        {inRound && (
          <div className="topbar__progress">
            <span className="topbar__progress-label">{progressLabel(state)}</span>
            <span className="topbar__progress-track" aria-hidden="true">
              <span
                className="topbar__progress-fill"
                style={{ width: `${Math.round(progressRatio(state) * 100)}%` }}
              />
            </span>
          </div>
        )}

        <div className="topbar__right">
          {inRound && state.mode === "survival" ? (
            <div className="hud-stat hud-stat--hearts" aria-label={`${state.lives} lives left`}>
              {Array.from({ length: state.roundConfig?.lives ?? SURVIVAL_MAX_LIVES }, (_, i) => (
                <Heart
                  key={i}
                  size={18}
                  aria-hidden="true"
                  className={i < state.lives ? "heart heart--full" : "heart heart--empty"}
                  fill={i < state.lives ? "currentColor" : "none"}
                />
              ))}
            </div>
          ) : inRound ? (
            <div className="hud-stat">
              <span>Time</span>
              <strong>{formatMs(state.elapsedMs)}</strong>
            </div>
          ) : null}
          <TopBarMenu state={state} dispatch={dispatch} isAdmin={isAdmin} />
        </div>
      </div>

      {inRound && (
        <div className="topbar__row topbar__row--chips">
          <span className="hud-stat hud-stat--score" aria-label={`Score ${state.score}`}>
            <span>Score</span>
            <strong key={state.score} className="hud-stat__pop">
              {scoreDisplay}
            </strong>
          </span>
          <span className="hud-stat hud-stat--combo">
            <Flame size={16} aria-hidden="true" />
            <strong key={state.combo} className={state.combo >= 3 ? "hud-stat__combo-fire" : ""}>
              {state.combo}
            </strong>
          </span>
        </div>
      )}
    </header>
  );
}
