/**
 * What the New purchase screen remembers from earlier purchases, as plain functions
 * (no database, no request): the last cost of each cement, the last source, the button text.
 */
import { formatINR } from "./money";
import { orderSumText, orderTotalPaise } from "./order-rules";
import { DEFAULT_PURCHASE_SOURCES, parsePurchaseSource } from "./purchase-rules";

export type PastPurchase = { productId: string; unitCostPaise: number | null; reason: string | null };

export type PurchaseDefaults = {
  /** What one bag of each cement cost the last time it was bought, in paise. */
  costByProduct: Record<string, number>;
  /** Where the last purchase came from ("RLJ Chunar"), or null when there is none. */
  source: string | null;
  /** The cement bought last, or null. */
  productId: string | null;
};

/** `rows` must be newest first. */
export function purchaseDefaults(rows: PastPurchase[]): PurchaseDefaults {
  const costByProduct: Record<string, number> = {};
  let source: string | null = null;
  for (const r of rows) {
    if (!(r.productId in costByProduct) && typeof r.unitCostPaise === "number" && r.unitCostPaise > 0) {
      costByProduct[r.productId] = r.unitCostPaise;
    }
    source ??= parsePurchaseSource(r.reason);
  }
  return { costByProduct, source, productId: rows[0]?.productId ?? null };
}

/** A remembered source as the screen holds it: one of the usual sources, or "Other" with its name typed. */
export function splitSource(source: string | null): { source: string; otherSource: string } {
  const usual = DEFAULT_PURCHASE_SOURCES.filter((s) => s !== "Other") as readonly string[];
  if (!source) return { source: DEFAULT_PURCHASE_SOURCES[0], otherSource: "" };
  const match = usual.find((s) => s.toLowerCase() === source.trim().toLowerCase());
  return match ? { source: match, otherSource: "" } : { source: "Other", otherSource: source.trim().slice(0, 60) };
}

/** The source chips to show before "More" is tapped: the picked one first, then the next usual ones. */
export function shortSources(picked: string, count = 3): string[] {
  const usual = DEFAULT_PURCHASE_SOURCES.filter((s) => s !== "Other") as readonly string[];
  const first = usual.includes(picked) ? [picked] : [];
  return [...first, ...usual.filter((s) => s !== picked)].slice(0, count);
}

/** Paise as the rupees typed in a box: 31000 → "310", 31050 → "310.50". */
export function rupeesBoxText(paise: number | undefined): string {
  if (typeof paise !== "number" || !Number.isSafeInteger(paise) || paise <= 0) return "";
  const rest = paise % 100;
  return rest === 0 ? String(paise / 100) : `${Math.floor(paise / 100)}.${String(rest).padStart(2, "0")}`;
}

/** The save button: "Add 600 bags", or "Add purchase" before any bags are typed. */
export function purchaseButtonLabel(bags: number): string {
  if (!Number.isSafeInteger(bags) || bags < 1) return "Add purchase";
  return `Add ${bags.toLocaleString("en-IN")} ${bags === 1 ? "bag" : "bags"}`;
}

/**
 * The bill total above the Add button, to catch a typing slip before saving:
 * one cement "300 bags × ₹255 = ₹76,500", two cements "Bill ₹1,27,500". Null until every line has
 * whole bags and a cost.
 */
export function purchaseTotalText(lines: readonly { bags: number; costPaise: number | null }[]): string | null {
  if (lines.length === 0 || lines.some((l) => !Number.isInteger(l.bags) || l.bags <= 0 || l.costPaise === null || l.costPaise <= 0)) {
    return null;
  }
  if (lines.length === 1) return orderSumText(lines[0].bags, lines[0].costPaise as number);
  const total = lines.reduce((sum, l) => sum + orderTotalPaise(l.bags, l.costPaise as number), 0);
  return `Bill ${formatINR(total, { hidePaise: true })}`;
}
