/**
 * Retailer ledger rules as plain functions (no database) so they are easy to test.
 * Source: docs/idea.md section 5 (Retailer dues) and section 3 (Order flow).
 *
 * Choices where the spec is silent:
 * - Amounts are SIGNED integer paise: positive = debit (retailer owes), negative = credit.
 * - Each DISPATCH posts one debit (kind "order_debit"): the bags sent x the order's rate at
 *   that moment (spec 3.3). Approval posts nothing. So a rate change or a cancel only touches
 *   bags that were never billed, and needs no correcting entry.
 * - Entries are never edited; only new rows are added.
 * - One ledger per retailer. One opening balance per retailer. It may be negative (retailer has advance).
 * - Payments post a credit ("receipt_credit", minus the amount); a reversed payment posts a
 *   "receipt_reversal" row with plus the amount and the payment's id (receipt-reversal.ts).
 *   Reversals from before that kind existed are "receipt_credit" rows with plus the amount, and
 *   stay so (append-only): every reader treats both alike. The books check I7 sums every row of a
 *   payment by receipt_id, whatever its kind, so it covers both.
 * - An admin may reverse a dispatch (all of it, or bags returned; v2 B2): a "dispatch_reversal" row
 *   with minus the returned bags x that load's rate, linked to the order and to the reversal dispatch
 *   row (lib/reversals.ts). For aging it cancels that load's debit, not the oldest dues (due-items.ts).
 * - Admin may add an adjustment (+ the retailer owes more, - owes less) with a reason, to fix
 *   anything else.
 * - Retailers can see their own ledger: their total dues, what came (no dispatch amounts) and their
 *   payments (ledger-view-rules.ts).
 */
import { parseRupeesToPaise } from "./money";
import { checkReason } from "./receipt-rules";

export const LEDGER_KINDS = [
  "opening",
  "order_debit",
  "receipt_credit",
  "adjustment",
  "receipt_reversal",
  "dispatch_reversal",
] as const;
export type LedgerKind = (typeof LEDGER_KINDS)[number];

export type LedgerEntry = {
  retailerId: string;
  kind: LedgerKind;
  /** Signed paise: + debit, - credit. */
  amountPaise: number;
  orderId?: string | null;
};

export type EntryResult = { ok: true; entry: LedgerEntry } | { ok: false; error: string };

/** Entries with the balance after each one, in the order given (oldest first). */
export function withRunningBalance<T extends { amountPaise: number }>(
  entries: readonly T[],
): (T & { balancePaise: number })[] {
  let sum = 0;
  return entries.map((e) => {
    sum += e.amountPaise;
    return { ...e, balancePaise: sum };
  });
}

/**
 * For the ledger screens: the balance after each entry is worked out oldest first (given in that
 * order), then the list is shown newest first, like the supplier account. Each row keeps its own
 * balance-after, so the top row's balance is the balance now.
 */
export function newestFirstWithBalance<T extends { amountPaise: number }>(
  oldestFirst: readonly T[],
): (T & { balancePaise: number })[] {
  return withRunningBalance(oldestFirst).reverse();
}

export function sumPaise(entries: readonly { amountPaise: number }[]): number {
  return entries.reduce((n, e) => n + e.amountPaise, 0);
}

/** Balance of one retailer (positive = the retailer owes, negative = advance). */
export function balanceOf(entries: readonly { retailerId: string; amountPaise: number }[], retailerId: string): number {
  return sumPaise(entries.filter((e) => e.retailerId === retailerId));
}

/** What the retailer owes: only positive balances count as dues (an advance is not negative dues). */
export function duesFrom(balancePaise: number): number {
  return Math.max(0, balancePaise);
}

/** Order debit = bags x rate per bag, in paise. Needs whole bags >= 1 and a rate >= 1 paise. */
export function orderDebitPaise(bags: number, ratePaise: number | null | undefined): number | null {
  if (!Number.isInteger(bags) || bags < 1) return null;
  if (ratePaise == null || !Number.isInteger(ratePaise) || ratePaise < 1) return null;
  const total = bags * ratePaise;
  // Money columns are bigint, so the only limit is what JavaScript can count exactly.
  return Number.isSafeInteger(total) ? total : null;
}

/** Largest opening balance we accept: â‚¹100 crore (a typo guard, not a real business limit). */
export const MAX_OPENING_PAISE = 100 * 1_00_00_000 * 100;

/**
 * The debit entry for one dispatch: the bags sent x the rate they were sent at.
 * Linked to the order. One entry per dispatch.
 */
export function dispatchEntry(
  order: { id: string; retailerId: string },
  bags: number,
  ratePaise: number | null,
): EntryResult {
  const amount = orderDebitPaise(bags, ratePaise);
  if (amount === null) return { ok: false, error: "The dispatch needs bags and a rate before it can be billed." };
  return {
    ok: true,
    entry: { retailerId: order.retailerId, kind: "order_debit", amountPaise: amount, orderId: order.id },
  };
}

/** Opening balance: one per retailer. Zero is not allowed (nothing to record). */
/**
 * The opening amount typed in rupees, as paise: "1500.50" → 150050, "1,50,000" → 15000000.
 * Null when empty, not a number, below ₹0.01, or with more than 2 decimals. The sign comes from the
 * "Owes us / Paid in advance" choice, never from the box. (The old box dropped the "." and turned
 * ₹1500.50 into ₹1,50,050.)
 */
export function parseOpeningAmount(text: string): number | null {
  const paise = parseRupeesToPaise(text);
  return paise !== null && paise > 0 ? paise : null;
}

export function openingEntry(
  existing: readonly { kind: string; retailerId: string }[],
  retailerId: string,
  amountPaise: number,
): EntryResult {
  if (!Number.isInteger(amountPaise) || amountPaise === 0) {
    return { ok: false, error: "Enter an amount in whole paise that is not zero." };
  }
  if (Math.abs(amountPaise) > MAX_OPENING_PAISE) return { ok: false, error: "That amount is too large." };
  if (existing.some((e) => e.kind === "opening" && e.retailerId === retailerId)) {
    return { ok: false, error: "Opening balance is already set for this retailer." };
  }
  return { ok: true, entry: { retailerId, kind: "opening", amountPaise } };
}

/** Admin's manual adjustment: signed, not zero, with a reason (stored as the ledger note). */
export function adjustmentEntry(
  retailerId: string,
  amountPaise: number,
  reason: unknown,
): { ok: true; entry: LedgerEntry; note: string } | { ok: false; error: string } {
  if (!Number.isSafeInteger(amountPaise) || amountPaise === 0) return { ok: false, error: "Enter the amount." };
  if (Math.abs(amountPaise) > MAX_OPENING_PAISE) return { ok: false, error: "That amount is too large." };
  const r = checkReason(reason);
  if (!r.ok) return r;
  return { ok: true, entry: { retailerId, kind: "adjustment", amountPaise }, note: r.reason };
}

/** Admin & Accounts see all ledgers; sales sees only assigned retailers; retailer sees only own. */
export function canViewLedger(
  roles: { admin: boolean; accounts: boolean; sales: boolean; retailer: boolean },
  ownRetailerId: string | null,
  retailerId: string,
  sales?: { userId: string; salesRepId: string | null },
): boolean {
  if (roles.admin || roles.accounts) return true;
  if (roles.sales && sales?.salesRepId && sales.salesRepId === sales.userId) return true;
  return roles.retailer && ownRetailerId !== null && ownRetailerId === retailerId;
}
