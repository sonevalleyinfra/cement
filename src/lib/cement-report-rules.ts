import { mulDivRound } from "./money";

/**
 * Cement-wise numbers for the owner: what sold, what it earned, what was bought and what is in
 * stock, for each cement, or added up by brand or by type (OPC / PPC).
 */

export const CEMENT_VIEWS = ["cement", "brand", "type"] as const;
export type CementView = (typeof CEMENT_VIEWS)[number];
export const CEMENT_VIEW_LABELS: Record<CementView, string> = { cement: "Cement", brand: "Brand", type: "Type" };

/** The view in the address; each cement on its own unless it says brand or type. */
export function cementView(text: unknown): CementView {
  return text === "brand" || text === "type" ? text : "cement";
}

export type CementProduct = { id: string; label: string; brand: string; type: string };
/** Sales of one cement in the range. `profitPaise` null = its cost is not known yet. */
export type CementSale = { productId: string; bags: number; salesPaise: number; profitPaise: number | null };

export type CementRow = {
  key: string;
  label: string;
  soldBags: number;
  salesPaise: number;
  /** Profit on the bags whose cost is known; null when none of the sold bags has a cost. */
  profitPaise: number | null;
  profitPerBagPaise: number | null;
  boughtBags: number;
  stockBags: number;
  /** Sold bags as a whole percent of the best seller (for the bar); 0 when nothing sold. */
  share: number;
};

type Sum = Omit<CementRow, "profitPerBagPaise" | "share" | "profitPaise"> & { profitPaise: number; costedBags: number };

function finish(s: Sum, topBags: number): CementRow {
  const known = s.costedBags > 0;
  return {
    key: s.key,
    label: s.label,
    soldBags: s.soldBags,
    salesPaise: s.salesPaise,
    profitPaise: known ? s.profitPaise : null,
    profitPerBagPaise: known ? mulDivRound(s.profitPaise, 1, s.costedBags) : null,
    boughtBags: s.boughtBags,
    stockBags: s.stockBags,
    share: topBags > 0 && s.soldBags > 0 ? Math.max(1, mulDivRound(s.soldBags, 100, topBags)) : 0,
  };
}

/**
 * One row per cement, brand or type: best seller first, then the most stock. A row with nothing
 * sold, bought or in stock is left out. The rows add up to `total`.
 */
export function cementReport(
  view: CementView,
  products: readonly CementProduct[],
  sales: readonly CementSale[],
  boughtBags: ReadonlyMap<string, number>,
  stockBags: ReadonlyMap<string, number>,
): { rows: CementRow[]; total: CementRow } {
  const sold = new Map(sales.map((s) => [s.productId, s]));
  const groups = new Map<string, Sum>();
  const total: Sum = { key: "total", label: "Total", soldBags: 0, salesPaise: 0, profitPaise: 0, costedBags: 0, boughtBags: 0, stockBags: 0 };
  for (const p of products) {
    const s = sold.get(p.id);
    const bought = boughtBags.get(p.id) ?? 0;
    const stock = stockBags.get(p.id) ?? 0;
    if (!s && bought === 0 && stock === 0) continue;
    const [key, label] = view === "cement" ? [p.id, p.label] : view === "brand" ? [`b:${p.brand}`, p.brand] : [`t:${p.type}`, p.type];
    const g = groups.get(key) ?? { key, label, soldBags: 0, salesPaise: 0, profitPaise: 0, costedBags: 0, boughtBags: 0, stockBags: 0 };
    for (const t of [g, total]) {
      t.soldBags += s?.bags ?? 0;
      t.salesPaise += s?.salesPaise ?? 0;
      if (s && s.profitPaise !== null) {
        t.profitPaise += s.profitPaise;
        t.costedBags += s.bags;
      }
      t.boughtBags += bought;
      t.stockBags += stock;
    }
    groups.set(key, g);
  }
  const sums = [...groups.values()];
  const top = Math.max(0, ...sums.map((g) => g.soldBags));
  const rows = sums
    .map((g) => finish(g, top))
    .sort((a, b) => b.soldBags - a.soldBags || b.salesPaise - a.salesPaise || b.stockBags - a.stockBags || a.label.localeCompare(b.label));
  return { rows, total: finish(total, top) };
}

/** The best sellers for the Business overview strip: only cements that sold, at most `max`. */
export function topSellers(rows: readonly CementRow[], max = 3): CementRow[] {
  return rows.filter((r) => r.soldBags > 0).slice(0, max);
}
