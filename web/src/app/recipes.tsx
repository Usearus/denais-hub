"use client";

import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { formatAmount } from "@/lib/amounts";
import { api } from "@/lib/api";
import { getLauncher } from "@/lib/launcher";
import { photoSrc } from "@/lib/photos";
import { CATEGORIES, type Recipe, type Store, STORE_COLORS } from "@/lib/types";
import { Menu } from "./rail";
import { RecipeForm } from "./recipe-form";

// Kept between visits, so the library opens right away.
let known: Recipe[] | null = null;

let saves = 0;

export function useRecipes() {
  const [recipes, setRecipes] = useState(known);
  const [offline, setOffline] = useState(false);

  const show = (list: Recipe[]) => {
    saves++;
    known = list;
    setRecipes(list);
  };

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let open = true;
    const load = () => {
      const started = saves;
      api<Recipe[]>("recipes").then(
        (list) => {
          if (saves === started) known = list;
          if (!open) return;
          setRecipes(known);
          setOffline(false);
        },
        () => {
          if (!open) return;
          setOffline(true);
          timer = setTimeout(load, 5000);
        },
      );
    };
    load();
    return () => {
      open = false;
      clearTimeout(timer);
    };
  }, []);

  return { recipes, offline, show };
}

const BACK_TO: Record<string, string> = { recipes: "Recipes", plan: "Meal plan", today: "Today", home: "Home" };

/** `from` is the section it was opened from, which is also where Back goes. */
type RecipesProps = { from: string; id?: string; edit: boolean; stores: Store[]; kind: "tablet" | "phone" };

export function Recipes({ from, id, edit, stores, kind }: RecipesProps) {
  const { recipes, offline, show } = useRecipes();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const scroll = useRef(0);
  const recipe = recipes?.find((r) => r.id === id);

  let screen: ReactNode;
  if (id === "new" || (recipe && edit)) {
    screen = <RecipeForm key={id} recipe={recipe ?? null} stores={stores} kind={kind} onSaved={show} />;
  } else if (recipe) {
    screen = <Detail key={id} recipe={recipe} stores={stores} from={from} />;
  } else if (id) {
    screen = (
      <header className="apps-header">
        <Back from={from} />
        {recipes && <p>That recipe was deleted.</p>}
      </header>
    );
  } else {
    screen = (
      <Library recipes={recipes} search={search} category={category} scroll={scroll} onSearch={setSearch} onCategory={setCategory} />
    );
  }

  return (
    <main className={kind === "tablet" ? "screen with-rail" : "screen with-tabs"}>
      <Menu kind={kind} current={from === "home" ? "" : from} />
      {offline && (
        <p className="offline" role="status">
          Can’t reach Home Hub
        </p>
      )}
      {screen}
    </main>
  );
}

type LibraryProps = {
  recipes: Recipe[] | null;
  search: string;
  category: string;
  scroll: { current: number };
  onSearch: (text: string) => void;
  onCategory: (category: string) => void;
};

function Library({ recipes, search, category, scroll, onSearch, onCategory }: LibraryProps) {
  useLayoutEffect(() => {
    window.scrollTo(0, scroll.current);
    const remember = () => {
      scroll.current = window.scrollY;
    };
    window.addEventListener("scroll", remember);
    return () => window.removeEventListener("scroll", remember);
  }, [scroll]);

  const query = search.trim().toLowerCase();
  const found = recipes?.filter(
    (r) =>
      (!category || r.category === category) &&
      (r.name.toLowerCase().includes(query) || r.ingredients.some((l) => l.name.toLowerCase().includes(query))),
  );

  return (
    <>
      <header className="apps-header">
        <button className="button no-rail" onClick={() => window.history.back()}>
          Home
        </button>
        <div className="title">
          <h1>Recipes</h1>
          <p className="summary">{found && `${found.length} ${found.length === 1 ? "recipe" : "recipes"}`}</p>
        </div>
        <button className="button primary" onClick={() => (window.location.hash = "recipes/new")}>
          New recipe
        </button>
      </header>
      <input
        type="search"
        className="input search"
        aria-label="Search recipes or ingredients"
        placeholder="Search recipes or ingredients"
        value={search}
        onChange={(event) => onSearch(event.target.value)}
      />
      <div className="chips on-canvas">
        {Object.entries({ "": "All", ...CATEGORIES }).map(([key, name]) => (
          <button key={key} className="chip" aria-pressed={key === category} onClick={() => onCategory(key)}>
            {name}
          </button>
        ))}
      </div>
      <div className="library">
        {found?.map((recipe) => (
          <button key={recipe.id} className="tile" onClick={() => (window.location.hash = `recipes/${recipe.id}`)}>
            <Photo name={recipe.name} src={photoSrc(recipe.photoPath, recipe.photoUrl)} />
            <strong>{recipe.name}</strong>
            <span>{recipe.servings ? `Serves ${recipe.servings}` : CATEGORIES[recipe.category]}</span>
          </button>
        ))}
      </div>
      {found?.length === 0 && <p className="none">No recipes found</p>}
    </>
  );
}

