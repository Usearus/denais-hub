"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import type { Item, Profile, Store } from "@/lib/types";
import { Sheet, Stepper } from "./dialogs";
import { Avatar } from "./sign-in";

type ShoppingProps = {
  items: Item[];
  stores: Store[];
  profile: Profile | null;
  kind: "tablet" | "phone";
  onCheck: (item: Item) => void;
  onQuantity: (item: Item, quantity: number) => void;
  onClear: () => void;
  onAdd: () => void;
  onFromPlan: () => void;
  onAccount: () => void;
};

/** A card on the tablet's home screen, and a screen of its own. */
export function Shopping({ items, stores, profile, kind, onCheck, onQuantity, onClear, onAdd, onFromPlan, onAccount }: ShoppingProps) {
  const [open, setOpen] = useState("");
  const left = items.filter((i) => !i.checked).length;
  const checked = items.length - left;

  return (
    <section className="card shopping">
      <div className="heading">
        <div>
          <h1>Shopping</h1>
          <p className="summary">
            {left} left, {checked} checked
          </p>
        </div>
        {checked > 0 && (
          <button className="link" onClick={onClear}>
            Clear checked
          </button>
        )}
        {profile && (
          <button className="account" aria-label={profile.name} onClick={onAccount}>
            <Avatar profile={profile} />
          </button>
        )}
      </div>
      <div className="list-actions">
        <button className="button primary" onClick={onAdd}>
          Add item
        </button>
        <button className="button" onClick={onFromPlan}>
          Add from meal plan
        </button>
      </div>
      {stores.map((store) => {
        const rows = items.filter((i) => i.storeId === store.id);
        if (!rows.length) return null;
        return (
          <div key={store.id} className="store">
            <h2 style={{ background: `var(--hh-tint-${store.color}-fill)`, color: `var(--hh-tint-${store.color}-text)` }}>
              <span>{store.name}</span>
              <span>{rows.filter((i) => !i.checked).length} left</span>
            </h2>
            {rows.map((item) => (
              <ItemRow
                key={item.id}
                name={item.name}
                quantity={item.quantity}
                checked={item.checked}
                faded={item.checked}
                open={open === item.id}
                onCheck={() => onCheck(item)}
                onOpen={() => setOpen(item.id)}
              >
                <Quantity item={item} kind={kind} onClose={() => setOpen("")} onSave={(quantity) => onQuantity(item, quantity)} />
              </ItemRow>
            ))}
          </div>
        );
      })}
    </section>
  );
}

type ItemRowProps = {
  name: string;
  quantity: number;
  checked: boolean;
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
export function ItemRow({ name, quantity, checked, faded, note, open, onCheck, onOpen, children }: ItemRowProps) {
  return (
    <div className={`row item${faded ? " faded" : ""}${open ? " open" : ""}`}>
      <label>
        <input type="checkbox" aria-label={name} checked={checked} onChange={onCheck} />
      </label>
      <button aria-haspopup="dialog" aria-expanded={open} onClick={onOpen}>
        <span>
          {name}
          {quantity > 1 && ` (${quantity})`}
        </span>
        {note && <small>{note}</small>}
      </button>
      {open && children}
    </div>
  );
}

type QuantityProps = { item: Item; kind: "tablet" | "phone"; onSave: (quantity: number) => void; onClose: () => void };

/** Saves once, on closing, so quick taps can't reach the server out of order. */
function Quantity({ item, kind, onSave, onClose }: QuantityProps) {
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
