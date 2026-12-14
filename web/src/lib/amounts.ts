import type { RecipeLine } from "./types";

type Quantity = Pick<RecipeLine, "quantity" | "quantityMax">;

const FRACTIONS: [number, string][] = [
  [1 / 8, "⅛"], [1 / 4, "¼"], [1 / 3, "⅓"], [3 / 8, "⅜"], [1 / 2, "½"], [5 / 8, "⅝"], [2 / 3, "⅔"], [3 / 4, "¾"], [7 / 8, "⅞"],
];
const PLURALS: Record<string, string> = { leaf: "leaves", lb: "lb", oz: "oz", tbsp: "tbsp", tsp: "tsp" };

/** 1.5 becomes "1½". */
function formatNumber(value: number): string {
  const whole = Math.floor(value);
  const fraction = FRACTIONS.find(([n]) => Math.abs(n - (value - whole)) < 0.005)?.[1];
  return fraction ? `${whole || ""}${fraction}` : String(value);
}

export function formatQuantity({ quantity, quantityMax }: Quantity): string {
  if (quantity === null) return "";
  return quantityMax === null ? formatNumber(quantity) : `${formatNumber(quantity)}–${formatNumber(quantityMax)}`;
}

/** "1½ cups", "3 cloves", or just "2" for counted things. */
export function formatAmount(line: Pick<RecipeLine, "quantity" | "quantityMax" | "unit">): string {
  const { unit } = line;
  const many = (line.quantityMax ?? line.quantity ?? 1) > 1;
  const word = unit && many ? (PLURALS[unit] ?? unit + (/(x|ch|sh)$/.test(unit) ? "es" : "s")) : unit;
  return [formatQuantity(line), word].filter(Boolean).join(" ");
}

function parseNumber(text: string): number | null {
  let plain = text;
  for (const [value, symbol] of FRACTIONS) plain = plain.replace(symbol, ` ${value}`);
  const parts = plain.trim().split(/\s+/);
  if (parts.length > 2) return null;
  let total = 0;
  for (const part of parts) {
    const fraction = part.match(/^(\d+)\/(\d+)$/);
    if (!fraction && !/^(\d+\.?\d*|\.\d+)$/.test(part)) return null;
    total += fraction ? Number(fraction[1]) / Number(fraction[2]) : Number(part);
  }
  return total >= 0.001 && total < 100_000 ? Math.round(total * 1000) / 1000 : null;
}

/** Reads "2", "1½", "1 1/2", "0.5" and "2-3". Null when it isn't an amount. */
export function parseQuantity(text: string): Quantity | null {
  if (!text.trim()) return { quantity: null, quantityMax: null };
  const ends = text.split(/-|–|\bto\b/).map(parseNumber);
  const [quantity, quantityMax = null] = ends;
  if (ends.length > 2 || ends.includes(null) || (quantityMax !== null && quantityMax < quantity!)) return null;
  return { quantity, quantityMax };
}
