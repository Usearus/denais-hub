"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { formatQuantity, parseQuantity } from "@/lib/amounts";
import { api } from "@/lib/api";
import { haptic } from "@/lib/haptics";
import { photoSrc, uploadPhoto } from "@/lib/photos";
import { guessProtein } from "@/lib/protein";
import { type Ingredient, PROTEINS, type Recipe, type RecipeLine, type Step, type Store } from "@/lib/types";
import { Sheet } from "./dialogs";
import { IngredientForm, useIngredients } from "./ingredients";
import { Back } from "./rail";
import { AddPhoto, type NewPhoto } from "./recipe-photo";
import { EditLine, GrowingText, type Line } from "./recipe-rows";
import { Photo, SectionName } from "./recipes";
import { saveError } from "./stores";

type Draft = {
  name: string;
  servings: string;
  /** Empty until picked; saving then guesses from the ingredients. */
  protein: string;
  notes: string;
  lines: Line[];
  steps: (Step & { key: number })[];
};

let keys = 0;
const newKey = () => ++keys;

const newStep = (section: string | null) => ({ key: newKey(), section, text: "" });

const newLine = (section: string | null): Line => ({
  key: newKey(),
  amount: "",
  ingredientId: null,
  name: "",
  storeId: null,
  section,
  quantity: null,
  quantityMax: null,
  unit: null,
  note: null,
  optional: false,
  text: null,
});

const toDraft = (recipe: Recipe | null): Draft => ({
  name: recipe?.name ?? "",
  servings: recipe?.servings ? String(recipe.servings) : "",
  protein: recipe?.protein ?? "",
  notes: recipe?.notes ?? "",
  lines: recipe?.ingredients.map((l) => ({ ...l, key: newKey(), amount: formatQuantity(l) })) ?? [newLine(null)],
  steps: recipe?.steps.length ? recipe.steps.map((s) => ({ ...s, key: newKey() })) : [newStep(null)],
});

/** Typed-in work survives a trip to another screen; Discard and Save clear it. */
function readDraft(id: string): Draft | null {
  const saved = sessionStorage.getItem(id);
  if (!saved) return null;
  const draft = JSON.parse(saved) as Draft;
  return {
    ...draft,
    lines: draft.lines.map((l) => ({ ...l, key: newKey() })),
    steps: draft.steps.map((s) => ({ ...s, key: newKey() })),
  };
}

type RecipeFormProps = {
  recipe: Recipe | null;
  stores: Store[];
  kind: "tablet" | "phone";
  onSaved: (recipes: Recipe[]) => void;
};

