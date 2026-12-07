import { getItems, setChecked } from "@/lib/items";

export const dynamic = "force-dynamic";

export function GET() {
  return Response.json(getItems(), { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(request: Request) {
  const body = await request.json().catch(() => null);
  if (typeof body?.id !== "number" || typeof body?.checked !== "boolean") {
    return Response.json({ error: "Invalid item" }, { status: 400 });
  }
  if (!setChecked(body.id, body.checked)) {
    return Response.json({ error: "Item not found" }, { status: 404 });
  }
  return Response.json(getItems());
}
