"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Item } from "@/lib/items";
import { appIconUrl, getLauncher, listApps, type LauncherApp } from "@/lib/launcher";

const storeTints: Record<string, number> = { Costco: 1, Kroger: 2, "Farmers market": 3 };

export function Hub({ initialItems }: { initialItems: Item[] }) {
  const [items, setItems] = useState(initialItems);
  const [offline, setOffline] = useState(false);
  const [now, setNow] = useState<Date | null>(null);
  const [apps, setApps] = useState<LauncherApp[] | null>(null);
  const [showApps, setShowApps] = useState(false);
  // Bumped on every tap so a refresh that started earlier can't undo it.
  const edits = useRef(0);

  const refresh = useCallback(async () => {
    const started = edits.current;
    try {
      const res = await fetch("/api/items", { cache: "no-store", signal: AbortSignal.timeout(5000) });
      if (!res.ok) throw new Error();
      const next = (await res.json()) as Item[];
      if (started === edits.current) setItems(next);
      setOffline(false);
    } catch {
      setOffline(true);
    }
  }, []);

  useEffect(() => {
    const poll = setInterval(() => {
      if (!document.hidden) refresh();
    }, 10_000); // The tablet is always on, so this also sets how much of Vercel's free plan it uses.
    const onVisible = () => {
      if (!document.hidden) refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (getLauncher()) setApps(listApps());
    const sync = () => {
      const open = window.location.hash === "#apps" && getLauncher() !== null;
      if (open) setApps(listApps());
      setShowApps(open);
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  async function toggle(item: Item) {
    const checked = !item.checked;
    edits.current++;
    setItems((list) => list.map((i) => (i.id === item.id ? { ...i, checked } : i)));
    try {
      const res = await fetch("/api/items", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, checked }),
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) throw new Error();
    } catch {
      setItems((list) => list.map((i) => (i.id === item.id ? { ...i, checked: !checked } : i)));
      setOffline(true);
    } finally {
      edits.current++;
    }
  }

  if (showApps && apps) {
    return (
      <main className="screen">
        <header className="apps-header">
          <button className="button" onClick={() => window.history.back()}>
            Home
          </button>
          <h1>Apps</h1>
          <button className="button" onClick={() => getLauncher()?.exitToAndroid()}>
            Exit to Android
          </button>
        </header>
        <section className="card app-grid">
          {apps.map((app) => (
            <AppButton key={app.id} app={app} />
          ))}
        </section>
      </main>
    );
  }

  const left = items.filter((i) => !i.checked).length;
  const stores = [...new Set(items.map((i) => i.store))];

  return (
    <main className="screen home">
      <header className="clock">
        <p>{now?.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" }) ?? " "}</p>
        <time>{now?.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }).replace(/\s?[AP]M/, "") ?? " "}</time>
      </header>

      {offline && (
        <p className="offline" role="status">
          Can’t reach Home Hub
        </p>
      )}

      <section className="card shopping">
        <h1>Shopping</h1>
        <p className="summary">
          {left} left, {items.length - left} checked
        </p>
        {stores.map((store) => {
          const tint = storeTints[store] ?? 4;
          const rows = items.filter((i) => i.store === store);
          return (
            <div key={store} className="store">
              <h2 style={{ background: `var(--hh-store-${tint}-fill)`, color: `var(--hh-store-${tint}-text)` }}>
                <span>{store}</span>
                <span>{rows.filter((i) => !i.checked).length} left</span>
              </h2>
              {rows.map((item) => (
                <label key={item.id} className="row">
                  <input type="checkbox" checked={item.checked} onChange={() => toggle(item)} />
                  <span>
                    {item.name}
                    {item.count > 1 && ` (${item.count})`}
                  </span>
                </label>
              ))}
            </div>
          );
        })}
      </section>

      {apps && (
        <nav className="card dock" aria-label="Apps">
          {apps.slice(0, 4).map((app) => (
            <AppButton key={app.id} app={app} />
          ))}
          <button className="app" onClick={() => (window.location.hash = "apps")}>
            <span className="all-apps" aria-hidden>
              <i />
              <i />
              <i />
              <i />
            </span>
            <span>All apps</span>
          </button>
        </nav>
      )}
    </main>
  );
}

function AppButton({ app }: { app: LauncherApp }) {
  return (
    <button className="app" onClick={() => getLauncher()?.openApp(app.id)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={appIconUrl(app.id)} alt="" width={64} height={64} loading="lazy" />
      <span>{app.name}</span>
    </button>
  );
}
