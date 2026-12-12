"use client";

import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { renderSVG } from "uqr";
import { api } from "@/lib/api";
import { haptic } from "@/lib/haptics";
import { useExitGhost } from "./motion";
import { isUnassigned, storeName } from "@/lib/protein";
import type { HubState, Ingredient, ItemSuggestion, Profile, Store } from "@/lib/types";

type SheetProps = {
  title: string;
  /** Has its own Cancel button. */
  form?: boolean;
  /** Start in the first field, which opens the keyboard. */
  typing?: boolean;
  /** A destructive question, like "Delete …?", which buzzes as it opens. */
  warning?: boolean;
  onClose: () => void;
  children: ReactNode;
};

export function Sheet({ title, form = false, typing = true, warning = false, onClose, children }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useExitGhost(ref);
  useEffect(() => {
    if (warning) haptic("reject");
  }, [warning]);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    (typing ? dialog?.querySelector("input") : dialog)?.focus({ preventScroll: true });
    return () => dialog?.close();
  }, [typing]);
  return (
    <dialog
      ref={ref}
      className={`sheet${form ? " form" : ""}${typing ? " typing" : ""}`}
      tabIndex={-1}
      aria-label={title}
      onCancel={onClose}
      onClick={(event) => event.target === ref.current && onClose()}
    >
      <div className="sheet-body">
        <header>
          <h2>{title}</h2>
          {!form && (
            <button className="close" aria-label="Close" onClick={onClose}>
              ×
            </button>
          )}
        </header>
        {children}
      </div>
    </dialog>
  );
}

