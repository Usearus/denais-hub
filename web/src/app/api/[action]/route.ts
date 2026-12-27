import { randomUUID } from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";
import { BUILD, COOKIE, DbError, getState, hash, newCode, newToken, photos, rpc } from "@/lib/db";
import { fetchImage, MAX_IMAGE } from "@/lib/fetch-image";
import { MEAL_KINDS, PROTEINS, SLOTS, STORE_COLORS } from "@/lib/types";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ action: string }> };
type Body = Record<string, unknown>;

class BadRequest extends Error {}

function text(value: unknown, max: number): string {
  if (typeof value !== "string" || !value.trim() || value.length > max) throw new BadRequest();
  return value.trim();
}

function flag(value: unknown): boolean {
  if (typeof value !== "boolean") throw new BadRequest();
  return value;
}

function uuid(value: unknown): string {
  if (typeof value !== "string" || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)) throw new BadRequest();
  return value;
}

function color(value: unknown): string {
  if (typeof value !== "string" || !STORE_COLORS.includes(value)) throw new BadRequest();
  return value;
}

const optional = <T>(value: unknown, read: (value: unknown) => T) => (value == null ? null : read(value));

function list<T>(value: unknown, max: number, read: (value: Body) => T): T[] {
  if (!Array.isArray(value) || value.length > max || value.some((v) => typeof v !== "object" || v === null)) throw new BadRequest();
  return value.map(read);
}

function count(value: unknown, max: number): number {
  if (!Number.isInteger(value) || (value as number) < 1 || (value as number) > max) throw new BadRequest();
  return value as number;
}

function uuids(value: unknown, max: number): string[] {
  if (!Array.isArray(value) || value.length > max) throw new BadRequest();
  return value.map(uuid);
}

function amount(value: unknown): number {
  if (typeof value !== "number" || !(value >= 0.001 && value < 100_000)) throw new BadRequest();
  return value;
}

