"use client";

import { type CSSProperties, type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { addDays, formatDay, longDay, monthStart, weekStart } from "@/lib/days";
import { useDrag } from "@/lib/drag";
import { goTo } from "@/lib/nav";
import { photoSrc } from "@/lib/photos";
import { type Meal, type Recipe, SLOTS } from "@/lib/types";
import { addMeal, Icon, MealDialog, MealPhoto, mealsAt, moveMeal, names, type Place, PLUS, type SaveMeal, SLOT_NAMES, tint } from "./meals";
import { Menu } from "./rail";
import { Photo, useRecipes } from "./recipes";

const NEXT = "M9.5 6l6 6-6 6";

// Kept between visits, so the plan opens right away.
let known: { from: string; to: string; meals: Meal[] } | null = null;

/** The month around `day`, plus the ones before and after. */
function useMeals(day: string, version: string, saveMeal: SaveMeal) {
  const [loaded, setLoaded] = useState(known);
  const latest = useRef(0);
  const saving = useRef(0);
  const retry = useRef<ReturnType<typeof setTimeout>>(undefined);
  const from = addDays(monthStart(day, -1), -7);
  const to = addDays(monthStart(day, 2), 14);

  const show = (next: typeof known) => {
    known = next;
    setLoaded(next);
  };

  const load = useCallback(() => {
    clearTimeout(retry.current);
    const mine = ++latest.current;
    const read = async () => {
      try {
        const list = await api<Meal[]>(`meals?from=${from}&to=${to}`);
        if (mine === latest.current && !saving.current) show({ from, to, meals: list });
      } catch {
        if (mine === latest.current) retry.current = setTimeout(read, 5000);
      }
    };
    read();
  }, [from, to]);

  useEffect(() => {
    load();
    return () => {
      latest.current++;
      clearTimeout(retry.current);
    };
  }, [load, version]);

  const save: SaveMeal = async (action, body, optimistic) => {
    latest.current++;
    saving.current++;
    show(known && { ...known, meals: optimistic(known.meals) });
    const saved = await saveMeal(action, body, optimistic);
    if (!--saving.current) load();
    return saved;
  };

  // The month next door is already here while the rest loads. Anything further is not.
  const covered = loaded && loaded.from <= addDays(monthStart(day), -6) && loaded.to >= addDays(monthStart(day, 1), 6);
  return [covered ? loaded.meals : null, save] as const;
}

/** No day means today. */
export type PlanView = { day: string | null; month: boolean };

type PlanProps = {
  today: string;
  version: string;
  kind: "tablet" | "phone";
  view: PlanView;
  notice: ReactNode;
  saveMeal: SaveMeal;
  onView: (view: PlanView) => void;
};

type Dragged = Recipe | (Place & { dishes: Meal[] });

const spot = ({ date, slot }: Place) => `${date} ${slot}`;

export function Plan({ today, version, kind, view, notice, saveMeal, onView }: PlanProps) {
  const day = view.day ?? today;
  const { month } = view;
  const [meals, save] = useMeals(day, version, saveMeal);
  const [open, setOpen] = useState<Place | null>(null);
  const { drag, bind, areaProps } = useDrag<Dragged>((item, target) => {
    const [date, slot] = target.split(" ");
    const to = { date, slot } as Place;
    if ("dishes" in item) moveMeal(save, { date: item.date, slot: item.slot }, to);
    else addMeal(save, to, item);
  });

  const monday = weekStart(day);
  const week = Array.from({ length: 7 }, (_, n) => addDays(monday, n));
  const short = (date: string) => formatDay(date, { month: "short", day: "numeric" });

  function step(by: number) {
    if (!month) return onView({ ...view, day: addDays(day, 7 * by) });
    const next = monthStart(day, by);
    onView({ ...view, day: next === monthStart(today) ? today : next });
  }

  const openRecipe = (id: string) => {
    window.location.hash = `plan/${id}`;
  };

  function cell(place: Place) {
    const key = spot(place);
    if (!meals) return <div key={key} className="slot" />;
    const dishes = mealsAt(meals, place);
    const label = `${longDay(place.date)}, ${place.slot}`;
    const shared = { "data-drop": key, onClick: () => setOpen(place) };
    const over = drag?.over === key ? " over" : "";
    if (!dishes.length) {
      return (
        <button key={key} className={`slot empty-slot${over}`} style={tint(place.slot)} aria-label={`Add ${label}`} {...shared}>
          <Icon path={PLUS} />
        </button>
      );
    }
    return (
      <button key={key} className={`slot${over}`} aria-label={`${label}: ${names(dishes)}`} {...shared} {...bind({ ...place, dishes })}>
        <MealPhoto meal={dishes[0]} />
        <strong>{names(dishes)}</strong>
      </button>
    );
  }

  const unit = month ? "month" : "week";
  const dragged = drag && ("dishes" in drag.item ? drag.item.dishes[0] : drag.item);

  return (
    <main className={kind === "tablet" ? "screen with-rail plan" : "screen with-tabs"}>
      <Menu kind={kind} current="plan" />
      {notice}
      <header className="apps-header">
        <div className="title">
          <h1>Meal plan</h1>
          <p className="summary">{month ? formatDay(day, { month: "long", year: "numeric" }) : `${short(week[0])} to ${short(week[6])}`}</p>
        </div>
        <button className="button create-list" onClick={() => (window.location.hash = "plan/create")}>
          Create shopping list
        </button>
        <button className="arrow" aria-label={`Previous ${unit}`} onClick={() => step(-1)}>
          <Icon path="M14.5 6l-6 6 6 6" />
        </button>
        <button className="arrow" aria-label={`Next ${unit}`} onClick={() => step(1)}>
          <Icon path={NEXT} />
        </button>
      </header>

      <div className="plan-area" {...areaProps}>
        <div className="plan-bar">
          <div className="switch">
            {[false, true].map((value) => (
              <button key={String(value)} aria-pressed={month === value} onClick={() => onView({ ...view, month: value })}>
                {value ? "Month" : "Week"}
              </button>
            ))}
          </div>
          {month &&
            SLOT_NAMES.map((slot) => (
              <span key={slot} className="legend">
                <i style={{ background: `var(--hh-meal-${slot}-accent)` }} />
                {SLOTS[slot]}
              </span>
            ))}
        </div>

        {month && <Month day={day} today={today} meals={meals ?? []} onDay={(next) => onView({ ...view, day: next })} />}
        {kind === "phone" ? (
          (month ? [day] : week).map((date) => (
            <PhoneDay key={date} date={date} today={today} meals={meals} over={drag?.over} bind={bind} onOpen={setOpen} />
          ))
        ) : month ? (
          <section className="card">
            <button className="day-name" onClick={() => onView({ ...view, month: false })}>
              {longDay(day)}
              <Icon path={NEXT} />
            </button>
            <div className="day-slots">{SLOT_NAMES.map((slot) => cell({ date: day, slot }))}</div>
          </section>
        ) : (
          <div className="week">
            <span />
            {SLOT_NAMES.map((slot) => (
              <span key={slot}>{SLOTS[slot]}</span>
            ))}
            {week.map((date) => [
              <div key={date} className={date === today ? "week-day now" : "week-day"}>
                {formatDay(date, { weekday: "short" })}
                <b>{formatDay(date, { day: "numeric" })}</b>
              </div>,
              ...SLOT_NAMES.map((slot) => cell({ date, slot })),
            ])}
          </div>
        )}
        {!month && <Ideas monday={monday} bind={bind} onRecipe={openRecipe} />}
        {drag && dragged && (
          <div className="ghost" style={{ left: drag.x, top: drag.y }} aria-hidden>
            {"custom" in dragged ? <MealPhoto meal={dragged} /> : <Photo name={dragged.name} src={photoSrc(dragged.photoPath, dragged.photoUrl)} />}
            <strong>{dragged.name}</strong>
          </div>
        )}
      </div>

      {open && meals && (
        <MealDialog key={spot(open)} place={open} meals={meals} save={save} onRecipe={openRecipe} onClose={() => setOpen(null)} />
      )}
    </main>
  );
}

type PhoneDayProps = {
  date: string;
  today: string;
  meals: Meal[] | null;
  over?: string;
  bind: (item: Dragged) => object;
  onOpen: (place: Place) => void;
};

function PhoneDay({ date, today, meals, over, bind, onOpen }: PhoneDayProps) {
  return (
    <section className="plan-day">
      <h2 className={date === today ? "now" : undefined}>
        {formatDay(date, { weekday: "short" })} {formatDay(date, { day: "numeric" })}
        {date === today && ", today"}
      </h2>
      <div>
        {SLOT_NAMES.map((slot) => {
          const dishes = meals ? mealsAt(meals, { date, slot }) : [];
          const key = spot({ date, slot });
          return (
            <button
              key={slot}
              className={over === key ? "over" : undefined}
              data-drop={key}
              disabled={!meals}
              onClick={() => onOpen({ date, slot })}
              {...(dishes.length > 0 && bind({ date, slot, dishes }))}
            >
              {dishes.length ? (
                <MealPhoto meal={dishes[0]} />
              ) : (
                <span className="photo" style={tint(slot)}>
                  {meals && <Icon path={PLUS} />}
                </span>
              )}
              <strong style={dishes.length ? undefined : { color: tint(slot).color }}>
                {dishes.length ? names(dishes) : meals && `Add ${slot}`}
              </strong>
              {dishes.length > 0 && <small>{SLOTS[slot]}</small>}
            </button>
          );
        })}
      </div>
    </section>
  );
}

type MonthProps = { day: string; today: string; meals: Meal[]; onDay: (day: string) => void };

function Month({ day, today, meals, onDay }: MonthProps) {
  const first = monthStart(day);
  const end = monthStart(day, 1);
  const days: string[] = [];
  for (let date = weekStart(first); date < end || days.length % 7; date = addDays(date, 1)) days.push(date);

  return (
    <div className="month" style={{ "--weeks": days.length / 7 } as CSSProperties}>
      {days.slice(0, 7).map((date) => (
        <span key={date}>{formatDay(date, { weekday: "short" })}</span>
      ))}
      {days.map((date) => {
        const look = [date < first || date >= end ? "outside" : "", date === today ? "now" : ""].join(" ");
        return (
          <button key={`day ${date}`} className={look} aria-pressed={date === day} aria-label={longDay(date)} onClick={() => onDay(date)}>
            <b>{formatDay(date, { day: "numeric" })}</b>
            {SLOT_NAMES.map((slot) => {
              const dishes = mealsAt(meals, { date, slot });
              if (!dishes.length) return <span key={slot} />;
              const shade = date < today ? "bg" : "fill"; // past meals are paler
              const colors = { "--shade": `var(--hh-meal-${slot}-${shade})`, "--accent": `var(--hh-meal-${slot}-accent)` };
              return (
                <span key={slot} className={date < today ? "meal past" : "meal"} style={{ color: tint(slot).color, ...colors } as CSSProperties}>
                  <span>{names(dishes)}</span>
                </span>
              );
            })}
          </button>
        );
      })}
    </div>
  );
}

type IdeasProps = { monday: string; bind: (recipe: Recipe) => object; onRecipe: (id: string) => void };

/** Mains to drag into the week, in a different order each week. */
function Ideas({ monday, bind, onRecipe }: IdeasProps) {
  const { recipes } = useRecipes();
  const shuffle = ({ id }: Recipe) => [...(monday + id)].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 1_000_003, 7);
  const mains = recipes?.filter((r) => r.category === "main").sort((a, b) => shuffle(a) - shuffle(b));

  return (
    <section className="card ideas">
      <h2>Recipes</h2>
      <div>
        <div className="strip" key={monday}>
          {mains?.map((recipe) => (
            <button key={recipe.id} onClick={() => onRecipe(recipe.id)} {...bind(recipe)}>
              <Photo name={recipe.name} src={photoSrc(recipe.photoPath, recipe.photoUrl)} />
              <strong>{recipe.name}</strong>
            </button>
          ))}
        </div>
        <button onClick={() => goTo("recipes")}>
          <span className="photo no-recipe">
            <Icon path="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16.5 16.5L21 21" />
          </span>
          <strong>Search all</strong>
        </button>
      </div>
    </section>
  );
}
