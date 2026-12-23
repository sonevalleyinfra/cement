/**
 * A sales person's shops screen (Users → a sales person → Shops): admin adds shops to them or removes
 * them. Plain functions (no database, no request) so they are easy to test.
 *
 * Owner's rules (Dec 2026):
 * - A shop has one sales person. Adding a shop that is with someone else moves it to this person
 *   (the screen asks first). Its unfinished orders move too, as when admin changes it on the shop
 *   screen (movesWithSalesRep).
 * - Removing leaves the shop with nobody. Its unfinished orders stay with the person who had them,
 *   so they can still finish them; new orders then follow orderSalesRep (and admins are told).
 * - Only an active sales person can get shops. Any person's shops can be removed, so admin can
 *   clear the shops of someone who has left.
 * - Every add and remove writes one activity row (retailer assign_sales_rep).
 */
import { LOCALE } from "./locale";
import { matchesRetailerSearch } from "./retailer-rules";
import { checkSalesRepPick, type SalesRepCandidate } from "./sales-rep-rules";

export type RepShopChange = "add" | "remove";

export type RepShopPlan =
  | {
      ok: true;
      /** Nothing to do: the shop is already where admin wants it (a second tap, or an old screen). */
      unchanged: boolean;
      /** The shop's sales person before and after. */
      before: string | null;
      after: string | null;
      /** True when the shop's unfinished orders go to the new sales person. */
      movesOrders: boolean;
    }
  | { ok: false; error: string };

/**
 * Checks one Add or Remove before it is saved.
 * `shop` is the shop as it is now (undefined = not found); `rep` is the sales person (looked up by id).
 */
export function planRepShopChange(
  change: RepShopChange,
  repId: string,
  shop: { salesRepId: string | null } | undefined,
  rep: SalesRepCandidate | undefined,
): RepShopPlan {
  if (!shop) return { ok: false, error: "Shop not found." };
  const before = shop.salesRepId;
  if (change === "add") {
    if (before === repId) return { ok: true, unchanged: true, before, after: before, movesOrders: false };
    const pick = checkSalesRepPick(repId, rep);
    if (!pick.ok) return pick;
    return { ok: true, unchanged: false, before, after: repId, movesOrders: true };
  }
  if (before === null) return { ok: true, unchanged: true, before, after: null, movesOrders: false };
  if (before !== repId) return { ok: false, error: "This shop is with someone else now." };
  return { ok: true, unchanged: false, before, after: null, movesOrders: false };
}

/** Adding asks first when the shop is with another sales person (it would move from them). */
export function addNeedsConfirm(shopRepId: string | null, repId: string): boolean {
  return shopRepId !== null && shopRepId !== repId;
}

export type RepShopRow = {
  id: string;
  name: string;
  place: string;
  phone: string;
  salesRepId: string | null;
  active: boolean;
  areaName?: string | null;
  ownerName?: string | null;
};

/**
 * The two parts of the screen, each A to Z (capitals do not matter):
 * - mine: every shop with this person, switched-off ones too (so they can be removed);
 * - other: switched-on shops with someone else or nobody, only those that match the search box.
 */
export function splitRepShops<T extends RepShopRow>(
  shops: readonly T[],
  repId: string,
  query: string,
): { mine: T[]; other: T[] } {
  const sorted = [...shops].sort((a, b) => a.name.localeCompare(b.name, LOCALE, { sensitivity: "base" }));
  return {
    mine: sorted.filter((s) => s.salesRepId === repId),
    other: sorted.filter((s) => s.salesRepId !== repId && s.active && matchesRetailerSearch(s, query)),
  };
}
