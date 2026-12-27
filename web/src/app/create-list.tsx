"use client";

import { type ReactNode, useEffect, useState } from "react";
import { Placeholder } from "./states";
import { api } from "@/lib/api";
import { addDays, formatDay, longDay, monthStart, weekStart } from "@/lib/days";
import { photoSrc } from "@/lib/photos";
import type { Ingredient, Meal, Recipe, Store } from "@/lib/types";
import { Stepper } from "./dialogs";
import { Icon, SLOT_NAMES } from "./meals";
import { Back } from "./rail";
import { Photo, useRecipes } from "./recipes";
import { ItemRow, Options } from "./shopping";

const DAYS_AHEAD = 140;

type Range = [from: string, to: string];
type Pick = "week" | "seven" | "next" | "custom";
const PICKS: Record<Pick, string> = { week: "This week", seven: "Next 7 days", next: "Next week", custom: "Custom" };

type BuyItem = { ingredientId: string | null; name: string; storeId: string; quantity: number };
export type FromPlan = { items: BuyItem[]; skippedIds: string[]; mealIds: string[] };

/**
 * A recipe, or one ingredient planned as a meal, and the meals it is planned for. Meals already on
 * the list get a card of their own. `count` is how many to buy: one for a recipe however often it is
 * planned, or the planned amount of an ingredient.
 */
type Card = { key: string; name: string; photo: string | null; added: boolean; meals: Meal[]; count: number; ingredients: Ingredient[] };

function buildCards(meals: Meal[], recipes: Recipe[], ingredients: Ingredient[]) {
  const cards = new Map<string, Card>();
  for (const meal of meals) {
    const recipe = recipes.find((r) => r.id === meal.recipeId);
    const single = meal.kind === "ingredient" ? ingredients.find((i) => i.id === meal.ingredientId) : undefined;
    if (!recipe && !single) continue;
    const key = `${recipe?.id ?? single?.id} ${meal.added}`;
    const amount = Math.max(1, Math.ceil(meal.quantity ?? 1));
    const card = cards.get(key);
    if (card) {
      card.meals.push(meal);
      if (single) card.count += amount;
    } else if (recipe) {
      const uses = new Set(recipe.ingredients.map((line) => line.ingredientId));
      const photo = photoSrc(recipe.photoPath, recipe.photoUrl);
      cards.set(key, { key, name: recipe.name, photo, added: meal.added, meals: [meal], count: 1, ingredients: ingredients.filter((i) => uses.has(i.id)) });
    } else if (single) {
      cards.set(key, { key, name: single.name, photo: null, added: meal.added, meals: [meal], count: amount, ingredients: [single] });
    }
  }
  return [...cards.values()];
}

type Props = {
  review: boolean;
  today: string;
  version: string;
  kind: "tablet" | "phone";
  stores: Store[];
  notice: ReactNode;
  onAdd: (list: FromPlan) => Promise<boolean>;
};

