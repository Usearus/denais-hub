"use client";

import { type CSSProperties, type FormEvent, type PointerEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api";
import { haptic } from "@/lib/haptics";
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
  onRename: (item: Item, name: string) => Promise<void>;
  onClear: () => void;
  onDelete: (item: Item) => void;
  onAdd: () => void;
  onFromPlan: () => void;
};

/** A card on the tablet's home screen, and a screen of its own. */
const SHUT_KEY = "hh-shut-stores";

export function Shopping({ items, stores, kind, onCheck, onQuantity, onStore, onRename, onClear, onDelete, onAdd, onFromPlan }: ShoppingProps) {
  /** The row swiped open to show its delete button; only one at a time. */
  const [swiped, setSwiped] = useState("");
  useEffect(() => {
    if (!swiped) return;
    const away = (event: Event) => !(event.target as Element).closest?.(".item.swiping") && setSwiped("");
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [swiped]);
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
  const [renaming, setRenaming] = useState<Item | null>(null);
  // Unassigned always comes last, even after stores added later.
  const ordered = [...stores.filter((s) => !isUnassigned(s)), ...stores.filter(isUnassigned)];
  const left = items.filter((i) => !i.checked).length;
  const checked = items.length - left;

  return (
    <section className="card shopping">
      <div className="heading">
        <div>
          <h1>Shop</h1>
          <div className="summary-row">
            <p className="summary">
              {left} left, {checked} checked
            </p>
            {checked > 0 && (
              <button className="link" onClick={onClear}>
                Clear checked
              </button>
            )}
          </div>
        </div>
        <PopMenu
          className="more-menu"
          label={
            <svg className="icon" viewBox="0 0 24 24" aria-hidden>
              <path d="M5 12h.01M12 12h.01M19 12h.01" />
            </svg>
          }
          name="More"
          items={[
            ["Stores", () => (window.location.hash = "shopping/stores")],
            ["Ingredients", () => (window.location.hash = "shopping/ingredients")],
          ]}
        />
        <PopMenu className="add-menu" label="Add" primary items={[["Add item", onAdd], ["Add from meal plan", onFromPlan]]} />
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
                swiped={swiped === item.id}
                onSwipe={(on) => setSwiped(on ? item.id : "")}
                onDelete={() => {
                  setSwiped("");
                  onDelete(item);
                }}
                onCheck={() => onCheck(item)}
                onOpen={() => (swiped ? setSwiped("") : setOpen(item.id))}
              >
                <Quantity
                  item={item}
                  stores={ordered}
                  kind={kind}
                  onClose={() => setOpen("")}
                  onSave={(quantity) => onQuantity(item, quantity)}
                  onStore={(storeId) => onStore(item, storeId)}
                  onEdit={() => setRenaming(item)}
                />
              </ItemRow>
            ))}
            </div>
          </div>
        );
      })}
      {renaming && <EditName item={renaming} onSave={(name) => onRename(renaming, name)} onClose={() => setRenaming(null)} />}
    </section>
  );
}

type PopMenuProps = {
  className: string;
  label: ReactNode;
  /** For a button showing only an icon. */
  name?: string;
  primary?: boolean;
  items: [name: string, pick: () => void][];
};

