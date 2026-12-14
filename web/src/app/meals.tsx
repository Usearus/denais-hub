"use client";

import { type FormEvent, useState } from "react";
import { formatAmount } from "@/lib/amounts";
import { longDay } from "@/lib/days";
import { haptic } from "@/lib/haptics";
import { photoSrc } from "@/lib/photos";
import { type Ingredient, type Meal, type Recipe, type Slot, SLOTS } from "@/lib/types";
import { Sheet, Stepper } from "./dialogs";
import { useIngredients } from "./ingredients";
import { Highlight, Photo, RecipeBody, useRecipes } from "./recipes";
import { Empty, Placeholder } from "./states";

export const SLOT_NAMES = Object.keys(SLOTS) as Slot[];

/** Shows the change right away, then saves it. */
export type SaveMeal = (action: string, body: unknown, optimistic: (meals: Meal[]) => Meal[]) => Promise<boolean>;

export type Place = { date: string; slot: Slot };

export const mealsAt = (meals: Meal[], { date, slot }: Place) => meals.filter((m) => m.date === date && m.slot === slot);
export const names = (dishes: Meal[]) => dishes.map((m) => m.name).join(", ");

/** A recipe, eating out or a frozen meal named by its note, or one ingredient and how much. */
export type Dish = Recipe | { kind: "eat_out" | "frozen"; name: string } | { kind: "ingredient"; ingredient: Ingredient; quantity: number };

export function addMeal(save: SaveMeal, { date, slot }: Place, dish: Dish) {
  const id = crypto.randomUUID();
  const none = { recipeId: null, custom: true, ingredientId: null, quantity: null, unit: null, photoPath: null, photoUrl: null };
  let meal: Meal;
  if (!("kind" in dish)) {
    meal = { ...none, id, date, slot, added: false, kind: "recipe", recipeId: dish.id, name: dish.name, custom: false, photoPath: dish.photoPath, photoUrl: dish.photoUrl };
  } else if (dish.kind === "ingredient") {
    const { ingredient, quantity } = dish;
    const amount = formatAmount({ quantity, quantityMax: null, unit: ingredient.unit });
    meal = { ...none, id, date, slot, added: false, kind: "ingredient", name: `${amount} ${ingredient.name}`, ingredientId: ingredient.id, quantity, unit: ingredient.unit };
  } else {
    meal = { ...none, id, date, slot, added: false, kind: dish.kind, name: dish.name };
  }
  const { recipeId, kind, ingredientId, quantity, unit } = meal;
  return save("add-meal", { id, date, slot, recipeId, kind, title: meal.custom ? meal.name : null, ingredientId, quantity, unit }, (meals) => [...meals, meal]);
}

/** If the other meal is planned too, they trade places. */
export function moveMeal(save: SaveMeal, from: Place, to: Place) {
  if (from.date === to.date && from.slot === to.slot) return;
  return save("move-meal", { ...from, toDate: to.date, toSlot: to.slot }, (meals) =>
    meals.map((m) => {
      if (m.date === from.date && m.slot === from.slot) return { ...m, ...to };
      if (m.date === to.date && m.slot === to.slot) return { ...m, ...from };
      return m;
    }),
  );
}

export const PLUS = "M12 5v14M5 12h14";
const CUTLERY = "M7 3v18M4 3v5a3 3 0 0 0 6 0V3M17 21V3c-2.5 1.5-3.5 4.5-3.5 8 0 1.5 1 2.5 3.5 2.5";
const EAT_OUT = "Eat out";
const FROZEN = "Frozen meal";
const SNOWFLAKE = "M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7M9 3.5l3 2.5 3-2.5M9 20.5l3-2.5 3 2.5";
const BOWL = "M3 11h18a9 9 0 0 1-18 0zM9 7.5c0-2 1.5-3.5 3-3.5M14.5 8c.5-2 2-3 3.5-3";
// Older plans also have these.
const NO_RECIPE: Record<string, string> = {
  "Eating out": CUTLERY,
  Leftovers: "M3 9h18M5 9l1.5 10a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1L19 9M8 9V6h8v3",
  Takeout: "M5 8h14l1 12H4zM8.5 11V7a3.5 3.5 0 0 1 7 0v4",
};

export function Icon({ path }: { path: string }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden>
      <path d={path} />
    </svg>
  );
}

export function MealPhoto({ meal }: { meal: Meal }) {
  if (!meal.custom) return <Photo name={meal.name} src={photoSrc(meal.photoPath, meal.photoUrl)} />;
  return (
    <span className="photo no-recipe">
      <Icon path={meal.kind === "frozen" ? SNOWFLAKE : meal.kind === "ingredient" ? BOWL : (NO_RECIPE[meal.name] ?? CUTLERY)} />
    </span>
  );
}

export const tint = (slot: Slot) => ({ background: `var(--hh-meal-${slot}-bg)`, color: `var(--hh-meal-${slot}-text)` });

type TodayMealsProps = { date: string; meals: Meal[]; save: SaveMeal; onRecipe: (id: string) => void };

