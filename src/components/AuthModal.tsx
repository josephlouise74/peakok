"use client";

import { useState, type FormEvent } from "react";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { MailCheck, X } from "lucide-react";
import { isValidEmail, signInWithEmailOtp, signInWithGoogle } from "../game/auth";

interface AuthModalProps {
  open: boolean;
  /** False on builds without Supabase env vars — auth UI is hidden. */
  configured: boolean;
  /** Guest continuation — the app is fully playable without an account. */
  onDismiss: () => void;
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09C6.22 6.86 8.87 4.75 12 4.75z"
      />
    </svg>
  );
}

function AuthModalBody({ configured, onDismiss }: { configured: boolean; onDismiss: () => void }) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState<"google" | "email" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  async function handleGoogle() {
    if (busy) return;
    setBusy("google");
    setError(null);
    const result = await signInWithGoogle();
    if (result.error) {
      setError(result.error);
      setBusy(null);
    }
    // success → browser redirects to Google → /auth/callback → back to "/"
  }

  async function sendEmail(target: string) {
    if (busy) return;
    const normalized = target.trim().toLowerCase();
    if (!isValidEmail(normalized)) {
      setError("Enter a valid email address.");
      return;
    }
    setBusy("email");
    setError(null);
    const result = await signInWithEmailOtp(normalized);
    setBusy(null);
    if (result.error) {
      setError(result.error);
    } else {
      setSentTo(normalized);
    }
  }

  function handleEmail(event: FormEvent) {
    event.preventDefault();
    void sendEmail(email);
  }

  return (
    <>
      <DialogPrimitive.Close
        className="icon-button auth-dialog__close"
        aria-label="Close sign-in dialog"
      >
        <X size={18} aria-hidden="true" />
      </DialogPrimitive.Close>

      <div className="auth-dialog__brand">
        <span className="eyebrow">Pekok Nihongo</span>
        <DialogPrimitive.Title className="auth-dialog__title">
          Your Japanese learning journey starts here.
        </DialogPrimitive.Title>
        <DialogPrimitive.Description className="auth-dialog__lede">
          Sign in to sync your progress across devices — or keep playing as a guest.
        </DialogPrimitive.Description>
      </div>

      {sentTo ? (
        <div className="auth-dialog__sent" role="status">
          <MailCheck size={28} aria-hidden="true" />
          <p>
            Check your email — we sent a sign-in link to <strong>{sentTo}</strong>. Open it on this
            device to finish signing in.
          </p>
          <div className="auth-dialog__actions">
            <button
              type="button"
              className="btn-primary tactile"
              disabled={busy === "email"}
              onClick={() => void sendEmail(sentTo)}
            >
              {busy === "email" ? "Sending…" : "Resend link"}
            </button>
            <button
              type="button"
              className="btn-secondary tactile"
              onClick={() => {
                setSentTo(null);
                setError(null);
              }}
            >
              Use a different email
            </button>
          </div>
        </div>
      ) : !configured ? (
        <p className="auth-dialog__note" style={{ marginTop: "1.5rem" }}>
          Sign-in is unavailable in this build — you can keep playing as a guest.
        </p>
      ) : (
        <>
          <button
            type="button"
            className="btn-secondary tactile auth-dialog__google"
            disabled={busy !== null}
            onClick={() => void handleGoogle()}
          >
            <GoogleIcon />
            {busy === "google" ? "Redirecting…" : "Continue with Google"}
          </button>

          <div className="auth-dialog__divider" aria-hidden="true">
            <span />
            <span>or</span>
            <span />
          </div>

          {/* noValidate: email checks are handled by isValidEmail so errors
              render inline instead of the browser's native bubble */}
          <form className="auth-dialog__form" onSubmit={(e) => void handleEmail(e)} noValidate>
            <label className="auth-dialog__label" htmlFor="auth-email">
              Email
            </label>
            <input
              id="auth-email"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              required
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={busy !== null}
              className="auth-dialog__input"
            />
            {error && (
              <p className="auth-dialog__error" role="alert">
                {error}
              </p>
            )}
            <button type="submit" className="btn-primary tactile" disabled={busy !== null}>
              {busy === "email" ? "Sending…" : "Continue with Email"}
            </button>
          </form>
        </>
      )}

      <div className="auth-dialog__footer">
        <button type="button" className="auth-dialog__guest" onClick={onDismiss}>
          Continue as guest
        </button>
        <p className="auth-dialog__note">Playing never requires an account.</p>
      </div>
    </>
  );
}

export function AuthModal({ open, configured, onDismiss }: AuthModalProps) {
  return (
    <DialogPrimitive.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onDismiss();
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className="auth-overlay" />
        <DialogPrimitive.Popup className="auth-dialog" aria-modal="true">
          <AuthModalBody configured={configured} onDismiss={onDismiss} />
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
