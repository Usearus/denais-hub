"use client";

import { type TextareaHTMLAttributes, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Ingredient, RecipeLine, Store } from "@/lib/types";
import { UNITS } from "./ingredients";

const RECIPE_UNITS = [...UNITS, "pinch", "dash", "splash", "sprig", "leaf"];

/** An ingredient line being edited; `amount` is what is typed, like "1½". */
export type Line = RecipeLine & { key: number; amount: string };

type EditLineProps = {
  line: Line;
  bad: boolean;
  stores: Store[];
  ingredients: Ingredient[] | null;
  onChange: (change: Partial<Line>) => void;
  onChoose: (ingredient: Ingredient) => void;
  onCreate: () => void;
  onRemove: () => void;
};

export function EditLine({ line, bad, stores, ingredients, onChange, onChoose, onCreate, onRemove }: EditLineProps) {
  const [typing, setTyping] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const store = stores.find((s) => s.id === line.storeId);
  const query = line.name.trim().toLowerCase();
  const open = typing && !!query && !line.ingredientId && !!ingredients;

  useEffect(() => {
    if (open) menu.current?.scrollIntoView({ block: "nearest" });
  }, [open]);
  useEffect(() => {
    if (bad) row.current?.scrollIntoView({ block: "center" });
  }, [bad]);

  // Names that start with what was typed come first.
  const starts = (i: Ingredient) => Number(i.name.toLowerCase().startsWith(query));
  const matches = open
    ? ingredients
        .filter((i) => i.name.toLowerCase().includes(query))
        .sort((a, b) => starts(b) - starts(a))
        .slice(0, 5)
    : [];

  const remove = (
    <button className="remove" aria-label={`Remove ${line.name || "ingredient"}`} onClick={onRemove}>
      ×
    </button>
  );

  if (!line.ingredientId && line.text) {
    return (
      <div className="edit-line">
        <span className="kept">{line.text}</span>
        {remove}
      </div>
    );
  }

  return (
    <div ref={row} className={bad ? "edit-line bad" : "edit-line"}>
      <input
        className="input"
        aria-label="Amount"
        placeholder="Amount"
        value={line.amount}
        maxLength={15}
        autoComplete="off"
        onChange={(e) => onChange({ amount: e.target.value })}
      />
      <select className="input" aria-label="Unit" value={line.unit ?? ""} onChange={(e) => onChange({ unit: e.target.value || null })}>
        <option value="">{line.amount ? "each" : ""}</option>
        {[...RECIPE_UNITS, ...(line.unit && !RECIPE_UNITS.includes(line.unit) ? [line.unit] : [])].map((unit) => (
          <option key={unit}>{unit}</option>
        ))}
      </select>
      <input
        className="input"
        aria-label="Ingredient"
        placeholder="Ingredient"
        value={line.name}
        maxLength={80}
        autoComplete="off"
        onFocus={() => setTyping(true)}
        onBlur={() => setTyping(false)}
        // A note like "minced" belongs to the ingredient it was written for.
        onChange={(e) => onChange({ name: e.target.value, ingredientId: null, storeId: null, text: null, note: null })}
      />
      <span className="line-store" style={{ color: store && `var(--hh-tint-${store.color}-text)` }}>
        {store?.name ?? (line.name && "Not set")}
      </span>
      {remove}
      {open && (
        // Keeps the keyboard up and the menu open until the tap lands.
        <div ref={menu} className="menu" onMouseDown={(e) => e.preventDefault()}>
          {matches.map((i) => (
            <button key={i.id} onClick={() => onChoose(i)}>
              <span>{i.name}</span>
              <small>{stores.find((s) => s.id === i.storeId)?.name}</small>
            </button>
          ))}
          {!ingredients.some((i) => i.name.toLowerCase() === query) && (
            <button className="create" onClick={onCreate}>
              Create “{line.name.trim()}” as a new ingredient
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function GrowingText(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    box.style.height = "auto";
    box.style.height = `${box.scrollHeight + 2}px`;
  }, [props.value]);
  return <textarea ref={ref} className="input" rows={1} maxLength={5000} {...props} />;
}

/** Becomes a real step when you leave it, and a new empty one appears. */
export function NextStep({ number, onAdd }: { number: number; onAdd: (text: string) => void }) {
  const [text, setText] = useState("");
  return (
    <GrowingText
      aria-label={`Step ${number}`}
      placeholder={`Add step ${number}`}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => text.trim() && onAdd(text)}
    />
  );
}
