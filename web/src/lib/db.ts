import "server-only";
import { createHash, randomBytes, randomInt } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import type { HubState } from "./types";

/** Changes with every deployment, so open screens know to reload. */
export const BUILD = process.env.VERCEL_GIT_COMMIT_SHA ?? "local";

export const COOKIE = "home_hub_device";

export class DbError extends Error {
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message);
  }
}

function connect() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set");
  return createClient(url, key, {
    db: { schema: "home_hub" },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

let client: ReturnType<typeof connect> | undefined;

export async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  client ??= connect();
  const { data, error } = await client.rpc(name, args);
  if (error) throw new DbError(`${name}: ${error.message}`, error.code);
  return data as T;
}

export function photos() {
  client ??= connect();
  return client.storage.from("home-hub-photos");
}

export const hash = (value: string) => createHash("sha256").update(value).digest("hex");
export const newToken = () => randomBytes(32).toString("base64url");

const letters = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I/L
export const newCode = () => Array.from({ length: 8 }, () => letters[randomInt(letters.length)]).join("");

export async function getState(token: string | undefined): Promise<HubState> {
  return token ? rpc<HubState>("get_state", { p_token: hash(token) }) : { access: "none" };
}