/** A button that opens a short menu, like Add's two ways to add. */
function PopMenu({ className, label, name, primary = false, items }: PopMenuProps) {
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
    <div ref={ref} className={`pop-menu ${className}`}>
      <button
        className={name ? "arrow" : primary ? "button primary" : "button"}
        aria-label={name}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {label}
      </button>
      {open && (
        <div className="menu" role="menu">
          {items.map(([item, choice]) => (
            <button key={item} role="menuitem" onClick={pick(choice)}>
              {item}
            </button>
          ))}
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
  /** Swiped left, showing the delete button. Rows without onDelete don't swipe. */
  swiped?: boolean;
  onSwipe?: (open: boolean) => void;
  onDelete?: () => void;
  onCheck: () => void;
  onOpen: () => void;
  /** Shown while open. */
  children: ReactNode;
};

const REVEAL = 80; // the delete button's width
type Swipe = { x: number; y: number; base: number; moving: boolean; at: number };

/** The circle checks it; the name opens its options. */
export function ItemRow(props: ItemRowProps) {
  const { name, quantity, checked, struck, faded, fresh, note, open, swiped = false, onSwipe, onDelete, onCheck, onOpen, children } = props;
  const swipe = useRef<Swipe | null>(null);
  const [live, setLive] = useState<number | null>(null); // the offset while a finger is on it
  const ate = useRef(false); // the tap that ends a swipe isn't a tap
  const offset = live ?? (swiped ? -REVEAL : 0);

  // Only a clearly sideways drag moves the row, so scrolling, checking and opening work as before.
  const down = (event: PointerEvent) => {
    if (!onDelete || (event.pointerType === "mouse" && event.button !== 0)) return;
    swipe.current = { x: event.clientX, y: event.clientY, base: swiped ? -REVEAL : 0, moving: false, at: swiped ? -REVEAL : 0 };
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const s = swipe.current;
    if (!s) return;
    const dx = event.clientX - s.x;
    const dy = event.clientY - s.y;
    if (!s.moving) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) swipe.current = null;
      if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      s.moving = true;
      try {
        event.currentTarget.setPointerCapture(event.pointerId); // keeps the row moving past its edges
      } catch {}
    }
    s.at = Math.min(0, Math.max(-REVEAL * 1.4, s.base + dx));
    setLive(s.at);
  };
  const up = () => {
    const s = swipe.current;
    swipe.current = null;
    if (!s?.moving) return;
    ate.current = true;
    setTimeout(() => (ate.current = false), 0);
    setLive(null);
    onSwipe?.(s.at < -REVEAL / 2);
  };

  return (
    <div
      className={`row item${faded ? " faded" : ""}${struck ? " struck" : ""}${open ? " open" : ""}${fresh ? " fresh" : ""}${offset ? " swiping" : ""}${live !== null ? " dragging" : ""}`}
      style={{ "--swipe": `${offset}px` } as CSSProperties}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onClickCapture={(event) => {
        if (!ate.current) return;
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      {onDelete && offset < 0 && (
        <button className="swipe-delete" aria-label={`Delete ${name}`} onClick={onDelete}>
          <svg className="icon" viewBox="0 0 24 24" aria-hidden>
            <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
          </svg>
        </button>
      )}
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
  onEdit: () => void;
  onClose: () => void;
};

/** Renames an item from the plan everywhere, recipes included; one added by hand only on the list. */
function EditName({ item, onSave, onClose }: { item: Item; onSave: (name: string) => Promise<void>; onClose: () => void }) {
  const [name, setName] = useState(item.name);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !name.trim()) return;
    if (name.trim() === item.name) return onClose();
    setBusy(true);
    setError("");
    try {
      await onSave(name.trim());
      haptic("confirm");
      onClose();
    } catch (problem) {
      haptic("reject");
      const taken = problem instanceof ApiError && problem.status === 409;
      setError(taken ? `${name.trim()} is already an ingredient. Use another name.` : "That didn’t save. Try again.");
      setBusy(false);
    }
  }

  return (
    <Sheet title="Edit name" form full onClose={onClose}>
      <form onSubmit={submit}>
        <label htmlFor="item-name">Name</label>
        <input id="item-name" className="input" value={name} maxLength={80} autoComplete="off" onChange={(e) => setName(e.target.value)} />
        <p className="error" role="alert">
          {error}
        </p>
        <div className="actions">
          <button type="button" className="button" onClick={onClose}>
            Cancel
          </button>
          <button className="button primary" disabled={busy || !name.trim()}>
            Save
          </button>
        </div>
      </form>
    </Sheet>
  );
}

/** Saves the quantity once, on closing, so quick taps can't reach the server out of order. Picking a store moves it and closes. */
function Quantity({ item, stores, kind, onSave, onStore, onEdit, onClose }: QuantityProps) {
  const [quantity, setQuantity] = useState(item.quantity);
  const [before] = useState(item.quantity);

  function close() {
    if (quantity !== before) onSave(quantity);
    onClose();
  }

  const edit = (
    <button
      className="edit-name"
      aria-label="Edit name"
      onClick={() => {
        close();
        onEdit();
      }}
    >
      <svg className="icon" viewBox="0 0 24 24" aria-hidden>
        <path d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4" />
      </svg>
    </button>
  );

  return (
    <Options title={item.name} kind={kind} action={edit} onClose={close}>
      <div className="option">
        {kind === "tablet" ? (
          <div className="item-title">
            <span>{item.name}</span>
            {edit}
          </div>
        ) : (
          <span>Quantity</span>
        )}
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

type OptionsProps = { title: string; kind: "tablet" | "phone"; /** Beside a phone's title. */ action?: ReactNode; onClose: () => void; children: ReactNode };

/** Below its row on the tablet, at the bottom of a phone. */
export function Options({ title, kind, action, onClose, children }: OptionsProps) {
  if (kind === "tablet") {
    return (
      <Popover title={title} onClose={onClose}>
        {children}
      </Popover>
    );
  }
  return (
    <Sheet title={title} form typing={false} action={action} onClose={onClose}>
      {children}
      <button className="button primary done" onClick={onClose}>
        Done
      </button>
    </Sheet>
  );
}

function Popover({ title, onClose, children }: Omit<OptionsProps, "kind" | "action">) {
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