export function Stepper({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  return (
    <div className="stepper">
      <button type="button" aria-label="Fewer" disabled={value <= 1} onClick={() => {
          haptic("tick");
          onChange(value - 1);
        }}>
        −
      </button>
      <output>{value}</output>
      <button type="button" aria-label="More" disabled={value >= 99} onClick={() => {
          haptic("tick");
          onChange(value + 1);
        }}>
        +
      </button>
    </div>
  );
}

type AddItemProps = {
  stores: Store[];
  onAdd: (name: string, quantity: number, storeId: string) => Promise<boolean>;
  onNewStore: (name: string) => Promise<boolean>;
  onClose: () => void;
};

/** With no store picked, it goes under Unassigned. */
export function AddItem({ stores, onAdd, onNewStore, onClose }: AddItemProps) {
  const spare = stores.find(isUnassigned);
  const named = stores.filter((s) => s !== spare);
  const [name, setName] = useState("");
  const [storeId, setStoreId] = useState(spare?.id ?? stores[0]?.id);
  const [newStore, setNewStore] = useState<string | null>(null);
  const [waitingFor, setWaitingFor] = useState("");
  const [known, setKnown] = useState<Ingredient[]>([]);
  const [past, setPast] = useState<ItemSuggestion[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // Suggestions only; adding works without them.
    api<Ingredient[]>("ingredients").then(setKnown, () => {});
    api<ItemSuggestion[]>("item-suggestions").then(setPast, () => {});
  }, []);

  function rename(value: string) {
    setName(value);
    const match = known.find((i) => i.name.toLowerCase() === value.trim().toLowerCase());
    if (match) setStoreId(match.storeId);
  }

  // A few recipe ingredients to tap, which also picks their usual store. Not the phone's own list, which glitches in sheets.
  const typed = name.trim().toLowerCase();
  // Things added by hand before: the latest ones, or the ones that match what's typed.
  const again = past.filter((p) => p.name.toLowerCase().includes(typed)).slice(0, 6);
  const suggestions =
    typed.length < 2 || known.some((i) => i.name.toLowerCase() === typed)
      ? []
      : known.filter((i) => i.name.toLowerCase().includes(typed) && !again.some((p) => p.name.toLowerCase() === i.name.toLowerCase())).slice(0, 4);

  async function addAgain(item: ItemSuggestion) {
    if (busy) return;
    setBusy(true);
    setError("");
    const store = stores.some((s) => s.id === item.storeId) ? item.storeId : storeId!;
    if (await onAdd(item.name, 1, store)) {
      haptic("confirm");
      onClose();
    } else {
      setError("That didn’t save. Try again.");
      setBusy(false);
    }
  }

  function forget(item: ItemSuggestion) {
    haptic("tick");
    setPast(past.filter((p) => p.id !== item.id));
    api<ItemSuggestion[]>("forget-suggestion", { id: item.id }).then(setPast, () => {});
  }

  // Picks the new store once it arrives with the saved state.
  useEffect(() => {
    const made = waitingFor && stores.find((s) => s.name.toLowerCase() === waitingFor.toLowerCase());
    if (!made) return;
    setStoreId(made.id);
    setWaitingFor("");
  }, [stores, waitingFor]);

  async function saveStore() {
    const typed = newStore?.trim();
    if (!typed) return setNewStore(null);
    const known = stores.find((s) => s.name.toLowerCase() === typed.toLowerCase());
    if (known) {
      setStoreId(known.id);
      return setNewStore(null);
    }
    setError("");
    if (await onNewStore(typed)) {
      setWaitingFor(typed);
      setNewStore(null);
    } else {
      setError("That store didn’t save. Try again.");
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    setError("");
    // Offline, it waits on this device and is sent later, so this still counts as added.
    if (await onAdd(name, 1, storeId!)) {
      haptic("confirm");
      onClose();
    } else {
      setError("That didn’t save. Try again.");
      setBusy(false);
    }
  }

  return (
    <Sheet title="Add item" onClose={onClose}>
      <form onSubmit={submit}>
        <label htmlFor="item-name">Item</label>
        <input
          id="item-name"
          className="input"
          value={name}
          maxLength={80}
          autoComplete="off"
          autoCorrect="off"
          onChange={(event) => rename(event.target.value)}
        />
        {again.length > 0 && (
          <ul className="again" aria-label="Added before">
            {again.map((item) => (
              <li key={item.id}>
                <button type="button" className="again-add" disabled={busy} onClick={() => addAgain(item)}>
                  <span>{item.name}</span>
                  <small>{storeName(stores.find((s) => s.id === item.storeId) ?? { id: "", name: "Unassigned", color: "" })}</small>
                </button>
                <button type="button" className="close" aria-label={`Remove ${item.name} from suggestions`} onClick={() => forget(item)}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
        {suggestions.length > 0 && (
          <div className="chips suggestions">
            {suggestions.map((i) => (
              <button key={i.id} type="button" className="chip" onClick={() => rename(i.name)}>
                {i.name}
              </button>
            ))}
          </div>
        )}
        <span className="label">Store</span>
        <div className="chips">
          {named.map((store) => (
            <button
              key={store.id}
              type="button"
              className="chip"
              aria-pressed={store.id === storeId}
              onClick={() => setStoreId(store.id === storeId && spare ? spare.id : store.id)}
            >
              {store.name}
            </button>
          ))}
          {newStore === null ? (
            <button type="button" className="chip add-chip" onClick={() => setNewStore("")}>
              Add
            </button>
          ) : (
            <span className="new-store">
              <input
                className="input"
                aria-label="New store"
                value={newStore}
                maxLength={40}
                autoFocus
                autoComplete="off"
                onChange={(event) => setNewStore(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    void saveStore();
                  }
                  if (event.key === "Escape") {
                    event.stopPropagation();
                    setNewStore(null);
                  }
                }}
              />
              <button type="button" className="chip" aria-pressed="true" onClick={saveStore}>
                Save
              </button>
            </span>
          )}
        </div>
        <p className="error" role="alert">
          {error}
        </p>
        <button className="button primary" disabled={busy || !name.trim()}>
          Add to list
        </button>
      </form>
    </Sheet>
  );
}

export function AddPhone({ onClose }: { onClose: () => void }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let open = true;
    const refresh = () =>
      api<{ code: string }>("phone-code", {}).then(
        (result) => {
          if (!open) return;
          setCode(result.code);
          setError("");
        },
        () => {
          if (open) setError("Can’t reach Home Hub");
        },
      );
    refresh();
    const timer = setInterval(refresh, 9 * 60_000); // codes last 10 minutes
    return () => {
      open = false;
      clearInterval(timer);
    };
  }, []);

  return (
    <Sheet title="Add phone" onClose={onClose}>
      <div className="qr">
        {code && (
          <>
            <div
              role="img"
              aria-label="QR code"
              dangerouslySetInnerHTML={{ __html: renderSVG(`${window.location.origin}/#pair=${code}`, { border: 2 }) }}
            />
            <p className="code">
              {code.slice(0, 4)} {code.slice(4)}
            </p>
          </>
        )}
        <p className="error" role="alert">
          {error}
        </p>
      </div>
    </Sheet>
  );
}

type AccountProps = { profile: Profile; onDone: () => Promise<void>; onClose: () => void };

export function Account({ profile, onDone, onClose }: AccountProps) {
  const [error, setError] = useState("");

  async function signOut() {
    try {
      await api("sign-out", {});
      onClose();
      await onDone();
    } catch {
      setError("Can’t reach Home Hub");
    }
  }

  return (
    <Sheet title={profile.name} onClose={onClose}>
      <p className="error" role="alert">
        {error}
      </p>
      <button className="button primary" onClick={signOut}>
        Sign out
      </button>
    </Sheet>
  );
}
