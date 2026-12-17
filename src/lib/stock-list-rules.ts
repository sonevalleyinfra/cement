/**
 * Stock screen rules as plain functions (no database, no request).
 * The screen has two tabs: what is in each godown, and what is on each truck.
 */

/** Bags of one cement at one place, as the stock ledger adds them up. */
export type PlaceStock = { productId: string; placeKey: string; placeName: string; kind: string; bags: number };
export type CementLook = { label: string; tone: number };
export type StockItem = { productId: string; label: string; tone: number; bags: number };
export type GodownList = { key: string; name: string; bags: number; items: StockItem[] };

export const STOCK_TABS = ["godown", "trucks"] as const;
export type StockTab = (typeof STOCK_TABS)[number];

/** The tab named in the address; anything else opens the godown tab. */
export function stockTab(text: unknown): StockTab {
  return text === "trucks" ? "trucks" : "godown";
}

/** Total bags in godowns and on trucks. Minus or broken numbers count as nothing. */
export function stockTotals(rows: readonly PlaceStock[]): { godown: number; trucks: number } {
  let godown = 0;
  let trucks = 0;
  for (const r of rows) {
    const bags = Number.isFinite(r.bags) ? Math.max(r.bags, 0) : 0;
    if (r.kind === "godown") godown += bags;
    else if (r.kind === "vehicle") trucks += bags;
  }
  return { godown, trucks };
}

/**
 * One list per godown: its cements with bags, most bags first (same bags: by name).
 * A cement with no bags is left out; a godown with no bags still shows, empty. Godowns are in name order.
 */
export function godownLists(
  rows: readonly PlaceStock[],
  godowns: readonly { key: string; name: string }[],
  look: ReadonlyMap<string, CementLook>,
): GodownList[] {
  const lists = new Map<string, GodownList>(godowns.map((g) => [g.key, { key: g.key, name: g.name, bags: 0, items: [] }]));
  for (const r of rows) {
    if (r.kind !== "godown" || !Number.isFinite(r.bags) || r.bags <= 0) continue;
    const list = lists.get(r.placeKey) ?? { key: r.placeKey, name: r.placeName, bags: 0, items: [] };
    lists.set(r.placeKey, list);
    const cement = look.get(r.productId) ?? { label: "Cement", tone: 0 };
    list.items.push({ productId: r.productId, ...cement, bags: r.bags });
    list.bags += r.bags;
  }
  const all = [...lists.values()];
  for (const list of all) list.items.sort((a, b) => b.bags - a.bags || a.label.localeCompare(b.label));
  return all.sort((a, b) => a.name.localeCompare(b.name));
}
