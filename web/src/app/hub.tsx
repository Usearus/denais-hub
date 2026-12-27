"use client";

import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { changeScreen, useExitGhost } from "./motion";
import { Banner } from "./states";
import { Ambient, useAmbient } from "./ambient";
import { enqueue, QUEUEABLE, readQueue, writeQueue } from "@/lib/queue";
import { haptic } from "@/lib/haptics";
import { ApiError, api, serverBuild } from "@/lib/api";
import { dayOf } from "@/lib/days";
import { appIconUrl, getLauncher, listApps, type LauncherApp } from "@/lib/launcher";
import { goTo, readCreate, readManage, readRecipe, readTab } from "@/lib/nav";
import { type FullState, type HubState, type Item, type Store, STORE_COLORS } from "@/lib/types";
import { CreateList, type FromPlan } from "./create-list";
import { AddItem } from "./dialogs";
import { Icon, type SaveMeal, TodayMeals } from "./meals";
import { Plan, type PlanView } from "./plan";
import { Back, Menu } from "./rail";
import { Recipes } from "./recipes";
import { Manage, Settings } from "./settings";
import { Shopping } from "./shopping";
import { Avatar, Pair, SignIn } from "./sign-in";

export type Change = (action: string, body: unknown, optimistic: (state: FullState) => FullState) => Promise<boolean>;

