// End-to-end check against the real database. Removes everything it adds.
//   node --env-file=.env.local scripts/smoke.mjs <site> <profiles.json>
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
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

function device() {
  let cookie = "";
  return async (action, body) => {
    const response = await fetch(`${site}/api/${action}`, {
      method: body ? "POST" : "GET",
      headers: { cookie, "content-type": "application/json" },
      body: body && JSON.stringify(body),
    });
    const set = response.headers.get("set-cookie")?.split(";")[0];
    if (set && set !== cookie) {
      cookie = set;
      tokens.push(hash(set.split("=")[1]));
    }
    return { status: response.status, data: await response.json() };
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

  for (const { name, code } of JSON.parse(readFileSync(file, "utf8")).profiles) {
    const phone = device();
    const phoneCode = (await tablet("phone-code", {})).data.code;
    assert.equal((await phone("pair", { code: phoneCode })).data.paired, true);
    const profile = (await phone("state")).data.profiles.find((p) => p.name === name);
    assert.equal((await phone("sign-in", { profileId: profile.id, pin: code })).data.result, "ok", `${name} signs in`);
    const added = await phone("add-item", { name: itemName, quantity: 1, storeId: stores[0].id });
    const item = added.data.items.find((i) => i.name === itemName && !i.checked);
    await phone("check-item", { id: item.id, checked: true });
    assert.equal((await tablet("state")).data.items.find((i) => i.id === item.id).checked, true);
    console.log(`${name}: signed in, added and checked an item, tablet saw it`);
  }
  console.log("Passed");
} finally {
  await db.from("shopping_items").delete().eq("name", itemName);
  await db.from("ingredients").delete().eq("name", itemName);
  if (tokens.length) await db.from("devices").delete().in("token_hash", tokens);
  await db.from("devices").delete().eq("name", "Smoke test");
}
