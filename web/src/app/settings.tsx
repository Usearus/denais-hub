"use client";

import { useEffect, useState } from "react";
import { canVibrate, haptic, setVibration, vibrationOn } from "@/lib/haptics";
import type { HubState, Store } from "@/lib/types";
import { getLauncher } from "@/lib/launcher";
import { LATEST_LAUNCHER } from "@/lib/launcher-version";
import { AddPhone } from "./dialogs";
import type { Change } from "./hub";
import { Ingredients, useIngredients } from "./ingredients";
import { Icon } from "./meals";
import { Back } from "./rail";
import { Stores } from "./stores";

type SettingsProps = {
  /** "stores", "ingredients", or the list of them. */
  page?: string;
  kind: "tablet" | "phone";
  stores: Store[];
  offline: boolean;
  change: Change;
  onSaved: (state: HubState) => void;
};

export function Settings({ page, kind, stores, offline, change, onSaved }: SettingsProps) {
  const [ingredients, saveIngredient] = useIngredients();
  const [addingPhone, setAddingPhone] = useState(false);
  const notice = offline && (
    <p className="offline" role="status">
      Can’t reach Home Hub
    </p>
  );

  if (page) {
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

  return (
    <main className="screen settings">
      {notice}
      <header className="apps-header">
        <Back />
        <h1>Settings</h1>
      </header>
      <section className="card">
        <PageRow page="stores" name="Stores" count={stores.length} />
        <PageRow page="ingredients" name="Ingredients" count={ingredients?.length} />
      </section>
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

function PageRow({ page, name, count }: { page: string; name: string; count?: number }) {
  return (
    <button className="setting page-row" onClick={() => (window.location.hash = `settings/${page}`)}>
      <h2>{name}</h2>
      <span className="count">{count}</span>
      <Icon path="M9.5 6l6 6-6 6" />
    </button>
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
