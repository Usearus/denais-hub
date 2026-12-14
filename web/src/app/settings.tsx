"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { canVibrate, haptic, setVibration, vibrationOn } from "@/lib/haptics";
import type { HubState, Profile, Store } from "@/lib/types";
import { getLauncher } from "@/lib/launcher";
import { LATEST_LAUNCHER } from "@/lib/launcher-version";
import { AddPhone } from "./dialogs";
import type { Change } from "./hub";
import { Ingredients, useIngredients } from "./ingredients";
import { Back } from "./rail";
import { Avatar } from "./sign-in";
import { Stores } from "./stores";

type ManageProps = {
  page: string;
  stores: Store[];
  offline: boolean;
  change: Change;
  onSaved: (state: HubState) => void;
};

/** Stores or Ingredients, reached from Shop's More menu. */
export function Manage({ page, stores, offline, change, onSaved }: ManageProps) {
  const [ingredients, saveIngredient] = useIngredients();
  const notice = offline && (
    <p className="offline" role="status">
      Can’t reach Home Hub
    </p>
  );

  return (
    <main className="screen settings">
      {notice}
      {page === "stores" ? (
        <Stores stores={stores} ingredients={ingredients} change={change} onSaved={onSaved} />
      ) : (
        <Ingredients stores={stores} ingredients={ingredients} save={saveIngredient} />
      )}
    </main>
  );
}

type SettingsProps = {
  kind: "tablet" | "phone";
  /** Whoever is signed in on this phone; the tablet has nobody. */
  profile: Profile | null;
  offline: boolean;
  /** Reloads everything, which after signing out shows the sign-in screen. */
  onSignedOut: () => Promise<void>;
};

/** You, then this device, then what only the tablet can do. Reached from the top of Today. */
export function Settings({ kind, profile, offline, onSignedOut }: SettingsProps) {
  const [addingPhone, setAddingPhone] = useState(false);
  const [error, setError] = useState("");
  const notice = offline && (
    <p className="offline" role="status">
      Can’t reach Home Hub
    </p>
  );

  async function signOut() {
    try {
      await api("sign-out", {});
      window.history.back();
      await onSignedOut();
    } catch {
      setError("Can’t reach Home Hub");
    }
  }

  return (
    <main className="screen settings">
      {notice}
      <header className="apps-header">
        <Back />
        <h1>Settings</h1>
      </header>
      {profile && (
        <section className="card">
          <div className="setting you">
            <span className="who">
              <Avatar profile={profile} />
              <h2>{profile.name}</h2>
            </span>
            <button className="button" onClick={signOut}>
              Sign out
            </button>
          </div>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </section>
      )}
      <Vibration />
      {/* Only the tablet may let a new phone in. */}
      {kind === "tablet" && (
        <section className="card">
          <div className="setting">
            <h2>Phones</h2>
            <button className="button" onClick={() => setAddingPhone(true)}>
              Add phone
            </button>
          </div>
          <UpdateApp />
        </section>
      )}
      {addingPhone && <AddPhone onClose={() => setAddingPhone(false)} />}
    </main>
  );
}

/** Per device. Hidden where the device can't vibrate, like an iPhone. */
function Vibration() {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => setOn(canVibrate() ? vibrationOn() : null), []);
  if (on === null) return null;
  return (
    <section className="card">
      <label className="setting">
        <h2>Vibration</h2>
        <input
          type="checkbox"
          role="switch"
          className="toggle"
          checked={on}
          onChange={(event) => {
            setVibration(event.target.checked);
            setOn(event.target.checked);
            haptic("tick");
          }}
        />
      </label>
    </section>
  );
}

/** Only in the tablet launcher, from version 4 on. */
function UpdateApp() {
  const launcher = getLauncher();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const stopped = (event: Event) => {
      setBusy(false);
      setError((event as CustomEvent<string>).detail === "failed" ? "The update didn’t install. Try again." : "");
    };
    window.addEventListener("launcher-update", stopped);
    return () => window.removeEventListener("launcher-update", stopped);
  }, []);

  if (!launcher?.version || !launcher.update) return null;
  const current = launcher.version() >= LATEST_LAUNCHER;

  return (
    <>
      <div className="setting">
        <h2>Tablet app</h2>
        <button
          className={current ? "button" : "button primary"}
          disabled={current || busy}
          onClick={() => {
            setBusy(true);
            setError("");
            getLauncher()?.update?.();
          }}
        >
          {current ? "Up to date" : busy ? "Updating…" : "Update app"}
        </button>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
