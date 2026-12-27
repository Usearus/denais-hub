"use client";

import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { Empty, Placeholder } from "./states";
import { api } from "@/lib/api";
import type { Ingredient, Store } from "@/lib/types";
import { Sheet } from "./dialogs";
import { Back } from "./rail";
import { saveError } from "./stores";

export const UNITS = ["lb", "oz", "cup", "tbsp", "tsp", "can", "bag", "clove", "bunch", "jar", "bottle", "box", "package", "slice"];

export type Save = (action: string, body: unknown, optimistic?: (list: Ingredient[]) => Ingredient[]) => Promise<Ingredient[]>;

export function useIngredients(): [Ingredient[] | null, Save] {
  const [ingredients, setIngredients] = useState<Ingredient[] | null>(null);
  // Only the newest answer counts, so quick taps can't undo each other.
  const latest = useRef(0);

  const load = useCallback(async () => {
    const mine = ++latest.current;
    const list = await api<Ingredient[]>("ingredients");
    if (mine === latest.current) setIngredients(list);
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let open = true;
    const start = () =>
      load().catch(() => {
        if (open) timer = setTimeout(start, 5000);
      });
    start();
    return () => {
      open = false;
      clearTimeout(timer);
    };
  }, [load]);

  const save: Save = async (action, body, optimistic) => {
    const mine = ++latest.current;
    if (optimistic) setIngredients((list) => list && optimistic(list));
    try {
      const list = await api<Ingredient[]>(action, body);
      if (mine === latest.current) setIngredients(list);
      return list;
    } catch (problem) {
      if (optimistic) load().catch(() => {});
      throw problem;
    }
  };

  return [ingredients, save];
}

type IngredientsProps = { stores: Store[]; ingredients: Ingredient[] | null; save: Save };

export function Ingredients({ stores, ingredients, save }: IngredientsProps) {
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Ingredient | "new" | null>(null);
  const [choosing, setChoosing] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!failed) return;
    const timer = setTimeout(() => setFailed(false), 5000);
    return () => clearTimeout(timer);
  }, [failed]);

  async function setStore(ingredient: Ingredient, storeId: string) {
    setChoosing(null);
    if (storeId === ingredient.storeId) return;
    try {
      await save("save-ingredient", { ...ingredient, storeId }, (list) =>
        list.map((i) => (i.id === ingredient.id ? { ...i, storeId } : i)),
      );
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }

  const query = search.trim().toLowerCase();
  const found = ingredients?.filter((i) => i.name.toLowerCase().includes(query));

  return (
    <>
      <header className="apps-header">
        <Back />
        <h1>Ingredients</h1>
        <button className="button primary" aria-label="Add ingredient" disabled={!ingredients} onClick={() => setEditing("new")}>
          Add
        </button>
      </header>
      <input
        type="search"
        className="input search"
        aria-label="Search ingredients"
        placeholder={ingredients ? `Search ${ingredients.length} ingredients` : "Search"}
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      {failed && (
        <p className="toast problem" role="alert">
          That didn’t save. Try again.
        </p>
      )}
      <section className="card ingredients">
        <div className="ingredient head">
          <span>Ingredient</span>
          <span>Usual store</span>
          <span>Unit</span>
        </div>
        {found?.map((ingredient) => (
          <div key={ingredient.id} className="ingredient">
            <button className="name" onClick={() => setEditing(ingredient)}>
              {ingredient.name}
            </button>
            <StorePicker
              stores={stores}
              ingredient={ingredient}
              open={choosing === ingredient.id}
              onOpen={(open) => setChoosing(open ? ingredient.id : null)}
              onPick={(storeId) => setStore(ingredient, storeId)}
            />
            <span>{ingredient.unit ?? "each"}</span>
          </div>
        ))}
        {!found && <Placeholder kind="row" count={8} />}
        {found?.length === 0 && <Empty text={query ? "No ingredients match" : "No ingredients yet"} />}
      </section>
      {editing && (
        <IngredientForm ingredient={editing === "new" ? null : editing} stores={stores} save={save} onClose={() => setEditing(null)} />
      )}
    </>
  );
}

type StorePickerProps = {
  stores: Store[];
  ingredient: Ingredient;
  open: boolean;
  onOpen: (open: boolean) => void;
  onPick: (storeId: string) => void;
};

