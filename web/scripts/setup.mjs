// Run from home-hub/web:
//   node --env-file=.env.local scripts/setup.mjs profiles <profiles.json>   add the profiles, or change their codes
//   node --env-file=.env.local scripts/setup.mjs tablet                     print a one-time tablet setup code (7 days)
import { createHash, randomInt } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import "./retry-fetch.mjs";

const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  db: { schema: "home_hub" },
  auth: { persistSession: false },
});

async function must(query) {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data;
}

const [command, file] = process.argv.slice(2);

if (command === "profiles") {
  const { default: bcrypt } = await import("bcryptjs");
  const tints = { "profile/1": "sky", "profile/2": "blush" }; // the token names used in the setup file
  const { profiles } = JSON.parse(readFileSync(file, "utf8"));
  for (const [index, { name, color, code }] of profiles.entries()) {
    if (!/^\d{4}$/.test(code)) throw new Error(`${name}'s code must be 4 digits`);
    // pgcrypto only reads the $2a$ form.
    const pin_hash = (await bcrypt.hash(code, 10)).replace(/^\$2b\$/, "$2a$");
    const row = { name, color: tints[color] ?? color, pin_hash, sort_order: index + 1, failed_attempts: 0, locked_until: null };
    const [existing] = await must(db.from("profiles").select("id").eq("name", name));
    await must(existing ? db.from("profiles").update(row).eq("id", existing.id) : db.from("profiles").insert(row));
    console.log(`${name} ${existing ? "updated" : "added"}`);
  }
} else if (command === "tablet") {
  const letters = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const code = Array.from({ length: 8 }, () => letters[randomInt(letters.length)]).join("");
  await must(
    db.from("devices").insert({
      name: "Tablet",
      kind: "tablet",
      pairing_hash: createHash("sha256").update(code).digest("hex"),
      pairing_expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    }),
  );
  console.log(`Tablet setup code: ${code.slice(0, 4)} ${code.slice(4)}`);
} else {
  console.error("Use: setup.mjs profiles <file> | tablet");
  process.exitCode = 1;
}