export function Hub({ build, initialState }: { build: string; initialState: HubState }) {
  const [state, setState] = useState(initialState);
  const [offline, setOffline] = useState(false);
  // List changes saved on this device while offline, not sent yet.
  const [waiting, setWaiting] = useState(0);
  // Bumped on every change so a refresh that started earlier can't undo it.
  const edits = useRef(0);
  const sending = useRef(false);

  const refresh = useCallback(async () => {
    const started = edits.current;
    try {
      const next = await api<HubState>("state");
      // Changes still waiting would vanish if the server's list replaced this one.
      if (started === edits.current && !readQueue().length) setState(next);
      setOffline(false);
    } catch {
      setOffline(true);
    }
  }, []);

  /** Sends waiting list changes in order. Stops at the first that can't get through. */
  const send = useCallback(async () => {
    if (sending.current) return;
    sending.current = true;
    try {
      let queue = readQueue();
      while (queue.length) {
        try {
          await api<HubState>(queue[0].action, queue[0].body);
        } catch (error) {
          if (!(error instanceof ApiError)) break; // still offline
          // The server refused this one (say, the item is gone), so drop it.
        }
        queue = queue.slice(1);
        writeQueue(queue);
        setWaiting(queue.length);
      }
      if (!queue.length) edits.current++;
    } finally {
      sending.current = false;
    }
  }, []);

  useEffect(() => {
    const back = () => send().then(refresh);
    setWaiting(readQueue().length);
    if (readQueue().length) back(); // left from before the app was closed
    window.addEventListener("online", back);
    return () => window.removeEventListener("online", back);
  }, [send, refresh]);

  useEffect(() => {
    const ifVisible = async () => {
      if (document.hidden) return;
      await send();
      await refresh();
      // The tablet never closes the app, so pick up a new version when nothing is open.
      const busy = !/^(#plan|#shopping)?$/.test(window.location.hash) || document.querySelector("dialog[open], .popover, .toast, .gate");
      if (serverBuild && serverBuild !== build && !busy) window.location.reload();
    };
    // The tablet is always on, so this also sets how much of Vercel's free plan it uses.
    const poll = setInterval(ifVisible, 10_000);
    document.addEventListener("visibilitychange", ifVisible);
    return () => {
      clearInterval(poll);
      document.removeEventListener("visibilitychange", ifVisible);
    };
  }, [refresh, send, build]);

  /** Shows the change right away, then whatever the server saved. */
  const change: Change = async (action, body, optimistic) => {
    const mine = ++edits.current;
    setState((s) => (s.access === "full" ? optimistic(s) : s));
    const wait = () => {
      enqueue({ action, body });
      setWaiting(readQueue().length);
    };
    // Behind changes already waiting, so they arrive in order.
    if (QUEUEABLE.has(action) && readQueue().length) {
      wait();
      send().then(refresh);
      return true;
    }
    try {
      const saved = await api<HubState>(action, body);
      if (mine === edits.current) {
        edits.current++;
        setState(saved);
      }
      setOffline(false);
      return true;
    } catch (error) {
      if (QUEUEABLE.has(action) && !(error instanceof ApiError)) {
        wait();
        setOffline(true);
        return true;
      }
      edits.current++;
      await refresh();
      return false;
    }
  };

  if (state.access === "none") return <Pair onDone={refresh} />;
  if (state.access === "sign_in") return <SignIn profiles={state.profiles} onDone={refresh} />;
  return (
    <Home
      state={state}
      offline={offline}
      waiting={waiting}
      change={change}
      refresh={refresh}
      onSaved={(saved) => {
        edits.current++;
        setState(saved);
      }}
    />
  );
}

type HomeProps = {
  state: FullState;
  offline: boolean;
  waiting: number;
  change: Change;
  refresh: () => Promise<void>;
  onSaved: (state: HubState) => void;
};

/** A short message that slides in and fades out. */
function Toast({ kind, children }: { kind?: "success"; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useExitGhost(ref);
  return (
    <div ref={ref} className={kind ? `toast ${kind}` : "toast"} role="status">
      {children}
    </div>
  );
}

/** The tabs stay put while the screens change, so they can slide. */
function Home(props: HomeProps) {
  const [screen, setScreen] = useState("");
  const current = useRef<string | null>(null);
  const onScreen = useCallback((hash: string) => {
    const from = current.current;
    current.current = hash;
    if (from === null) setScreen(hash); // no transition on the first screen
    else changeScreen(from, hash, () => setScreen(hash));
  }, []);
  const [ambient, wake] = useAmbient(props.state.kind === "tablet");
  return (
    <>
      <Menu kind={props.state.kind} {...readTab(screen)} />
      <Screen {...props} screen={screen} onScreen={onScreen} />
      {ambient && <Ambient meals={props.state.meals} onWake={wake} />}
    </>
  );
}

type ScreenProps = HomeProps & { screen: string; onScreen: (hash: string) => void };

function Screen({ screen, onScreen, state, offline, waiting, change, refresh, onSaved }: ScreenProps) {
  const { items, stores, kind, profile, meals } = state;
  const [now, setNow] = useState<Date | null>(null);
  const [apps, setApps] = useState<LauncherApp[] | null>(null);
  const [planView, setPlanView] = useState<PlanView>({ day: null, month: false });
  const [dialog, setDialog] = useState<"item" | null>(null);
  const [cleared, setCleared] = useState<Item[]>([]);
  /** The toast is for one item swiped away rather than checked items cleared. */
  const [deleted, setDeleted] = useState(false);
  const [added, setAdded] = useState(0);
  const [failed, setFailed] = useState(false);
  const close = () => setDialog(null);

  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (getLauncher()) setApps(listApps());
    const sync = () => {
      const { hash } = window.location;
      // Stores and ingredients moved from settings to Shop.
      if (hash.startsWith("#settings/") && readManage(hash)) return window.location.replace(`#shopping/${readManage(hash)}`);
      if (hash === "#apps" && getLauncher()) setApps(listApps());
      onScreen(hash);
      if (!hash.startsWith("#plan")) setPlanView({ day: null, month: false });
      if (!hash.startsWith("#recipes")) window.scrollTo(0, 0);
    };
    sync();
    window.history.scrollRestoration = "manual"; // screens look after their own
    // The launcher calls this when Home is pressed.
    (window as unknown as { homeHubHome: () => void }).homeHubHome = () => goTo("");
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, [onScreen]);

  useEffect(() => {
    if (!cleared.length) return;
    const timer = setTimeout(() => setCleared([]), 8000);
    return () => clearTimeout(timer);
  }, [cleared]);

  useEffect(() => {
    if (!added) return;
    const timer = setTimeout(() => setAdded(0), 3000);
    return () => clearTimeout(timer);
  }, [added]);

  const lastFailed = useRef<(() => void) | null>(null);
  const save: Change = async (action, body, optimistic) => {
    const saved = await change(action, body, optimistic);
    setFailed(!saved);
    lastFailed.current = saved ? null : () => void save(action, body, optimistic);
    if (!saved) haptic("reject");
    return saved;
  };

  const addItem = (name: string, quantity: number, storeId: string) =>
    save("add-item", { name, quantity, storeId, requestId: crypto.randomUUID() }, (s) => {
      const same = s.items.find((i) => !i.checked && i.storeId === storeId && i.name.toLowerCase() === name.trim().toLowerCase());
      const items = same
        ? s.items.map((i) => (i === same ? { ...i, quantity: i.quantity + quantity } : i))
        : [...s.items, { id: `new-${Date.now()}`, name: name.trim(), storeId, quantity, checked: false }];
      return { ...s, items };
    });

  const toggle = (item: Item) => {
    haptic("tick");
    return save("check-item", { id: item.id, checked: !item.checked }, (s) => ({
      ...s,
      items: s.items.map((i) => (i.id === item.id ? { ...i, checked: !item.checked } : i)),
    }));
  };

  const setQuantity = (item: Item, quantity: number) =>
    save("item-quantity", { id: item.id, quantity }, (s) => ({
      ...s,
      items: s.items.map((i) => (i.id === item.id ? { ...i, quantity } : i)),
    }));

  const setStore = (item: Item, storeId: string) =>
    save("item-store", { id: item.id, storeId }, (s) => ({
      ...s,
      items: s.items.map((i) => (i.id === item.id ? { ...i, storeId } : i)),
    }));

  /** May rename the ingredient too, so it waits for the server. Throws if it didn't save. */
  const rename = async (item: Item, name: string) => onSaved(await api<HubState>("rename-item", { id: item.id, name }));

  /** A new store from the Add item sheet, in the first color not taken yet. */
  const addStore = (name: string) => {
    const color = STORE_COLORS.find((c) => !stores.some((s) => s.color === c)) ?? STORE_COLORS[stores.length % STORE_COLORS.length];
    return save("save-store", { name: name.trim(), color }, (s) => s);
  };

  async function addFromPlan(list: FromPlan) {
    const saved = await save("add-from-plan", list, (s) => s);
    if (!saved) return false;
    haptic("confirm");
    setAdded(list.items.length);
    goTo("shopping");
    return true;
  }

  async function clearChecked() {
    const gone = items.filter((i) => i.checked);
    const ids = gone.map((i) => i.id);
    const saved = await save("clear-items", { ids, cleared: true }, (s) => ({
      ...s,
      items: s.items.filter((i) => !ids.includes(i.id)),
    }));
    if (saved) {
      setDeleted(false);
      setCleared(gone);
    }
  }

  // Taken off the list like a cleared item, checked or not, so Undo brings it back as it was.
  async function deleteItem(item: Item) {
    haptic("tick");
    const saved = await save("remove-items", { ids: [item.id], removed: true }, (s) => ({
      ...s,
      items: s.items.filter((i) => i.id !== item.id),
    }));
    if (saved) {
      setDeleted(true);
      setCleared([item]);
    }
  }

  async function undo() {
    const back = cleared;
    setCleared([]);
    haptic("confirm");
    const ids = back.map((i) => i.id);
    const body = deleted ? { ids, removed: false } : { ids, cleared: false };
    await save(deleted ? "remove-items" : "clear-items", body, (s) => ({ ...s, items: [...s.items, ...back] }));
  }

  const saveMeal: SaveMeal = (action, body, optimistic) =>
    save(action, body, (s) => ({ ...s, meals: optimistic(s.meals) }));

  const today = now && dayOf(now);
  const notice = <Banner offline={offline} waiting={waiting} failed={failed} onRetry={() => lastFailed.current?.()} />;

  const create = readCreate(screen);
  if (create && today) {
    return (
      <CreateList {...create} today={today} version={state.plan} kind={kind} stores={stores} notice={notice} onAdd={addFromPlan} />
    );
  }

  const recipe = readRecipe(screen);
  if (recipe) return <Recipes {...recipe} stores={stores} kind={kind} />;

  if (screen === "#plan" && today) {
    return (
      <Plan today={today} version={state.plan} kind={kind} view={planView} notice={notice} saveMeal={saveMeal} onView={setPlanView} />
    );
  }

  const manage = readManage(screen);
  if (manage) return <Manage page={manage} stores={stores} offline={offline} change={change} onSaved={onSaved} />;

  if (screen === "#settings") return <Settings kind={kind} profile={profile} offline={offline} onSignedOut={refresh} />;

  if (screen === "#apps" && apps) {
    return (
      <main className="screen">
        <header className="apps-header">
          <Back />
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

  const popups = (
    <>
      {cleared.length > 0 && (
        <Toast>
          {deleted ? `${cleared[0].name} deleted` : `${cleared.length} checked ${cleared.length === 1 ? "item" : "items"} cleared`}
          <button className="link" onClick={undo}>
            Undo
          </button>
        </Toast>
      )}
      {dialog === "item" && <AddItem stores={stores} onAdd={addItem} onNewStore={addStore} onClose={close} />}
      {added > 0 && (
        <Toast kind="success">
          <Icon path="M5 12.5l4.5 4.5L19 7.5" />
          {added} {added === 1 ? "item" : "items"} added to your list
        </Toast>
      )}
    </>
  );

  const room = kind === "tablet" ? "with-rail" : "with-tabs";
  if (screen === "#shopping") {
    return (
      <main className={`screen list-screen ${room}`}>
        {notice}
        <Shopping
          items={items}
          stores={stores}
          kind={kind}
          onCheck={toggle}
          onQuantity={setQuantity}
          onStore={setStore}
          onRename={rename}
          onClear={clearChecked}
          onDelete={deleteItem}
          onAdd={() => setDialog("item")}
          onFromPlan={() => (window.location.hash = "shopping/create")}
        />
        {popups}
      </main>
    );
  }

  return (
    <main className={`screen home ${room}`}>
      <header className="clock">
        <div>
          <time>{now?.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }).replace(/\s?[AP]M/, "")}</time>
          <p>{now?.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}</p>
        </div>
        <div className="clock-actions">
          {/* One way in: your avatar on a phone, the settings icon on the tablet. */}
          {profile ? (
            <button className="account" aria-label={`Settings for ${profile.name}`} onClick={() => (window.location.hash = "settings")}>
              <Avatar profile={profile} />
            </button>
          ) : (
            <button className="arrow" aria-label="Settings" onClick={() => (window.location.hash = "settings")}>
              <Icon path={SLIDERS} />
            </button>
          )}
        </div>
      </header>

      {notice}

      {today && <TodayMeals date={today} meals={meals} save={saveMeal} onRecipe={(id) => (window.location.hash = `home:${id}`)} />}
      <ListSummary items={items} stores={stores} />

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

      {popups}
    </main>
  );
}

/** The whole card opens Shop. */
function ListSummary({ items, stores }: { items: Item[]; stores: Store[] }) {
  const left = items.filter((i) => !i.checked);
  return (
    <section className="card today-card list-summary">
      <h2>
        <button onClick={() => goTo("shopping")}>
          Shopping
          <Icon path="M9.5 6l6 6-6 6" />
        </button>
      </h2>
      <p className="summary">{left.length ? `${left.length} ${left.length === 1 ? "item" : "items"} left` : "Nothing left to buy"}</p>
      {left.length > 0 && (
        <div className="chips">
          {stores.map((store) => {
            const count = left.filter((i) => i.storeId === store.id).length;
            return (
              count > 0 && (
                <span key={store.id} className="chip">
                  <i className="dot" style={{ background: `var(--hh-tint-${store.color}-accent)` }} />
                  {store.name} <b>{count}</b>
                </span>
              )
            );
          })}
        </div>
      )}
    </section>
  );
}

const SLIDERS = "M4 8h8m5 0h3M4 16h3m5 0h8M14.5 5.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM9.5 13.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z";

function AppButton({ app }: { app: LauncherApp }) {
  return (
    <button className="app" onClick={() => getLauncher()?.openApp(app.id)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={appIconUrl(app.id)} alt="" width={64} height={64} loading="lazy" />
      <span>{app.name}</span>
    </button>
  );
}
