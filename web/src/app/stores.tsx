"use client";

import { type FormEvent, type PointerEvent, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { type HubState, type Ingredient, type Store, STORE_COLORS } from "@/lib/types";
import { Sheet } from "./dialogs";
import type { Change } from "./hub";
import { Back } from "./rail";

type StoresProps = {
  stores: Store[];
  ingredients: Ingredient[] | null;
  change: Change;
  onSaved: (state: HubState) => void;
};

export function Stores({ stores, ingredients, change, onSaved }: StoresProps) {
  const [editing, setEditing] = useState<Store | "new" | null>(null);
  const [failed, setFailed] = useState(false);
  // While dragging: the order shown, and the store being moved.
  const [drag, setDrag] = useState<{ ids: string[]; id: string } | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const ids = drag?.ids ?? stores.map((s) => s.id);

  const moved = (id: string, to: number) => {
    const rest = ids.filter((i) => i !== id);
    rest.splice(Math.min(Math.max(to, 0), rest.length), 0, id);
    return rest;
  };

  async function saveOrder(next: string[]) {
    if (next.join() === stores.map((s) => s.id).join()) return;
    const saved = await change("order-stores", { ids: next }, (s) => ({
      ...s,
      stores: [...s.stores].sort((a, b) => next.indexOf(a.id) - next.indexOf(b.id)),
    }));
    setFailed(!saved);
  }

  function dragTo(event: PointerEvent) {
    const box = list.current?.getBoundingClientRect();
    if (!drag || !box) return;
    const to = Math.floor(((event.clientY - box.top) / box.height) * ids.length);
    setDrag({ ...drag, ids: moved(drag.id, to) });
  }

  return (
    <>
      <header className="apps-header">
        <Back />
        <h1>Stores</h1>
        <button className="button primary" aria-label="Add store" onClick={() => setEditing("new")}>
          Add
        </button>
      </header>
      {failed && (
        <p className="error" role="alert">
          That didn’t save. Try again.
        </p>
      )}
      <section className="card">
        <div className="store-list" ref={list}>
          {stores.map((store) => {
            const count = ingredients?.filter((i) => i.storeId === store.id).length;
            return (
              // Dragging changes only the CSS order, so the touched element stays put in the page.
              <div key={store.id} className={drag?.id === store.id ? "store-row moving" : "store-row"} style={{ order: ids.indexOf(store.id) }}>
                <button
                  className="handle"
                  aria-label={`Move ${store.name}`}
                  onPointerDown={(event) => {
                    event.currentTarget.setPointerCapture(event.pointerId);
                    setDrag({ ids, id: store.id });
                  }}
                  onPointerMove={dragTo}
                  onPointerUp={() => {
                    setDrag(null);
                    if (drag) saveOrder(drag.ids);
                  }}
                  onPointerCancel={() => setDrag(null)}
                  onKeyDown={(event) => {
                    const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
                    if (!step) return;
                    event.preventDefault();
                    saveOrder(moved(store.id, ids.indexOf(store.id) + step));
                  }}
                >
                  <i />
                  <i />
                  <i />
                </button>
                <span className="swatch" style={swatch(store.color)} />
                <strong>{store.name}</strong>
                <span className="count">{count !== undefined && `${count} ${count === 1 ? "ingredient" : "ingredients"}`}</span>
                <button className="button" aria-label={`Edit ${store.name}`} onClick={() => setEditing(store)}>
                  Edit
                </button>
              </div>
            );
          })}
        </div>
      </section>
      {editing && (
        <StoreForm
          store={editing === "new" ? null : editing}
          unused={STORE_COLORS.find((c) => !stores.some((s) => s.color === c))}
          onSaved={onSaved}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

const swatch = (color: string) => ({
  background: `var(--hh-tint-${color}-fill)`,
  borderColor: `var(--hh-tint-${color}-accent)`,
});

type StoreFormProps = {
  store: Store | null;
  unused: string | undefined;
  onSaved: (state: HubState) => void;
  onClose: () => void;
};

function StoreForm({ store, unused, onSaved, onClose }: StoreFormProps) {
  const [name, setName] = useState(store?.name ?? "");
  const [color, setColor] = useState(store?.color ?? unused ?? STORE_COLORS[0]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      onSaved(await api<HubState>("save-store", { id: store?.id, name, color }));
      onClose();
    } catch (problem) {
      setError(saveError(problem, name));
      setBusy(false);
    }
  }

  return (
    <Sheet title={store ? "Edit store" : "Add store"} form full typing={!store} onClose={onClose}>
      <form onSubmit={submit}>
        <label htmlFor="store-name">Name</label>
        <input id="store-name" className="input" value={name} maxLength={40} autoComplete="off" onChange={(e) => setName(e.target.value)} />
        <span className="label">Color</span>
        <div className="chips">
          {STORE_COLORS.map((c) => (
            <button key={c} type="button" className="swatch" aria-label={c} aria-pressed={c === color} style={swatch(c)} onClick={() => setColor(c)} />
          ))}
        </div>
        <p className="error" role="alert">
          {error}
        </p>
        <div className="actions">
          <button type="button" className="button" onClick={onClose}>
            Cancel
          </button>
          <button className="button primary" disabled={busy || !name.trim()}>
            {store ? "Save" : "Add store"}
          </button>
        </div>
      </form>
    </Sheet>
  );
}

export function saveError(problem: unknown, name: string) {
  return problem instanceof ApiError && problem.status === 409
    ? `${name.trim()} is already on the list.`
    : "That didn’t save. Try again.";
}
