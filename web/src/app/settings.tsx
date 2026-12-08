"use client";

import { useEffect, useState } from "react";
import type { HubState, Store } from "@/lib/types";
import { getLauncher } from "@/lib/launcher";
import { LATEST_LAUNCHER } from "@/lib/launcher-version";
import { AddPhone } from "./dialogs";
import type { Change } from "./hub";
import { Ingredients, useIngredients } from "./ingredients";
import { Menu } from "./rail";
import { Stores } from "./stores";

type SettingsProps = {
  kind: "tablet" | "phone";
  stores: Store[];
  offline: boolean;
  change: Change;
  onSaved: (state: HubState) => void;
};

export function Settings({ kind, stores, offline, change, onSaved }: SettingsProps) {
  const [ingredients, saveIngredient] = useIngredients();
  const [addingPhone, setAddingPhone] = useState(false);
  return (
    <main className={`screen settings ${kind === "tablet" ? "with-rail" : "with-tabs"}`}>
      <Menu kind={kind} current="settings" />
      <header className="apps-header">
        <button className="button no-rail" onClick={() => window.history.back()}>
          Home
        </button>
        <h1>Settings</h1>
      </header>
      {offline && (
        <p className="offline" role="status">
          Can’t reach Home Hub
        </p>
      )}
      <Stores stores={stores} ingredients={ingredients} change={change} onSaved={onSaved} />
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
      <Ingredients stores={stores} ingredients={ingredients} save={saveIngredient} />
      {addingPhone && <AddPhone onClose={() => setAddingPhone(false)} />}
    </main>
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
