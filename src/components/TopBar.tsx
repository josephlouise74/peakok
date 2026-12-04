"use client";

import { ArrowLeft, Flame, Heart, Moon, Sun, Volume2, VolumeX } from "lucide-react";
import { getDeck } from "../data/decks";
import { formatMs } from "../game/logic";
import { useIsDark } from "../game/theme";
import type { AppAction, AppState } from "../types";

interface TopBarProps {
  state: AppState;
  dispatch: (action: AppAction) => void;
}

function backAction(state: AppState): AppAction {
  switch (state.screen) {
    case "deck":
    case "study":
      return state.screen === "study" ? { type: "navigate", screen: "deck" } : { type: "exitToLobby" };
    case "typer":
      return { type: "navigate", screen: "deck" };
    case "quiz":
    case "survival":
    case "summary":
      return { type: "exitToLobby" };
    default:
      return { type: "exitToLobby" };
  }
}

function showBack(state: AppState): boolean {
  return state.screen !== "lobby";
}

export function TopBar({ state, dispatch }: TopBarProps) {
  const inRound = state.screen === "quiz" || state.screen === "survival";
  const deck = state.deckId ? getDeck(state.deckId) : null;
  const isDark = useIsDark();

  return (
    <header className="topbar">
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
        <div className="topbar__stats">
          <div className="hud-stat">
            <span>Score</span>
            <strong key={state.score} className="hud-stat__pop">{state.score}</strong>
          </div>
          <div className="hud-stat hud-stat--combo">
            <Flame size={16} aria-hidden="true" />
            <strong key={state.combo} className={state.combo >= 3 ? "hud-stat__combo-fire" : ""}>
              {state.combo}
            </strong>
          </div>
          {state.mode === "survival" ? (
            <div className="hud-stat hud-stat--hearts" aria-label={`${state.lives} lives left`}>
              {Array.from({ length: 3 }, (_, i) => (
                <Heart
                  key={i}
                  size={18}
                  aria-hidden="true"
                  className={i < state.lives ? "heart heart--full" : "heart heart--empty"}
                  fill={i < state.lives ? "currentColor" : "none"}
                />
              ))}
            </div>
          ) : (
            <div className="hud-stat">
              <span>Time</span>
              <strong>{formatMs(state.elapsedMs)}</strong>
            </div>
          )}
        </div>
      )}

      <div className="topbar__right">
        <button
          type="button"
          className="icon-button"
          aria-label={state.soundOn ? "Mute sound" : "Unmute sound"}
          aria-pressed={!state.soundOn}
          onClick={() => dispatch({ type: "toggleSound" })}
        >
          {state.soundOn ? <Volume2 size={20} aria-hidden="true" /> : <VolumeX size={20} aria-hidden="true" />}
        </button>
        <button
          type="button"
          className="icon-button"
          aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
          onClick={() => dispatch({ type: "setTheme", theme: isDark ? "light" : "dark" })}
        >
          {isDark ? <Sun size={20} aria-hidden="true" /> : <Moon size={20} aria-hidden="true" />}
        </button>
      </div>
    </header>
  );
}