/** A tinted tile with the first letter when there is no photo, or it no longer loads. */
export function Photo({ name, src }: { name: string; src: string | null }) {
  const [broken, setBroken] = useState<string | null>(null);
  const color = STORE_COLORS[[...name].reduce((sum, c) => sum + c.charCodeAt(0), 0) % STORE_COLORS.length];
  return (
    <span className="photo" style={{ background: `var(--hh-tint-${color}-fill)`, color: `var(--hh-tint-${color}-text)` }}>
      {src && src !== broken ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(src)} />
      ) : (
        <span aria-hidden>{name.trim().charAt(0).toUpperCase()}</span>
      )}
    </span>
  );
}

function Back({ from }: { from: string }) {
  return (
    <button className="back" onClick={() => window.history.back()}>
      <i aria-hidden />
      {BACK_TO[from]}
    </button>
  );
}

/** The screen stays on while a recipe is open. */
function useKeepAwake() {
  useEffect(() => {
    const launcher = getLauncher();
    if (launcher) {
      launcher.keepAwake?.(true);
      return () => launcher.keepAwake?.(false);
    }
    let lock: WakeLockSentinel | undefined;
    let open = true;
    const ask = async () => {
      if (document.hidden) return;
      const granted = await navigator.wakeLock?.request("screen").catch(() => undefined);
      if (open) lock = granted;
      else granted?.release();
    };
    ask();
    document.addEventListener("visibilitychange", ask); // hiding the page drops it
    return () => {
      open = false;
      lock?.release();
      document.removeEventListener("visibilitychange", ask);
    };
  }, []);
}

function Detail({ recipe, stores, from }: { recipe: Recipe; stores: Store[]; from: string }) {
  useKeepAwake();
  useLayoutEffect(() => {
    window.scrollTo(0, 0); // newer browsers return a promise, so no shorthand
  }, []);
  const edit = () => {
    window.location.hash += "/edit";
  };

  return (
    <>
      <header className="apps-header">
        <Back from={from} />
        <button className="button" onClick={edit}>
          Edit
        </button>
      </header>
      <div className="recipe-top">
        <Photo name={recipe.name} src={photoSrc(recipe.photoPath, recipe.photoUrl)} />
        <div>
          <h1>{recipe.name}</h1>
          <p className="summary">
            {CATEGORIES[recipe.category]}
            {recipe.servings && `, serves ${recipe.servings}`}
          </p>
        </div>
      </div>
      <div className="recipe-columns">
        <section className="card">
          <h2>Ingredients</h2>
          {recipe.ingredients.map((line, n) => {
            const store = stores.find((s) => s.id === line.storeId);
            return (
              <div key={n}>
                <SectionName of={recipe.ingredients} at={n} />
                <div className="line">
                  <div>
                    <strong>{line.name}</strong>
                    {(line.note || line.optional) && (
                      <span className="note">{[line.note, line.optional && "optional"].filter(Boolean).join(", ")}</span>
                    )}
                    {store && <span style={{ color: `var(--hh-tint-${store.color}-text)` }}>{store.name}</span>}
                  </div>
                  {/* Without an ingredient, the name already says how much: "1/2 cup water". */}
                  {line.ingredientId && <span>{formatAmount(line)}</span>}
                </div>
              </div>
            );
          })}
          {!recipe.ingredients.length && <Empty text="No ingredients yet" action="Add ingredients" onClick={edit} />}
        </section>
        <section className="card">
          <h2>Steps</h2>
          {recipe.steps.map((step, n) => (
            <div key={n}>
              <SectionName of={recipe.steps} at={n} />
              <div className="step">
                <i>{n + 1}</i>
                <p>{step.text}</p>
              </div>
            </div>
          ))}
          {!recipe.steps.length && <Empty text="No steps yet" action="Add steps" onClick={edit} />}
        </section>
      </div>
      {recipe.notes && (
        <section className="card notes">
          <h2>Notes</h2>
          <p>{recipe.notes}</p>
        </section>
      )}
    </>
  );
}

/** A heading like "Sauce", where a new section starts. */
export function SectionName({ of, at }: { of: { section?: string | null }[]; at: number }) {
  const { section } = of[at];
  return section && section !== of[at - 1]?.section ? <h3>{section}</h3> : null;
}

function Empty({ text, action, onClick }: { text: string; action: string; onClick: () => void }) {
  return (
    <div className="empty">
      <p>{text}</p>
      <button className="button" onClick={onClick}>
        {action}
      </button>
    </div>
  );
}