function StorePicker({ stores, ingredient, open, onOpen, onPick }: StorePickerProps) {
  const ref = useRef<HTMLDivElement>(null);
  const toggle = useRef(onOpen);
  toggle.current = onOpen;
  const store = stores.find((s) => s.id === ingredient.storeId);

  useEffect(() => {
    if (!open) return;
    ref.current?.querySelector(".menu")?.scrollIntoView({ block: "nearest" });
    const away = (event: Event) => {
      if (ref.current?.contains(event.target as Node)) return;
      event.preventDefault();
      event.stopPropagation(); // this tap only closes the menu
      toggle.current(false);
    };
    const escape = (event: KeyboardEvent) => event.key === "Escape" && toggle.current(false);
    // "click" rather than "pointerdown", so scrolling the list leaves the menu open.
    document.addEventListener("click", away, true);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("click", away, true);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return (
    <div ref={ref} className={open ? "picker open" : "picker"}>
      <button
        className="chip"
        aria-expanded={open}
        aria-label={`${ingredient.name}, usual store: ${store?.name ?? ""}`}
        style={{ background: `var(--hh-tint-${store?.color}-fill)`, color: `var(--hh-tint-${store?.color}-text)` }}
        onClick={() => onOpen(!open)}
      >
        {store?.name}
      </button>
      {open && (
        <div className="menu">
          {stores.map((s) => (
            <button key={s.id} aria-pressed={s.id === ingredient.storeId} onClick={() => onPick(s.id)}>
              <i style={{ background: `var(--hh-tint-${s.color}-accent)` }} />
              {s.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

type IngredientFormProps = {
  ingredient: Ingredient | null;
  stores: Store[];
  save: Save;
  /** For a new ingredient. */
  startName?: string;
  onAdded?: (ingredient: Ingredient) => void;
  onClose: () => void;
};

export function IngredientForm({ ingredient, stores, save, startName = "", onAdded, onClose }: IngredientFormProps) {
  const [name, setName] = useState(ingredient?.name ?? startName);
  const [storeId, setStoreId] = useState(ingredient?.storeId ?? stores[0]?.id);
  const [unit, setUnit] = useState(ingredient?.unit ?? null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const own = ingredient?.unit;
  const units = [null, ...UNITS, ...(own && !UNITS.includes(own) ? [own] : [])];

  async function run(action: string, body: unknown) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const list = await save(action, body);
      const added = list.find((i) => i.name.toLowerCase() === name.trim().toLowerCase());
      if (added) onAdded?.(added);
      onClose();
    } catch (problem) {
      setError(saveError(problem, name));
      setBusy(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (name.trim()) run("save-ingredient", { id: ingredient?.id, name, storeId, unit });
  }

  if (ingredient && deleting) {
    const { recipes } = ingredient;
    const used = recipes === 1 ? "the recipe that uses it" : `the ${recipes} recipes that use it`;
    return (
      <Sheet key="delete" title={`Delete ${ingredient.name}?`} form typing={false} warning onClose={onClose}>
        <p>
          {recipes > 0 && `It will also be removed from ${used}. `}
          You can’t undo this.
        </p>
        <p className="error" role="alert">
          {error}
        </p>
        <div className="actions">
          <button className="button" onClick={onClose}>
            Cancel
          </button>
          <button className="button danger" disabled={busy} onClick={() => run("delete-ingredient", { id: ingredient.id })}>
            Delete
          </button>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet key="edit" title={ingredient ? "Edit ingredient" : "Add ingredient"} form full typing={!ingredient && !startName} onClose={onClose}>
      <form onSubmit={submit}>
        <label htmlFor="ingredient-name">Name</label>
        <input id="ingredient-name" className="input" value={name} maxLength={80} autoComplete="off" onChange={(e) => setName(e.target.value)} />
        <span className="label">Usual store</span>
        <div className="chips">
          {stores.map((s) => (
            <button key={s.id} type="button" className="chip" aria-pressed={s.id === storeId} onClick={() => setStoreId(s.id)}>
              {s.name}
            </button>
          ))}
        </div>
        <span className="label">Usual unit</span>
        <div className="chips">
          {units.map((u) => (
            <button key={u ?? "each"} type="button" className="chip" aria-pressed={u === unit} onClick={() => setUnit(u)}>
              {u ?? "each"}
            </button>
          ))}
        </div>
        <p className="error" role="alert">
          {error}
        </p>
        <div className="actions">
          {ingredient && (
            <button type="button" className="button danger first" onClick={() => setDeleting(true)}>
              Delete
            </button>
          )}
          <button type="button" className="button" onClick={onClose}>
            Cancel
          </button>
          <button className="button primary" disabled={busy || !name.trim()}>
            {ingredient ? "Save" : "Add ingredient"}
          </button>
        </div>
      </form>
    </Sheet>
  );
}
