"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { Empty } from "./states";
import { isUnassigned, storeName } from "@/lib/protein";
import type { Item, Store } from "@/lib/types";
import { Sheet, Stepper } from "./dialogs";

type ShoppingProps = {
  items: Item[];
  stores: Store[];
  kind: "tablet" | "phone";
  onCheck: (item: Item) => void;
  onQuantity: (item: Item, quantity: number) => void;
  onStore: (item: Item, storeId: string) => void;
  onClear: () => void;
  onAdd: () => void;
  onFromPlan: () => void;
};

/** A card on the tablet's home screen, and a screen of its own. */
const SHUT_KEY = "hh-shut-stores";

export function Shopping({ items, stores, kind, onCheck, onQuantity, onStore, onClear, onAdd, onFromPlan }: ShoppingProps) {
  // Folded stores stay folded on this device.
  const [shut, setShut] = useState<string[]>([]);
  useEffect(() => {
    try {
      setShut(JSON.parse(localStorage.getItem(SHUT_KEY) ?? "[]"));
    } catch {}
  }, []);
  const fold = (id: string) => {
    const next = shut.includes(id) ? shut.filter((s) => s !== id) : [...shut, id];
    setShut(next);
    localStorage.setItem(SHUT_KEY, JSON.stringify(next));
  };
  const known = useRef<Set<string> | null>(null);
  const fresh = (id: string) => known.current !== null && !known.current.has(id);
  useEffect(() => {
    known.current = new Set(items.map((i) => i.id));
  }, [items]);
  const [open, setOpen] = useState("");
  // Unassigned always comes last, even after stores added later.
  const ordered = [...stores.filter((s) => !isUnassigned(s)), ...stores.filter(isUnassigned)];
  const left = items.filter((i) => !i.checked).length;
  const checked = items.length - left;

  return (
    <section className="card shopping">
      <div className="heading">
        <div>
          <h1>Shop</h1>
          <p className="summary">
            {left} left, {checked} checked
          </p>
        </div>
        {checked > 0 && (
          <button className="link" onClick={onClear}>
            Clear checked
          </button>
        )}
        <AddMenu onAdd={onAdd} onFromPlan={onFromPlan} />
      </div>
      {items.length === 0 && <Empty text="Nothing on the list" action="Add item" onClick={onAdd} />}
      {ordered.map((store) => {
        const rows = items.filter((i) => i.storeId === store.id);
        if (!rows.length) return null;
        return (
          <div key={store.id} className={`store${shut.includes(store.id) ? " shut" : ""}`}>
            <h2>
              <button aria-expanded={!shut.includes(store.id)} onClick={() => fold(store.id)}>
                <span>
                  <i
                    className="dot"
                    style={{ background: isUnassigned(store) ? "var(--hh-control-border)" : `var(--hh-tint-${store.color}-accent)` }}
                  />
                  {storeName(store)}
                </span>
                <span>
                  {rows.filter((i) => !i.checked).length} left
                  <svg viewBox="0 0 24 24" aria-hidden>
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                </span>
              </button>
            </h2>
            <div className="store-items">
            {rows.map((item) => (
              <ItemRow
                key={item.id}
                name={item.name}
                quantity={item.quantity}
                checked={item.checked}
                struck={item.checked}
                faded={item.checked}
                fresh={fresh(item.id)}
                open={open === item.id}
                onCheck={() => onCheck(item)}
                onOpen={() => setOpen(item.id)}
              >
                <Quantity
                  item={item}
                  stores={ordered}
                  kind={kind}
                  onClose={() => setOpen("")}
                  onSave={(quantity) => onQuantity(item, quantity)}
                  onStore={(storeId) => onStore(item, storeId)}
                />
              </ItemRow>
            ))}
            </div>
          </div>
        );
      })}
    </section>
  );
}

