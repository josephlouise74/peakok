// Tiny WebAudio synth — oscillators only, no audio files.
// The AudioContext is created lazily on first play so no audio is produced
// before the user's first gesture (browser autoplay policy).

export type SfxName = "correct" | "combo" | "wrong" | "roundClear" | "gameOver";

let audioContext: AudioContext | null = null;
let muted = false;

export function setSfxMuted(value: boolean): void {
  muted = value;
}

function getContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioContext) {
    try {
      audioContext = new Ctor();
    } catch {
      return null;
    }
  }
  if (audioContext.state === "suspended") {
    void audioContext.resume().catch(() => undefined);
  }
  return audioContext;
}

interface ToneOptions {
  freq: number;
  startOffset?: number;
  duration?: number;
  type?: OscillatorType;
  volume?: number;
}

function tone(ctx: AudioContext, { freq, startOffset = 0, duration = 0.12, type = "sine", volume = 0.15 }: ToneOptions) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const start = ctx.currentTime + startOffset;
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(volume, start + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain).connect(ctx.destination);
  osc.start(start);
  osc.stop(start + duration + 0.05);
}

export function playSfx(name: SfxName, combo = 0): void {
  if (muted) return;
  const ctx = getContext();
  if (!ctx) return;
  try {
    switch (name) {
      case "correct":
        tone(ctx, { freq: 660, duration: 0.1 });
        tone(ctx, { freq: 880, startOffset: 0.08, duration: 0.14 });
        break;
      case "combo": {
        // pitch climbs with combo, capped so it stays pleasant
        const base = 700 + Math.min(combo, 20) * 30;
        tone(ctx, { freq: base, duration: 0.09, type: "triangle" });
        tone(ctx, { freq: base * 1.5, startOffset: 0.06, duration: 0.12, type: "triangle" });
        break;
      }
      case "wrong":
        tone(ctx, { freq: 160, duration: 0.25, type: "triangle", volume: 0.2 });
        tone(ctx, { freq: 110, startOffset: 0.05, duration: 0.25, type: "sine", volume: 0.18 });
        break;
      case "roundClear":
        [523, 659, 784, 1047].forEach((freq, index) =>
          tone(ctx, { freq, startOffset: index * 0.09, duration: 0.18 }),
        );
        break;
      case "gameOver":
        [392, 330, 262].forEach((freq, index) =>
          tone(ctx, { freq, startOffset: index * 0.12, duration: 0.22, type: "triangle" }),
        );
        break;
    }
  } catch {
    // audio is decorative — never let it break the game
  }
}
