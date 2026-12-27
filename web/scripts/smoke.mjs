// End-to-end check against the real database. Removes everything it adds.
//   node --env-file=.env.local scripts/smoke.mjs <site> <profiles.json>
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import "./retry-fetch.mjs";

const [site, file] = process.argv.slice(2);
const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  db: { schema: "home_hub" },
  auth: { persistSession: false },
});
const hash = (value) => createHash("sha256").update(value).digest("hex");
const itemName = `Smoke test ${randomBytes(4).toString("hex")}`;
const tokens = [];
const photos = [];

function device() {
  let cookie = "";
  return async (action, body, type = "application/json") => {
    const response = await fetch(`${site}/api/${action}`, {
      method: body ? "POST" : "GET",
      headers: { cookie, "content-type": type },
      body: body && (type === "application/json" ? JSON.stringify(body) : body),
    });
    const set = response.headers.get("set-cookie")?.split(";")[0];
    if (set && set !== cookie) {
      cookie = set;
      tokens.push(hash(set.split("=")[1]));
    }
    const json = response.headers.get("content-type")?.includes("json");
    return { status: response.status, data: json ? await response.json() : await response.arrayBuffer() };
  };
}

try {
  const stranger = device();
  assert.deepEqual((await stranger("state")).data, { access: "none" });
  assert.equal((await stranger("ingredients")).status, 401);

  const setupCode = randomBytes(5).toString("hex").toUpperCase();
  const { error } = await db.from("devices").insert({
    name: "Smoke test",
    kind: "tablet",
    pairing_hash: hash(setupCode),
    pairing_expires_at: new Date(Date.now() + 120_000).toISOString(),
  });
  assert.equal(error, null);
  const tablet = device();
  assert.equal((await tablet("pair", { code: setupCode })).data.paired, true);
  const { stores } = (await tablet("state")).data;

  const saved = await tablet("save-ingredient", { name: itemName, storeId: stores[0].id, unit: "can" });
  const ingredient = saved.data.find((i) => i.name === itemName);
  assert.equal(ingredient.unit, "can");
  const left = await tablet("delete-ingredient", { id: ingredient.id });
  assert.equal(left.data.some((i) => i.name === itemName), false);
  console.log("Tablet: added and deleted an ingredient");

  const { path } = (await tablet("photo", new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), "image/jpeg")).data;
  photos.push(path);
  const recipe = { name: itemName, protein: "meatless", steps: [{ text: "Cook" }], ingredients: [], photo: { path, url: null } };
  const made = (await tablet("save-recipe", recipe)).data;
  assert.equal(made.recipes.find((r) => r.id === made.id).photoPath, path);
  assert.equal((await tablet(`photo?path=${path}`)).data.byteLength, 4);
  assert.equal((await stranger(`photo?path=${path}`)).status, 401);
  assert.equal((await tablet("delete-recipe", { id: made.id })).data.some((r) => r.id === made.id), false);
  console.log(`Tablet: added and deleted a recipe with a photo, ${made.recipes.length - 1} others`);

  const meal = { id: randomUUID(), date: "2099-01-01", slot: "lunch", title: itemName };
  assert.equal((await stranger("add-meal", meal)).status, 401);
  const { plan } = (await tablet("add-meal", meal)).data;
  assert.notEqual((await tablet("move-meal", { ...meal, toDate: "2099-01-02", toSlot: "dinner" })).data.plan, plan);
  const meals = async () => (await tablet("meals?from=2099-01-01&to=2099-01-02")).data.map((m) => `${m.date} ${m.slot} ${m.name}`);
  assert.deepEqual(await meals(), [`2099-01-02 dinner ${itemName}`]);
  // Moved onto a planned meal: both stay, the moved one last.
  const other = { id: randomUUID(), date: "2099-01-01", slot: "lunch", title: `${itemName} 2` };
  await tablet("add-meal", other);
  await tablet("move-meal", { ...other, toDate: "2099-01-02", toSlot: "dinner" });
  assert.deepEqual(await meals(), [`2099-01-02 dinner ${itemName}`, `2099-01-02 dinner ${itemName} 2`]);
  await tablet("remove-meal", { id: other.id });
  const list = { items: [{ name: itemName, storeId: stores[0].id, quantity: 2 }], skippedIds: [], mealIds: [meal.id] };
  assert.equal((await stranger("add-from-plan", list)).status, 401);
  const bought = (await tablet("add-from-plan", list)).data.items.find((i) => i.name === itemName);
  assert.equal(bought.quantity, 2);
  assert.equal((await tablet("add-from-plan", list)).status, 409);
  const fewer = (await tablet("item-quantity", { id: bought.id, quantity: 1 })).data.items.find((i) => i.id === bought.id);
  assert.equal(fewer.quantity, 1);
  console.log("Tablet: added to the list from the plan once, changed its quantity");
  const renamed = { id: bought.id, name: `${itemName} 2` };
  assert.equal((await stranger("rename-item", renamed)).status, 401);
  const after = (await tablet("rename-item", renamed)).data.items.find((i) => i.id === bought.id);
  assert.equal(after.name, renamed.name);
  assert.ok((await tablet("ingredients")).data.some((i) => i.name === renamed.name), "the ingredient is renamed too");
  await tablet("rename-item", { id: bought.id, name: itemName });
  // Added by hand, a rename stays on the list, even with an ingredient's name.
  const byHand = (await tablet("add-item", { name: `${itemName} 2`, quantity: 1, storeId: stores[0].id })).data.items.find((i) => i.name === `${itemName} 2`);
  const own = (await tablet("rename-item", { id: byHand.id, name: `${itemName} 3` })).data.items;
  assert.equal(own.find((i) => i.id === byHand.id).name, `${itemName} 3`);
  assert.equal(own.find((i) => i.id === bought.id).name, itemName);
  assert.deepEqual((await tablet("ingredients")).data.filter((i) => i.name.startsWith(itemName)).map((i) => i.name), [itemName]);
  console.log("Tablet: renamed an item with its ingredient, and a hand-added one on its own");
  await tablet("remove-meal", { id: meal.id });
  assert.deepEqual(await meals(), []);
  console.log("Tablet: planned, moved and removed a meal");

  for (const { name, code } of JSON.parse(readFileSync(file, "utf8")).profiles) {
    const phone = device();
    const phoneCode = (await tablet("phone-code", {})).data.code;
    assert.equal((await phone("pair", { code: phoneCode })).data.paired, true);
    const profile = (await phone("state")).data.profiles.find((p) => p.name === name);
    assert.equal((await phone("sign-in", { profileId: profile.id, pin: code })).data.result, "ok", `${name} signs in`);
    // Sent twice with one id, as after a dropped connection: added once.
    const once = { name: itemName, quantity: 1, storeId: stores[0].id, requestId: crypto.randomUUID() };
    const first = (await phone("add-item", once)).data.items.find((i) => i.name === itemName && !i.checked);
    const added = await phone("add-item", once);
    const item = added.data.items.find((i) => i.name === itemName && !i.checked);
    assert.equal(item.quantity, first.quantity, "a resent item is added once");
    assert.ok((await phone("item-suggestions")).data.some((i) => i.name === itemName), "a hand-added item is offered again");
    await phone("check-item", { id: item.id, checked: true });
    assert.equal((await tablet("state")).data.items.find((i) => i.id === item.id).checked, true);
    console.log(`${name}: signed in, added and checked an item, tablet saw it`);
  }
  console.log("Passed");
} finally {
  await db.from("planned_meals").delete().in("title", [itemName, `${itemName} 2`]);
  await db.from("shopping_items").delete().like("name", `${itemName}%`);
  await db.from("item_suggestions").delete().like("name", `${itemName}%`);
  await db.from("ingredients").delete().in("name", [itemName, `${itemName} 2`]);
  await db.from("recipes").delete().eq("name", itemName);
  if (photos.length) await db.storage.from("home-hub-photos").remove(photos);
  if (tokens.length) await db.from("devices").delete().in("token_hash", tokens);
  await db.from("devices").delete().eq("name", "Smoke test");
}