export function CreateList({ review, today, version, kind, stores, notice, onAdd }: Props) {
  const { recipes } = useRecipes();
  const [loaded, setLoaded] = useState<{ meals: Meal[]; ingredients: Ingredient[] } | null>(null);
  const [pick, setPick] = useState<Pick>("week");
  const [picks, setPicks] = useState(0);
  const [custom, setCustom] = useState<Range>([today, today]);
  const [choices, setChoices] = useState<Record<string, { on?: boolean; quantity?: number }>>({});
  const [storeIds, setStoreIds] = useState<Record<string, string>>({});
  const [extras, setExtras] = useState<BuyItem[]>([]);
  const [extraName, setExtraName] = useState("");
  const [extraStore, setExtraStore] = useState("");
  const [open, setOpen] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let current = true;
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      try {
        const [meals, ingredients] = await Promise.all([
          api<Meal[]>(`meals?from=${today}&to=${addDays(today, DAYS_AHEAD)}`),
          api<Ingredient[]>("ingredients"),
        ]);
        if (current) setLoaded({ meals, ingredients });
      } catch {
        if (current) timer = setTimeout(load, 5000);
      }
    };
    load();
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [today, version]);

  const first = weekStart(today);
  const ranges: Record<Pick, Range> = {
    week: [today, addDays(first, 6)], // days already past don't need shopping
    seven: [today, addDays(today, 6)],
    next: [addDays(first, 7), addDays(first, 13)],
    custom,
  };
  const [from, to] = ranges[pick];
  const short = (day: string) => formatDay(day, { month: "short", day: "numeric" });
  const dates = from === to ? short(from) : `${short(from)} to ${short(to)}`;

  const inRange = (loaded?.meals ?? [])
    .filter((m) => m.date >= from && m.date <= to)
    .sort((a, b) => a.date.localeCompare(b.date) || SLOT_NAMES.indexOf(a.slot) - SLOT_NAMES.indexOf(b.slot));
  const planned = new Set(inRange.map((m) => `${m.date} ${m.slot}`)).size;
  const mealCount = `${planned} ${planned === 1 ? "meal" : "meals"}`;
  const all = buildCards(inRange, recipes ?? [], loaded?.ingredients ?? []);
  const cards = all.filter((c) => c.ingredients.length);
  const bare = [...new Set(all.filter((c) => !c.ingredients.length).map((c) => c.name))];
  const ingredientCount = new Set(cards.flatMap((c) => c.ingredients.map((i) => i.id))).size;
  const ready = loaded && recipes;

  const line = (card: Card, ingredient: Ingredient) => {
    const key = `${card.key} ${ingredient.id}`;
    const { on = !card.added && !ingredient.skipped, quantity = card.count } = choices[key] ?? {};
    return { key, on, quantity, storeId: storeIds[ingredient.id] ?? ingredient.storeId };
  };
  const choose = (key: string, choice: { on?: boolean; quantity?: number }) =>
    setChoices((old) => ({ ...old, [key]: { ...old[key], ...choice } }));

  function extra(name: string): BuyItem {
    const known = loaded?.ingredients.find((i) => i.name.toLowerCase() === name.trim().toLowerCase());
    return { ingredientId: known?.id ?? null, name: known?.name ?? name.trim(), storeId: extraStore || known?.storeId || stores[0]?.id, quantity: 1 };
  }

  function addExtra() {
    if (!extraName.trim()) return;
    setExtras([...extras, extra(extraName)]);
    setExtraName("");
    setExtraStore("");
  }

  const buying = new Map<string, BuyItem>();
  const left = new Set<string>();
  const mealIds: string[] = [];
  for (const card of cards) {
    for (const ingredient of card.ingredients) {
      const { on, quantity, storeId } = line(card, ingredient);
      if (on) {
        const total = (buying.get(ingredient.id)?.quantity ?? 0) + quantity;
        buying.set(ingredient.id, { ingredientId: ingredient.id, name: ingredient.name, storeId, quantity: total });
      } else if (!card.added) left.add(ingredient.id);
    }
    if (!card.added && card.ingredients.some((i) => line(card, i).on)) mealIds.push(...card.meals.map((m) => m.id));
  }
  // Something typed but not added yet counts too.
  const items = [...buying.values(), ...extras, ...(extraName.trim() ? [extra(extraName)] : [])];

  async function submit() {
    setBusy(true);
    const saved = await onAdd({ items, skippedIds: [...left].filter((id) => !buying.has(id)), mealIds });
    if (saved) return;
    setBusy(false);
    window.scrollTo(0, 0);
  }

  const steps = (
    <ol className="steps">
      {["Pick dates", "Review items", "Done"].map((name, n) => (
        <li key={name} className={review && n === 0 ? "past" : undefined} aria-current={n === Number(review) ? "step" : undefined}>
          <i>{n + 1}</i>
          {name}
        </li>
      ))}
    </ol>
  );
  const frame = (header: ReactNode, content: ReactNode) => (
    <main className="screen create">
      {notice}
      {header}
      {steps}
      {content}
    </main>
  );

  if (!review) {
    return frame(
      <header className="apps-header">
        <Back />
        <div className="title">
          <h1>Create shopping list</h1>
          <p className="summary">From the meal plan</p>
        </div>
      </header>,
      <>
        <div className="chips on-canvas">
          {(Object.keys(PICKS) as Pick[]).map((key) => (
            <button
              key={key}
              className="chip"
              aria-pressed={key === pick}
              onClick={() => {
                if (key === "custom") setCustom([from, to]);
                setPick(key);
                setPicks(picks + 1); // the calendar turns to the new dates
              }}
            >
              {PICKS[key]}
            </button>
          ))}
        </div>
        <Calendar
          key={picks}
          today={today}
          range={[from, to]}
          meals={loaded?.meals ?? []}
          onRange={(range) => {
            setCustom(range);
            setPick("custom");
          }}
        />
        <section className="card totals">
          <h2>{dates}</h2>
          {!ready && <Placeholder kind="line" count={2} />}
          {ready && (
            <p>
              <b>{planned}</b> {planned === 1 ? "meal" : "meals"} planned
            </p>
          )}
          {ready && (
            <p>
              <b>{ingredientCount}</b> {ingredientCount === 1 ? "ingredient" : "ingredients"}
            </p>
          )}
        </section>
        <button className="button primary next" disabled={!ready || !all.length} onClick={() => (window.location.hash += "/review")}>
          Review items
        </button>
      </>,
    );
  }

  const when = (meal: Meal) =>
    `${addDays(from, 6) >= to ? formatDay(meal.date, { weekday: "long" }) : short(meal.date)} ${meal.slot}`;
  // Each card goes in the shorter column.
  const columns: { size: number; cards: Card[] }[] = Array.from({ length: kind === "tablet" ? 2 : 1 }, () => ({ size: 0, cards: [] }));
  for (const card of cards) {
    const column = columns.reduce((a, b) => (b.size < a.size ? b : a));
    column.cards.push(card);
    column.size += card.ingredients.length + 2;
  }

  return frame(
    <header className="apps-header form-header">
      <Back />
      <div className="title">
        <h1>Review items</h1>
        <p className="summary">
          {dates}
          {ready && `, ${mealCount}`}
        </p>
      </div>
      <button className="button primary" disabled={busy || !ready || !items.length} onClick={submit}>
        Add {items.length} {items.length === 1 ? "item" : "items"}
      </button>
    </header>,
    !ready ? (
      <div className="card" key="loading">
        <Placeholder kind="row" count={6} />
      </div>
    ) : (
      <>
        <div className="review">
          {columns.map((column, n) => (
            <div key={n}>
              {column.cards.map((card) => (
                <section key={card.key} className="card">
                  <header>
                    <Photo name={card.name} src={card.photo} />
                    <div>
                      <h2>{card.name}</h2>
                      <p>{card.meals.map(when).join(", ")}</p>
                    </div>
                  </header>
                  {card.ingredients.map((ingredient) => {
                    const { key, on, quantity, storeId } = line(card, ingredient);
                    return (
                      <ItemRow
                        key={key}
                        name={ingredient.name}
                        quantity={quantity}
                        checked={on}
                        faded={!on}
                        note={on ? undefined : card.added ? "Already added" : "Already have"}
                        open={open === key}
                        onCheck={() => choose(key, { on: !on })}
                        onOpen={() => setOpen(key)}
                      >
                        <Options title={ingredient.name} kind={kind} onClose={() => setOpen("")}>
                          <div className="option">
                            <span>Quantity</span>
                            <Stepper value={quantity} onChange={(value) => choose(key, { on: true, quantity: value })} />
                          </div>
                          <p className="buy-at">Buy {ingredient.name.toLowerCase()} at</p>
                          <div className="chips">
                            {stores.map((store) => (
                              <button
                                key={store.id}
                                className="chip"
                                aria-pressed={store.id === storeId}
                                onClick={() => setStoreIds({ ...storeIds, [ingredient.id]: store.id })}
                              >
                                {store.name}
                              </button>
                            ))}
                          </div>
                        </Options>
                      </ItemRow>
                    );
                  })}
                </section>
              ))}
            </div>
          ))}
        </div>
        {bare.length > 0 && (
          <section className="card">
            <h2>No ingredients yet</h2>
            <p className="summary">{bare.join(", ")}</p>
          </section>
        )}
        <section className="card">
          <h2>Add something else</h2>
          {extras.map((item, n) => (
            <div key={n} className="extra">
              <span>{item.name}</span>
              <small>{stores.find((s) => s.id === item.storeId)?.name}</small>
              <button className="remove" aria-label={`Remove ${item.name}`} onClick={() => setExtras(extras.filter((e) => e !== item))}>
                ×
              </button>
            </div>
          ))}
          <form
            className="extra-form"
            onSubmit={(event) => {
              event.preventDefault();
              addExtra();
            }}
          >
            <input
              className="input"
              aria-label="Item"
              maxLength={80}
              autoComplete="off"
              value={extraName}
              onChange={(event) => setExtraName(event.target.value)}
            />
            <select className="input" aria-label="Store" value={extra(extraName).storeId} onChange={(event) => setExtraStore(event.target.value)}>
              {stores.map((store) => (
                <option key={store.id} value={store.id}>
                  {store.name}
                </option>
              ))}
            </select>
            <button className="button" disabled={!extraName.trim()}>
              Add
            </button>
          </form>
        </section>
      </>
    ),
  );
}

