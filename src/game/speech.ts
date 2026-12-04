/** Speak Japanese text via speechSynthesis. Silent no-op when unavailable. */
export function speakJapanese(text: string): void {
  if (typeof window === "undefined" || typeof window.speechSynthesis === "undefined") return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "ja-JP";
    utterance.rate = 0.9;
    window.speechSynthesis.speak(utterance);
  } catch {
    // TTS is best-effort
  }
}