/** A planned recipe opens with one tap; anything else opens the meal. */
export function TodayMeals({ date, meals, save, onRecipe }: TodayMealsProps) {
  const [open, setOpen] = useState<Slot | null>(null);
  const hour = new Date().getHours();
  const current = hour < 11 ? 0 : hour < 16 ? 1 : 2; // breakfast, lunch, then dinner
  return (
    <section className="card today-card">
      <h2>Meals</h2>
      {SLOT_NAMES.map((slot, index) => {
        const dishes = mealsAt(meals, { date, slot });
        const recipeId = dishes.length === 1 ? dishes[0].recipeId : null;
        const when = index < current ? "past" : index === current ? "now" : "later";
        return (
          <button key={slot} className={`today-meal ${when}${dishes.length ? " planned" : ""}`} onClick={() => (recipeId ? onRecipe(recipeId) : setOpen(slot))}>
            <i className="mark" aria-hidden />
            {dishes.length ? (
              <MealPhoto meal={dishes[0]} />
            ) : (
              <span className="photo" style={tint(slot)}>
                <Icon path={PLUS} />
              </span>
            )}
            <span>
              <small>{SLOTS[slot]}</small>
              <strong style={dishes.length ? undefined : { color: tint(slot).color }}>{dishes.length ? names(dishes) : `Add ${slot}`}</strong>
            </span>
          </button>
        );
      })}
      {open && <MealDialog place={{ date, slot: open }} meals={meals} save={save} onRecipe={onRecipe} onClose={() => setOpen(null)} />}
    </section>
  );
}

type MealDialogProps = {
  place: Place;
  meals: Meal[];
  save: SaveMeal;
  onRecipe: (id: string) => void;
  onClose: () => void;
};

/** An empty meal goes straight to adding; a planned one lists its dishes. */
export function MealDialog({ place, meals, save, onRecipe, onClose }: MealDialogProps) {
  const dishes = mealsAt(meals, place);
  const [mode, setMode] = useState<"dishes" | "add" | "move">(dishes.length ? "dishes" : "add");

  if (mode === "add") return <AddMeal place={place} save={save} onClose={onClose} />;
  if (mode === "move") return <MoveMeal place={place} save={save} onClose={onClose} />;

  function remove(meal: Meal) {
    save("remove-meal", { id: meal.id }, (all) => all.filter((m) => m.id !== meal.id));
    if (dishes.length === 1) onClose();
  }

  return (
    <Sheet title={SLOTS[place.slot]} form typing={false} onClose={onClose}>
      <p className="when">{longDay(place.date)}</p>
      {dishes.map((meal) => {
        const { recipeId } = meal;
        return (
          <div key={meal.id} className="dish">
            <MealPhoto meal={meal} />
            {recipeId ? (
              <button className="name" onClick={() => onRecipe(recipeId)}>
                {meal.name}
              </button>
            ) : (
              <span className="name">{meal.name}</span>
            )}
            <button className="button" aria-label={`Remove ${meal.name}`} onClick={() => remove(meal)}>
              Remove
            </button>
          </div>
        );
      })}
      <div className="actions spaced">
        <button className="button first" onClick={onClose}>
          Close
        </button>
        <button className="button" disabled={!dishes.length} onClick={() => setMode("move")}>
          Move
        </button>
        <button className="button primary" onClick={() => setMode("add")}>
          Add dish
        </button>
      </div>
    </Sheet>
  );
}

type FormProps = { place: Place; save: SaveMeal; onClose: () => void };

function MoveMeal({ place, save, onClose }: FormProps) {
  const [date, setDate] = useState(place.date);
  const [slot, setSlot] = useState(place.slot);

  function submit(event: FormEvent) {
    event.preventDefault();
    moveMeal(save, place, { date, slot });
    onClose();
  }

  return (
    <Sheet key="move" title={`Move ${place.slot}`} form typing={false} onClose={onClose}>
      <p className="when">{longDay(place.date)}</p>
      <form onSubmit={submit}>
        <label htmlFor="move-date">Day</label>
        <input
          id="move-date"
          type="date"
          className="input"
          required
          min="2020-01-01"
          max="2099-12-31"
          value={date}
          onChange={(e) => setDate(e.target.value)}
        />
        <span className="label">Meal</span>
        <div className="chips">
          {SLOT_NAMES.map((s) => (
            <button key={s} type="button" className="chip" aria-pressed={s === slot} onClick={() => setSlot(s)}>
              {SLOTS[s]}
            </button>
          ))}
        </div>
        <div className="actions spaced">
          <button type="button" className="button" onClick={onClose}>
            Cancel
          </button>
          <button className="button primary" disabled={!date || (date === place.date && slot === place.slot)}>
            Move
          </button>
        </div>
      </form>
    </Sheet>
  );
}

type Mode = "meal" | "frozen" | "eat_out";
const MODES: Record<Mode, string> = { meal: "Meal", frozen: FROZEN, eat_out: EAT_OUT };