export function RecipeForm({ recipe, stores, kind, onSaved }: RecipeFormProps) {
  const draftId = `recipe-draft-${recipe?.id ?? "new"}`;
  const [draft, setDraft] = useState(() => readDraft(draftId) ?? toDraft(recipe));
  const [photo, setPhoto] = useState<NewPhoto | null>(null);
  const [ingredients, saveIngredient] = useIngredients();
  const [dialog, setDialog] = useState<"photo" | "delete" | "discard" | null>(null);
  const [creating, setCreating] = useState<Line | null>(null);
  const [error, setError] = useState("");
  const [badLine, setBadLine] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  /** The step just added, which takes the cursor. */
  const [grabStep, setGrabStep] = useState<number | null>(null);
  const uploaded = useRef<{ photo: NewPhoto; path: string } | null>(null);

  useLayoutEffect(() => {
    window.scrollTo(0, 0); // newer browsers return a promise, so no shorthand
  }, []);

  function addStep() {
    const step = newStep(draft.steps.at(-1)?.section ?? null);
    setGrabStep(step.key);
    update({ steps: [...draft.steps, step] });
  }

  function update(change: Partial<Draft>) {
    const next = { ...draft, ...change };
    setDraft(next);
    sessionStorage.setItem(draftId, JSON.stringify(next));
  }

  function setLine(key: number, change: Partial<Line>) {
    if (key === badLine) setBadLine(null);
    update({ lines: draft.lines.map((l) => (l.key === key ? { ...l, ...change } : l)) });
  }

  const choose = (line: Line, ingredient: Ingredient) =>
    setLine(line.key, {
      ingredientId: ingredient.id,
      name: ingredient.name,
      storeId: ingredient.storeId,
      unit: line.unit ?? ingredient.unit,
    });

  function stop(message: string, line?: Line) {
    setError(message);
    setBadLine(line?.key ?? null);
  }

  async function save() {
    if (busy) return;
    const { name, servings, notes } = draft;
    if (!name.trim()) return stop("Add a name.");
    if (servings && !/^[1-9]\d?$/.test(servings)) return stop("Servings should be a number from 1 to 99.");

    const lines: RecipeLine[] = [];
    for (const line of draft.lines) {
      const typed = line.name.trim();
      if (!typed && !line.amount.trim()) continue;
      if (!typed) return stop("Choose an ingredient for each amount.", line);
      if (!line.ingredientId && line.text) {
        lines.push(line); // like "1/2 cup water", kept as it is
        continue;
      }
      const ingredientId = line.ingredientId ?? ingredients?.find((i) => i.name.toLowerCase() === typed.toLowerCase())?.id;
      if (!ingredientId) return stop(`“${typed}” isn’t in your ingredients. Choose one, or create it.`, line);
      const quantity = parseQuantity(line.amount);
      if (!quantity) return stop(`“${line.amount}” isn’t an amount.`, line);
      lines.push({ ...line, ...quantity, ingredientId });
    }

    setBusy(true);
    stop("");
    try {
      // Trying again after a failed save doesn't upload the photo twice.
      if (photo && uploaded.current?.photo !== photo) uploaded.current = { photo, path: await uploadPhoto(photo.data) };
      const saved = await api<{ id: string; recipes: Recipe[] }>("save-recipe", {
        id: recipe?.id,
        name,
        protein: draft.protein || guessProtein(name, lines.map((l) => l.name)),
        servings: servings ? Number(servings) : null,
        notes: notes.trim() || null,
        steps: draft.steps.filter((s) => s.text.trim()),
        ingredients: lines,
        ...(photo && { photo: { path: uploaded.current?.path, url: photo.url } }),
      });
      sessionStorage.removeItem(draftId);
      haptic("confirm");
      onSaved(saved.recipes);
      if (recipe) window.history.back();
      else window.location.replace(`#recipes/${saved.id}`);
    } catch (problem) {
      haptic("reject");
      setError(saveError(problem, name));
      setBusy(false);
    }
  }

  function discard() {
    sessionStorage.removeItem(draftId);
    window.history.back();
  }

  /** The draft is only stored once something changes. */
  const leave = () => (photo || sessionStorage.getItem(draftId) ? setDialog("discard") : discard());

  const shownPhoto = photo?.src ?? (recipe && photoSrc(recipe.photoPath, recipe.photoUrl));

  return (
    <>
      <header className="apps-header form-header">
        <Back onClick={leave} />
        <h1>{recipe ? "Edit recipe" : "New recipe"}</h1>
        <button className="button primary" disabled={busy} onClick={save}>
          Save
        </button>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </header>

      <div className="recipe-basics">
        <button className="photo-button" onClick={() => setDialog("photo")}>
          {shownPhoto && <Photo name={draft.name} src={shownPhoto} />}
          <span className="button">{shownPhoto ? "Change" : "Add photo"}</span>
        </button>
        <div>
          <label htmlFor="recipe-name">Name</label>
          <input
            id="recipe-name"
            className="input"
            value={draft.name}
            maxLength={100}
            autoComplete="off"
            onChange={(e) => update({ name: e.target.value })}
          />
          <label htmlFor="recipe-servings">Servings</label>
          <input
            id="recipe-servings"
            className="input"
            inputMode="numeric"
            value={draft.servings}
            maxLength={2}
            autoComplete="off"
            onChange={(e) => update({ servings: e.target.value.trim() })}
          />
          <span className="label">Protein</span>
          <div className="chips on-canvas">
            {Object.entries(PROTEINS).map(([key, name]) => (
              <button key={key} className="chip" aria-pressed={key === draft.protein} onClick={() => update({ protein: key })}>
                {name}
              </button>
            ))}
          </div>
        </div>
      </div>

      <section className="card edit-card">
        <h2>Ingredients</h2>
        <div className="edit-line head" aria-hidden>
          <span>Amount</span>
          <span>Unit</span>
          <span>Ingredient</span>
          <span className="line-store">Store</span>
        </div>
        {draft.lines.map((line, n) => (
          <div key={line.key}>
            <SectionName of={draft.lines} at={n} />
            <EditLine
              line={line}
              bad={line.key === badLine}
              stores={stores}
              ingredients={ingredients}
              onChange={(change) => setLine(line.key, change)}
              onChoose={(ingredient) => choose(line, ingredient)}
              onCreate={() => setCreating(line)}
              onRemove={() => update({ lines: draft.lines.filter((l) => l.key !== line.key) })}
            />
          </div>
        ))}
        <button className="button" onClick={() => update({ lines: [...draft.lines, newLine(draft.lines.at(-1)?.section ?? null)] })}>
          Add ingredient
        </button>
      </section>

      <section className="card edit-card">
        <h2>Steps</h2>
        {draft.steps.map((step, n) => (
          <div key={step.key}>
            <SectionName of={draft.steps} at={n} />
            <div className="edit-step">
              <GrowingText
                grab={step.key === grabStep}
                aria-label={`Step ${n + 1}`}
                placeholder={`Step ${n + 1}`}
                value={step.text}
                onChange={(e) => update({ steps: draft.steps.map((s) => (s.key === step.key ? { ...s, text: e.target.value } : s)) })}
              />
              <button
                className="remove"
                aria-label={`Remove step ${n + 1}`}
                onClick={() => update({ steps: draft.steps.filter((s) => s.key !== step.key) })}
              >
                ×
              </button>
            </div>
          </div>
        ))}
        <button className="button" onClick={addStep}>
          Add step
        </button>
      </section>

      <section className="card edit-card">
        <h2>Notes</h2>
        <GrowingText aria-label="Notes" value={draft.notes} onChange={(e) => update({ notes: e.target.value })} />
      </section>

      {recipe && (
        <button className="button danger delete-recipe" onClick={() => setDialog("delete")}>
          Delete recipe
        </button>
      )}

      {dialog === "photo" && (
        <AddPhoto
          kind={kind}
          onUse={(next) => {
            setPhoto(next);
            setDialog(null);
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === "discard" && (
        <Sheet title="Discard changes?" form typing={false} warning onClose={() => setDialog(null)}>
          <div className="actions">
            <button className="button" onClick={() => setDialog(null)}>
              Keep editing
            </button>
            <button className="button danger" onClick={discard}>
              Discard
            </button>
          </div>
        </Sheet>
      )}
      {dialog === "delete" && recipe && (
        <DeleteRecipe
          recipe={recipe}
          onDeleted={(recipes) => {
            sessionStorage.removeItem(draftId);
            window.addEventListener("popstate", () => onSaved(recipes), { once: true });
            window.history.go(-2);
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {creating && (
        <IngredientForm
          ingredient={null}
          startName={creating.name.trim()}
          stores={stores}
          save={saveIngredient}
          onAdded={(ingredient) => choose(creating, ingredient)}
          onClose={() => setCreating(null)}
        />
      )}
    </>
  );
}

type DeleteRecipeProps = { recipe: Recipe; onDeleted: (recipes: Recipe[]) => void; onClose: () => void };

function DeleteRecipe({ recipe, onDeleted, onClose }: DeleteRecipeProps) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function remove() {
    setBusy(true);
    try {
      onDeleted(await api<Recipe[]>("delete-recipe", { id: recipe.id }));
    } catch {
      haptic("reject");
      setError("That didn’t work. Try again.");
      setBusy(false);
    }
  }

  return (
    <Sheet title={`Delete ${recipe.name}?`} form typing={false} warning onClose={onClose}>
      <p>You can’t undo this.</p>
      <p className="error" role="alert">
        {error}
      </p>
      <div className="actions">
        <button className="button" onClick={onClose}>
          Cancel
        </button>
        <button className="button danger" disabled={busy} onClick={remove}>
          Delete
        </button>
      </div>
    </Sheet>
  );
}
