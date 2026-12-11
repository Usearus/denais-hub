/**
 * Shopping list changes made without a connection. They wait here, in order,
 * and survive closing the app, until they can be sent.
 */
export type Queued = { action: string; body: unknown };

/** Safe to send late: checking, quantity, clearing, and adding (which carries an id). */
export const QUEUEABLE = new Set(["check-item", "item-quantity", "add-item", "clear-items"]);

const KEY = "hh-queue";

export function readQueue(): Queued[] {
  if (typeof localStorage === "undefined") return [];
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]") as Queued[];
  } catch {
    return [];
  }
}

export function writeQueue(queue: Queued[]) {
  if (queue.length) localStorage.setItem(KEY, JSON.stringify(queue));
  else localStorage.removeItem(KEY);
}

export function enqueue(change: Queued) {
  writeQueue([...readQueue(), change]);
}