type CalendarProps = { today: string; range: Range; meals: Meal[]; onRange: (range: Range) => void };

/** The first tap starts a range and the next one ends it. */
function Calendar({ today, range: [from, to], meals, onRange }: CalendarProps) {
  const [month, setMonth] = useState(monthStart(from));
  const [ending, setEnding] = useState(false);
  const last = addDays(today, DAYS_AHEAD);
  const end = monthStart(month, 1);
  const days: string[] = [];
  for (let day = weekStart(month); day < end || days.length % 7; day = addDays(day, 1)) days.push(day);

  function tap(day: string) {
    const finish = ending && day >= from;
    setEnding(!finish);
    onRange([finish ? from : day, day]);
  }

  return (
    <section className="card calendar">
      <header>
        <h2>{formatDay(month, { month: "long", year: "numeric" })}</h2>
        <button className="arrow" aria-label="Previous month" disabled={month <= today} onClick={() => setMonth(monthStart(month, -1))}>
          <Icon path="M14.5 6l-6 6 6 6" />
        </button>
        <button className="arrow" aria-label="Next month" disabled={end > last} onClick={() => setMonth(end)}>
          <Icon path="M9.5 6l6 6-6 6" />
        </button>
      </header>
      <div>
        {days.slice(0, 7).map((day) => (
          <small key={day}>{formatDay(day, { weekday: "short" })}</small>
        ))}
        {days.map((day) => {
          const look = [
            day < month || day >= end ? "outside" : "",
            day >= from && day <= to ? "in" : "",
            day === from ? "from" : "",
            day === to ? "to" : "",
          ];
          return (
            <button
              key={`day ${day}`}
              className={look.join(" ")}
              aria-label={longDay(day)}
              aria-pressed={day >= from && day <= to}
              disabled={day < today || day > last}
              onClick={() => tap(day)}
            >
              <span>
                {formatDay(day, { day: "numeric" })}
                <i className={meals.some((m) => m.date === day) ? "planned" : undefined} />
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