/** Tapping a recipe shows it before adding. Breakfast and lunch can also be one ingredient, like "2 Eggs". */
function AddMeal({ place, save, onClose }: FormProps) {
  const { recipes } = useRecipes();
  const [ingredients] = useIngredients();
  const [mode, setMode] = useState<Mode>("meal");
  const [chosen, setChosen] = useState<Recipe | null>(null);
  const [viewing, setViewing] = useState<Recipe | null>(null);
  const [picked, setPicked] = useState<Ingredient | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [note, setNote] = useState("");
  const [search, setSearch] = useState("");

  // For lunch and dinner, dishes built around a meat or fish come first.
  const main = (r: Recipe) => Number(place.slot !== "breakfast" && r.protein !== "meatless" && r.protein !== "powder");
  const query = search.trim().toLowerCase();
  const found = recipes?.filter((r) => r.name.toLowerCase().includes(query)).sort((a, b) => main(b) - main(a));
  const simple = place.slot !== "dinner" && query.length > 0;
  const loose = simple ? (ingredients ?? []).filter((i) => i.name.toLowerCase().includes(query)).slice(0, 6) : [];

  function add(dish: Dish) {
    addMeal(save, place, dish);
    haptic("confirm");
    onClose();
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (mode === "meal") return chosen && add(chosen);
    // Named by its note, like "Chipotle" or "Lasagna".
    add({ kind: mode, name: note.trim() || MODES[mode] });
  }

  const back = (
    <button type="button" className="button" onClick={() => (setViewing(null), setPicked(null))}>
      Back
    </button>
  );

  if (viewing) {
    return (
      <Sheet key="recipe" title={viewing.name} form typing={false} onClose={onClose}>
        <div className="meal-recipe">
          <p className="when">
            {longDay(place.date)}
            {viewing.servings && `, serves ${viewing.servings}`}
          </p>
          <Photo name={viewing.name} src={photoSrc(viewing.photoPath, viewing.photoUrl)} />
          <RecipeBody recipe={viewing} />
        </div>
        <div className="actions">
          {back}
          <button className="button primary" onClick={() => add(viewing)}>
            Add to plan
          </button>
        </div>
      </Sheet>
    );
  }

  if (picked) {
    return (
      <Sheet key="ingredient" title={picked.name} form typing={false} onClose={onClose}>
        <p className="when">{longDay(place.date)}</p>
        <span className="label">Amount</span>
        <div className="amount-row">
          <Stepper value={quantity} onChange={setQuantity} />
          {picked.unit && <span>{formatAmount({ quantity, quantityMax: null, unit: picked.unit }).replace(/^\S+ /, "")}</span>}
        </div>
        <div className="actions">
          {back}
          <button className="button primary" onClick={() => add({ kind: "ingredient", ingredient: picked, quantity })}>
            Add to plan
          </button>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet key="add" title={`Add ${place.slot}`} form typing={false} onClose={onClose}>
      <p className="when">{longDay(place.date)}</p>
      <form className="add-meal" onSubmit={submit}>
        <div className="switch">
          {(Object.keys(MODES) as Mode[]).map((value) => (
            <button key={value} type="button" aria-pressed={mode === value} onClick={() => {
                if (mode !== value) haptic("tick");
                setMode(value);
              }}>
              {MODES[value]}
            </button>
          ))}
        </div>
        {mode !== "meal" ? (
          <>
            <label htmlFor="meal-note">Note</label>
            <input
              id="meal-note"
              className="input"
              autoComplete="off"
              maxLength={100}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </>
        ) : (
          <>
            <input
              type="search"
              className="input search"
              aria-label={place.slot === "dinner" ? "Search recipes" : "Search recipes and ingredients"}
              placeholder={place.slot === "dinner" ? "Search recipes" : "Recipes or ingredients"}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
            />
            <div className="pick-recipe">
              {!found && <Placeholder kind="tile" count={4} />}
              {found?.map((r) => (
                <div key={r.id} className={chosen?.id === r.id ? "pick chosen" : "pick"}>
                  <button type="button" className="choose" aria-pressed={chosen?.id === r.id} onClick={() => setChosen(r)}>
                    <Photo name={r.name} src={photoSrc(r.photoPath, r.photoUrl)} />
                    <strong>
                      <Highlight text={r.name} query={query} />
                    </strong>
                  </button>
                  {chosen?.id === r.id && (
                    <button type="button" className="link details" onClick={() => setViewing(r)}>
                      View details
                    </button>
                  )}
                </div>
              ))}
              {found?.length === 0 && !loose.length && <Empty text="No recipes match" />}
            </div>
            {loose.length > 0 && (
              <>
                <span className="label">Ingredients</span>
                <ul className="again">
                  {loose.map((i) => (
                    <li key={i.id}>
                      <button type="button" className="again-add" onClick={() => (setPicked(i), setQuantity(1))}>
                        <Highlight text={i.name} query={query} />
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}
        <div className="actions">
          <button type="button" className="button" onClick={onClose}>
            Cancel
          </button>
          <button className="button primary" disabled={mode === "meal" && !chosen}>
            Add to plan
          </button>
        </div>
      </form>
    </Sheet>
  );
}
