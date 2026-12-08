"use client";

import { useEffect, useState } from "react";
import { getLauncher } from "@/lib/launcher";
import { LATEST_LAUNCHER } from "@/lib/launcher-version";
import { AddPhone } from "./dialogs";

export function Settings() {
  const [addingPhone, setAddingPhone] = useState(false);
  return (
    <main className="screen">
      <header className="apps-header">
        <button className="button" onClick={() => window.history.back()}>
          Home
        </button>
        <h1>Settings</h1>
      </header>
      <section className="card">
        <div className="setting">
          <h2>Phones</h2>
          <button className="button" onClick={() => setAddingPhone(true)}>
            Add phone
          </button>
        </div>
        <UpdateApp />
      </section>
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