/** One button with both ways to add. */
function AddMenu({ onAdd, onFromPlan }: { onAdd: () => void; onFromPlan: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (event: Event) => {
      if (ref.current?.contains(event.target as Node)) return;
      event.preventDefault();
      event.stopPropagation(); // this tap only closes the menu
      setOpen(false);
    };
    const escape = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    document.addEventListener("click", away, true);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("click", away, true);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  const pick = (choice: () => void) => () => {
    setOpen(false);
    choice();
  };

  return (
    <div ref={ref} className="add-menu">
      <button className="button primary" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        Add
      </button>
      {open && (
        <div className="menu" role="menu">
          <button role="menuitem" onClick={pick(onAdd)}>
            Add item
          </button>
          <button role="menuitem" onClick={pick(onFromPlan)}>
            Add from meal plan
          </button>
        </div>
      )}
    </div>
  );
}

type ItemRowProps = {
  name: string;
  quantity: number;
  checked: boolean;
  /** Crossed out, for something already in the cart. */
  struck?: boolean;
  /** Just arrived, so it fades in. */
  fresh?: boolean;
  faded: boolean;
  /** Why it is unchecked. */
  note?: string;
  open: boolean;
  onCheck: () => void;
  onOpen: () => void;
  /** Shown while open. */
  children: ReactNode;
};

/** The circle checks it; the name opens its options. */
export function ItemRow({ name, quantity, checked, struck, faded, fresh, note, open, onCheck, onOpen, children }: ItemRowProps) {
  return (
    <div className={`row item${faded ? " faded" : ""}${struck ? " struck" : ""}${open ? " open" : ""}${fresh ? " fresh" : ""}`}>
      <label>
        <input type="checkbox" aria-label={name} checked={checked} onChange={onCheck} />
      </label>
      <button aria-haspopup="dialog" aria-expanded={open} onClick={onOpen}>
        <span>
          <span className="name">
            {name}
            {quantity > 1 && ` (${quantity})`}
          </span>
        </span>
        {note && <small>{note}</small>}
      </button>
      {open && children}
    </div>
  );
}

type QuantityProps = {
  item: Item;
  stores: Store[];
  kind: "tablet" | "phone";
  onSave: (quantity: number) => void;
  onStore: (storeId: string) => void;
  onClose: () => void;
};

/** Saves the quantity once, on closing, so quick taps can't reach the server out of order. Picking a store moves it and closes. */
function Quantity({ item, stores, kind, onSave, onStore, onClose }: QuantityProps) {
  const [quantity, setQuantity] = useState(item.quantity);
  const [before] = useState(item.quantity);

  function close() {
    if (quantity !== before) onSave(quantity);
    onClose();
  }

  return (
    <Options title={item.name} kind={kind} onClose={close}>
      <div className="option">
        <span>{kind === "tablet" ? item.name : "Quantity"}</span>
        <Stepper value={quantity} onChange={setQuantity} />
      </div>
      <span className="label">Store</span>
      <div className="chips item-stores">
        {stores.map((store) => (
          <button
            key={store.id}
            className="chip"
            aria-pressed={store.id === item.storeId}
            onClick={() => {
              close();
              if (store.id !== item.storeId) onStore(store.id);
            }}
          >
            {storeName(store)}
          </button>
        ))}
      </div>
    </Options>
  );
}

type OptionsProps = { title: string; kind: "tablet" | "phone"; onClose: () => void; children: ReactNode };

/** Below its row on the tablet, at the bottom of a phone. */
export function Options({ title, kind, onClose, children }: OptionsProps) {
  if (kind === "tablet") {
    return (
      <Popover title={title} onClose={onClose}>
        {children}
      </Popover>
    );
  }
  return (
    <Sheet title={title} form typing={false} onClose={onClose}>
      {children}
      <button className="button primary done" onClick={onClose}>
        Done
      </button>
    </Sheet>
  );
}

function Popover({ title, onClose, children }: Omit<OptionsProps, "kind">) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
    ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    const away = (event: MouseEvent) => {
      if (ref.current?.contains(event.target as Node)) return;
      close.current();
      // A tap on its own row only closes it.
      if (ref.current?.parentElement?.querySelector("button")?.contains(event.target as Node)) event.stopPropagation();
    };
    const escape = (event: KeyboardEvent) => event.key === "Escape" && close.current();
    document.addEventListener("click", away, true);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("click", away, true);
      document.removeEventListener("keydown", escape);
    };
  }, []);

  return (
    <div ref={ref} className="popover" role="dialog" aria-label={title} tabIndex={-1}>
      {children}
    </div>
  );
}
