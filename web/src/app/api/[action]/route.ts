import { type NextRequest, NextResponse } from "next/server";
import { BUILD, COOKIE, DbError, getState, hash, newCode, newToken, rpc } from "@/lib/db";
import { STORE_COLORS } from "@/lib/types";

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
    return NextResponse.json({ error: "Not found" }, { status: 404 });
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
  "add-item": async (body, p_token) => {
    const quantity = body.quantity;
    if (!Number.isInteger(quantity) || (quantity as number) < 1 || (quantity as number) > 99) throw new BadRequest();
    return rpc("add_item", { p_token, p_name: text(body.name, 80), p_store_id: uuid(body.storeId), p_quantity: quantity });
  },
  "check-item": async (body, p_token) =>
    rpc("check_item", { p_token, p_item_id: uuid(body.id), p_checked: flag(body.checked) }),
  "clear-items": async (body, p_token) => {
    if (!Array.isArray(body.ids) || body.ids.length > 500) throw new BadRequest();
    return rpc("clear_items", { p_token, p_item_ids: body.ids.map(uuid), p_cleared: flag(body.cleared) });
  },
  "save-store": async (body, p_token) =>
    rpc("save_store", { p_token, p_id: optional(body.id, uuid), p_name: text(body.name, 40), p_color: color(body.color) }),
  "order-stores": async (body, p_token) => {
    if (!Array.isArray(body.ids) || body.ids.length > 100) throw new BadRequest();
    return rpc("order_stores", { p_token, p_store_ids: body.ids.map(uuid) });
  },
  "save-ingredient": async (body, p_token) =>
    rpc("save_ingredient", {
      p_token,
      p_id: optional(body.id, uuid),
      p_name: text(body.name, 80),
      p_store_id: uuid(body.storeId),
      p_unit: optional(body.unit, (unit) => text(unit, 20)),
    }),
  "delete-ingredient": async (body, p_token) => rpc("delete_ingredient", { p_token, p_id: uuid(body.id) }),
};

export async function POST(request: NextRequest, { params }: Context) {
  const { action } = await params;
  return run(async () => {
    // Other sites can't send JSON here without the browser asking first.
    if (!request.headers.get("content-type")?.startsWith("application/json")) throw new BadRequest();
    const body: unknown = await request.json().catch(() => null);
    if (typeof body !== "object" || body === null) throw new BadRequest();

    if (action === "pair") {
      const code = text((body as Body).code, 20).toUpperCase().replace(/[^A-Z0-9]/g, "");
      const token = newToken();
      const paired = await rpc<boolean>("pair_device", { p_code: hash(code), p_token: hash(token) });
      return reply({ paired }, paired ? token : undefined);
    }
    if (!Object.hasOwn(actions, action)) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return reply(await actions[action](body as Body, hash(request.cookies.get(COOKIE)?.value ?? "")));
  });
}
