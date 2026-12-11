"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { haptic } from "@/lib/haptics";
import type { Profile } from "@/lib/types";

/** First time on a new device. The tablet's QR code fills the code in by itself. */
export function Pair({ onDone }: { onDone: () => Promise<void> }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const started = useRef(false);

  async function pair(value: string) {
    setBusy(true);
    setError("");
    try {
      const { paired } = await api<{ paired: boolean }>("pair", { code: value });
      if (paired) await onDone();
      else setError("That code didn’t work.");
    } catch {
      setError("Can’t reach Home Hub");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    const scanned = window.location.hash.match(/^#pair=([A-Z0-9]+)$/)?.[1];
    if (!scanned || started.current) return;
    started.current = true;
    window.history.replaceState(null, "", "/");
    setCode(scanned);
    pair(scanned);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <main className="screen gate">
      <h1>Home Hub</h1>
      <form
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          if (code.trim()) pair(code);
        }}
      >
        <label htmlFor="code">Setup code</label>
        <input
          id="code"
          className="input"
          value={code}
          onChange={(event) => setCode(event.target.value.toUpperCase())}
          maxLength={12}
          autoCapitalize="characters"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
        />
        <p className="error" role="alert">
          {error}
        </p>
        <button className="button primary" disabled={busy || !code.trim()}>
          Connect
        </button>
      </form>
    </main>
  );
}

const messages: Record<string, string> = {
  wrong: "That code didn’t match. Try again.",
  locked: "Too many tries. Try again in 15 minutes.",
};

export function SignIn({ profiles, onDone }: { profiles: Profile[]; onDone: () => Promise<void> }) {
  const [profileId, setProfileId] = useState(profiles[0]?.id);
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");

  async function press(digit: string) {
    if (pin.length >= 4) return;
    const next = pin + digit;
    setPin(next);
    setError("");
    if (next.length < 4) return;
    try {
      const { result } = await api<{ result: string }>("sign-in", { profileId, pin: next });
      if (result in messages) {
        haptic("reject");
        setError(messages[result]);
      }
      else await onDone();
    } catch {
      setError("Can’t reach Home Hub");
    }
    setPin("");
  }

  return (
    <main className="screen gate">
      <h1>Who’s this?</h1>
      <div className="people">
        {profiles.map((profile) => (
          <button
            key={profile.id}
            className="person"
            aria-pressed={profile.id === profileId}
            disabled={pin.length === 4}
            onClick={() => {
              setProfileId(profile.id);
              setPin("");
              setError("");
            }}
          >
            <Avatar profile={profile} />
            {profile.name}
          </button>
        ))}
      </div>
      <p className="error" role="alert">
        {error}
      </p>
      <div className="dots" role="img" aria-label={`${pin.length} of 4 digits`}>
        {[0, 1, 2, 3].map((i) => (
          <i key={i} className={i < pin.length ? "on" : undefined} />
        ))}
      </div>
      <div className="keypad">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"].map((digit) => (
          <button key={digit} onClick={() => press(digit)}>
            {digit}
          </button>
        ))}
        <button className="delete" aria-label="Delete" onClick={() => pin.length < 4 && setPin(pin.slice(0, -1))}>
          <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" aria-hidden>
            <path d="M9 5h11a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H9l-6-7zM12 9.5l5 5M17 9.5l-5 5" />
          </svg>
        </button>
      </div>
    </main>
  );
}

export function Avatar({ profile }: { profile: Profile }) {
  return (
    <span
      className="avatar"
      style={{ background: `var(--hh-tint-${profile.color}-fill)`, color: `var(--hh-tint-${profile.color}-text)` }}
      aria-hidden
    >
      {profile.name[0]}
    </span>
  );
}