function day(value: unknown): string {
  if (typeof value !== "string" || !/^20\d\d-\d\d-\d\d$/.test(value)) throw new BadRequest();
  const date = new Date(`${value}T00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new BadRequest();
  return value;
}

function slot(value: unknown): string {
  if (typeof value !== "string" || !Object.hasOwn(SLOTS, value)) throw new BadRequest();
  return value;
}

const PHOTO_PATH = /^recipes\/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.jpg$/;

function photoPath(value: unknown): string {
  if (typeof value !== "string" || !PHOTO_PATH.test(value)) throw new BadRequest();
  return value;
}

function link(value: unknown): string {
  const url = text(value, 2000);
  if (!/^https:\/\//i.test(url) || !URL.canParse(url)) throw new BadRequest();
  return url;
}

function recipe(body: Body) {
  if (typeof body.protein !== "string" || !Object.hasOwn(PROTEINS, body.protein)) throw new BadRequest();
  const photo = body.photo as Body | undefined;
  return {
    name: text(body.name, 100),
    protein: body.protein,
    servings: optional(body.servings, (n) => count(n, 99)),
    notes: optional(body.notes, (notes) => text(notes, 5000)),
    steps: list(body.steps, 100, (s) => ({ section: optional(s.section, (v) => text(v, 100)), text: text(s.text, 5000) })),
    ingredients: list(body.ingredients, 200, (l) => ({
      ingredientId: optional(l.ingredientId, uuid),
      section: optional(l.section, (v) => text(v, 100)),
      quantity: optional(l.quantity, amount),
      quantityMax: optional(l.quantityMax, amount),
      unit: optional(l.unit, (v) => text(v, 20)),
      note: null, // ingredients no longer carry notes like "minced"
      optional: flag(l.optional),
      text: optional(l.text, (v) => text(v, 500)),
    })),
    ...(photo && { photo: { path: photoPath(photo.path), url: optional(photo.url, link) } }),
  };
}

function reply(data: unknown, token?: string) {
  const response = NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  if (token) {
    response.cookies.set(COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 400 * 24 * 60 * 60, // the longest browsers allow; renewed while the app is in use
    });
  }
  return response;
}

async function run(work: () => Promise<Response>): Promise<Response> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof BadRequest) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    if (error instanceof DbError && error.code === "HH401") return NextResponse.json({ error: "Not signed in" }, { status: 401 });
    if (error instanceof DbError && error.code === "23505") return NextResponse.json({ error: "Name taken" }, { status: 409 });
    console.error(error);
    return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
  }
}

export async function GET(request: NextRequest, { params }: Context) {
  const { action } = await params;
  const token = request.cookies.get(COOKIE)?.value;
  return run(async () => {
    if (action === "state") {
      const state = await getState(token);
      const response = reply(state, state.access === "none" ? undefined : token);
      response.headers.set("X-Home-Hub-Build", BUILD);
      return response;
    }
    if (action === "ingredients") return reply(await rpc("list_ingredients", { p_token: hash(token ?? "") }));
    if (action === "item-suggestions") return reply(await rpc("list_item_suggestions", { p_token: hash(token ?? "") }));
    if (action === "recipes") return reply(await rpc("list_recipes", { p_token: hash(token ?? "") }));
    if (action === "meals") {
      const [from, to] = ["from", "to"].map((name) => day(request.nextUrl.searchParams.get(name)));
      if (Date.parse(to) - Date.parse(from) > 150 * 24 * 60 * 60 * 1000) throw new BadRequest();
      return reply(await rpc("list_meals", { p_token: hash(token ?? ""), p_from: from, p_to: to }));
    }
    if (action === "photo") {
      const path = photoPath(request.nextUrl.searchParams.get("path"));
      await rpc("require_device", { p_token: hash(token ?? "") });
      const { data } = await photos().download(path);
      if (!data) return NextResponse.json({ error: "Not found" }, { status: 404 });
      return new Response(data, {
        headers: {
          "Content-Type": "image/jpeg",
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "private, max-age=31536000, immutable", // a new photo gets a new path
        },
      });
    }
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  });
}

async function savePhoto(request: NextRequest) {
  await rpc("require_device", { p_token: hash(request.cookies.get(COOKIE)?.value ?? "") });
  const data = new Uint8Array(await request.arrayBuffer());
  if (data.length > MAX_IMAGE || data[0] !== 0xff || data[1] !== 0xd8 || data[2] !== 0xff) throw new BadRequest();
  const path = `recipes/${randomUUID()}.jpg`;
  const { error } = await photos().upload(path, data, { contentType: "image/jpeg" });
  if (error) throw error;
  return reply({ path });
}

/** The image itself, so the screen can preview and shrink it. */
async function openLink(request: NextRequest, body: Body) {
  await rpc("require_device", { p_token: hash(request.cookies.get(COOKIE)?.value ?? "") });
  const image = await fetchImage(link(body.url)).catch(() => null);
  if (!image) return NextResponse.json({ error: "Not an image" }, { status: 422 });
  return new Response(image.data, {
    headers: { "Content-Type": image.type, "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store" },
  });
}

const actions: Record<string, (body: Body, p_token: string) => Promise<unknown>> = {
  "sign-in": async (body, p_token) => ({
    result: await rpc("sign_in", { p_token, p_profile_id: uuid(body.profileId), p_pin: text(body.pin, 4) }),
  }),
  "sign-out": async (_, p_token) => {
    await rpc("sign_out", { p_token });
    return { ok: true };
  },
  "phone-code": async (_, p_token) => {
    const code = newCode();
    await rpc("create_phone_code", { p_token, p_code: hash(code) });
    return { code };
  },
  "add-item": async (body, p_token) =>
    rpc("add_item", {
      p_token,
      p_name: text(body.name, 80),
      p_store_id: uuid(body.storeId),
      p_quantity: count(body.quantity, 99),
      p_request_id: optional(body.requestId, uuid) ?? null,
    }),
  "add-from-plan": async (body, p_token) =>
    rpc("add_from_plan", {
      p_token,
      p_items: list(body.items, 1000, (item) => ({
        ingredientId: optional(item.ingredientId, uuid),
        name: text(item.name, 200),
        storeId: uuid(item.storeId),
        quantity: count(item.quantity, 10_000),
      })),
      p_skipped_ids: uuids(body.skippedIds, 1000),
      p_meal_ids: uuids(body.mealIds, 1000),
    }),
  "item-quantity": async (body, p_token) =>
    rpc("set_item_quantity", { p_token, p_item_id: uuid(body.id), p_quantity: count(body.quantity, 10_000) }),
  "item-store": async (body, p_token) =>
    rpc("set_item_store", { p_token, p_item_id: uuid(body.id), p_store_id: uuid(body.storeId) }),
  "rename-item": async (body, p_token) =>
    rpc("rename_item", { p_token, p_item_id: uuid(body.id), p_name: text(body.name, 80) }),
  "forget-suggestion": async (body, p_token) => rpc("forget_item_suggestion", { p_token, p_id: uuid(body.id) }),
  "check-item": async (body, p_token) =>
    rpc("check_item", { p_token, p_item_id: uuid(body.id), p_checked: flag(body.checked) }),
  "clear-items": async (body, p_token) =>
    rpc("clear_items", { p_token, p_item_ids: uuids(body.ids, 1000), p_cleared: flag(body.cleared) }),
  "remove-items": async (body, p_token) =>
    rpc("remove_items", { p_token, p_item_ids: uuids(body.ids, 1000), p_removed: flag(body.removed) }),
  "save-store": async (body, p_token) =>
    rpc("save_store", { p_token, p_id: optional(body.id, uuid), p_name: text(body.name, 40), p_color: color(body.color) }),
  "order-stores": async (body, p_token) => rpc("order_stores", { p_token, p_store_ids: uuids(body.ids, 100) }),
  "save-ingredient": async (body, p_token) =>
    rpc("save_ingredient", {
      p_token,
      p_id: optional(body.id, uuid),
      p_name: text(body.name, 80),
      p_store_id: uuid(body.storeId),
      p_unit: optional(body.unit, (unit) => text(unit, 20)),
    }),
  "save-recipe": async (body, p_token) =>
    rpc("save_recipe", { p_token, p_id: optional(body.id, uuid), p_recipe: recipe(body) }),
  "delete-recipe": async (body, p_token) => rpc("delete_recipe", { p_token, p_id: uuid(body.id) }),
  "add-meal": async (body, p_token) => {
    const p_recipe_id = optional(body.recipeId, uuid);
    const p_title = p_recipe_id ? null : text(body.title, 100);
    const p_kind = p_recipe_id ? "recipe" : MEAL_KINDS.find((k) => k !== "recipe" && k === body.kind) ?? "eat_out";
    const ingredient = p_kind === "ingredient";
    return rpc("add_meal", {
      p_token,
      p_id: uuid(body.id),
      p_date: day(body.date),
      p_slot: slot(body.slot),
      p_recipe_id,
      p_title,
      p_kind,
      p_ingredient_id: ingredient ? uuid(body.ingredientId) : null,
      p_quantity: ingredient ? amount(body.quantity) : null,
      p_unit: ingredient ? optional(body.unit, (unit) => text(unit, 20)) : null,
    });
  },
  "move-meal": async (body, p_token) =>
    rpc("move_meal", {
      p_token,
      p_date: day(body.date),
      p_slot: slot(body.slot),
      p_to_date: day(body.toDate),
      p_to_slot: slot(body.toSlot),
    }),
  "remove-meal": async (body, p_token) => rpc("remove_meal", { p_token, p_id: uuid(body.id) }),
  "delete-ingredient": async (body, p_token) => rpc("delete_ingredient", { p_token, p_id: uuid(body.id) }),
};

export async function POST(request: NextRequest, { params }: Context) {
  const { action } = await params;
  return run(async () => {
    // Other sites can't send JSON or a JPEG here without the browser asking first.
    if (action === "photo" && request.headers.get("content-type") === "image/jpeg") return savePhoto(request);
    if (!request.headers.get("content-type")?.startsWith("application/json")) throw new BadRequest();
    const body: unknown = await request.json().catch(() => null);
    if (typeof body !== "object" || body === null) throw new BadRequest();

    if (action === "pair") {
      const code = text((body as Body).code, 20).toUpperCase().replace(/[^A-Z0-9]/g, "");
      const token = newToken();
      const paired = await rpc<boolean>("pair_device", { p_code: hash(code), p_token: hash(token) });
      return reply({ paired }, paired ? token : undefined);
    }
    if (action === "photo-link") return openLink(request, body as Body);
    if (!Object.hasOwn(actions, action)) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return reply(await actions[action](body as Body, hash(request.cookies.get(COOKIE)?.value ?? "")));
  });
}
