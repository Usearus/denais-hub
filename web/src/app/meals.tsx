"use client";

import { type FormEvent, useState } from "react";
import { longDay } from "@/lib/days";
import { haptic } from "@/lib/haptics";
import { photoSrc } from "@/lib/photos";
import { type Meal, type Recipe, type Slot, SLOTS } from "@/lib/types";
import { Sheet } from "./dialogs";
import { Highlight, Photo, useRecipes } from "./recipes";
import { Empty, Placeholder } from "./states";

export const SLOT_NAMES = Object.keys(SLOTS) as Slot[];

/** Shows the change right away, then saves it. */
export type SaveMeal = (action: string, body: unknown, optimistic: (meals: Meal[]) => Meal[]) => Promise<boolean>;

export type Place = { date: string; slot: Slot };

export const mealsAt = (meals: Meal[], { date, slot }: Place) => meals.filter((m) => m.date === date && m.slot === slot);
export const names = (dishes: Meal[]) => dishes.map((m) => m.name).join(", ");

export function addMeal(save: SaveMeal, { date, slot }: Place, dish: Recipe | string) {
  const id = crypto.randomUUID();
  const meal: Meal =
    typeof dish === "string"
      ? { id, date, slot, recipeId: null, name: dish, custom: true, added: false, photoPath: null, photoUrl: null }
      : { id, date, slot, recipeId: dish.id, name: dish.name, custom: false, added: false, photoPath: dish.photoPath, photoUrl: dish.photoUrl };
  return save("add-meal", { id, date, slot, recipeId: meal.recipeId, title: meal.custom ? meal.name : null }, (meals) => [...meals, meal]);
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
      <Icon path={NO_RECIPE[meal.name] ?? CUTLERY} />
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

function AddMeal({ place, save, onClose }: FormProps) {
  const { recipes } = useRecipes();
  const [eatOut, setEatOut] = useState(false);
  const [recipe, setRecipe] = useState<Recipe | null>(null);
  const [note, setNote] = useState("");
  const [search, setSearch] = useState("");

  // For lunch and dinner, dishes built around a meat or fish come first.
  const main = (r: Recipe) => Number(place.slot !== "breakfast" && r.protein !== "meatless" && r.protein !== "powder");
  const query = search.trim().toLowerCase();
  const found = recipes?.filter((r) => r.name.toLowerCase().includes(query)).sort((a, b) => main(b) - main(a));
  const ready = eatOut || !!recipe;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!ready) return;
    // Eating out is named by its note, like "Chipotle".
    addMeal(save, place, eatOut ? note.trim() || EAT_OUT : recipe!);
    haptic("confirm");
    onClose();
  }

  return (
    <Sheet key="add" title={`Add ${place.slot}`} form typing={false} onClose={onClose}>
      <p className="when">{longDay(place.date)}</p>
      <form className="add-meal" onSubmit={submit}>
        <div className="switch">
          {[false, true].map((value) => (
            <button key={String(value)} type="button" aria-pressed={eatOut === value} onClick={() => {
                if (eatOut !== value) haptic("tick");
                setEatOut(value);
              }}>
              {value ? EAT_OUT : "Meal"}
            </button>
          ))}
        </div>
        {eatOut ? (
          <>
            <label htmlFor="eat-out-note">Note</label>
            <input
              id="eat-out-note"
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
              aria-label="Search recipes"
              placeholder="Search recipes"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
            />
            <div className="pick-recipe">
              {!found && <Placeholder kind="tile" count={4} />}
              {found?.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  aria-pressed={recipe?.id === r.id}
                  onClick={() => setRecipe(r)}
                >
                  <Photo name={r.name} src={photoSrc(r.photoPath, r.photoUrl)} />
                  <strong>
                    <Highlight text={r.name} query={query} />
                  </strong>
                </button>
              ))}
              {found?.length === 0 && <Empty text="No recipes match" />}
            </div>
          </>
        )}
        <div className="actions">
          <button type="button" className="button" onClick={onClose}>
            Cancel
          </button>
          <button className="button primary" disabled={!ready}>
            Add to plan
          </button>
        </div>
      </form>
    </Sheet>
  );
}
