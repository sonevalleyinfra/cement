/**
 * Account statements (a retailer's ledger, a supplier account) as plain functions (no database).
 * Source: docs/idea.md section 9 ("a retailer statement", "Supplier account statement (per brand)").
 *
 * A statement for a date range = the opening balance (every entry before the range), every entry
 * in the range with the balance after it, and the closing balance.
 * It must reconcile: opening + entries in the range = closing, and closing = the sum of every
 * entry up to the end of the range, counted separately. `reconciles` is false if not (shown on screen).
 */
import type { ReportRange } from "./report-range";

export type Position = "before" | "in" | "after";

export type Statement<T> = {
  openingPaise: number;
  entries: (T & { balancePaise: number })[];
  /** Sum of the plus entries in the range (owed more). */
  debitsPaise: number;
  /** Sum of the minus entries in the range, as a minus number (owed less). */
  creditsPaise: number;
  closingPaise: number;
  /** True when opening + entries = closing = sum of everything up to the end of the range. */
  reconciles: boolean;
};

/** Which total a row counts in: "debit" (Billed) or "credit" (Paid / credited). */
export type StatementSide = "debit" | "credit";

/**
 * Builds the statement. `rows` must be oldest first; `position` says where each row falls.
 * `side` puts a row in Billed or Paid; by default a plus row is billed and a minus row is paid.
 * A correction belongs with what it corrects: a reversed payment lowers Paid, it is not a new bill
 * (beta test, Dec 2026: "Billed ₹46,045.50" for ₹17,537.50 of goods). See `retailerEntrySide`.
 */
export function buildStatement<T extends { amountPaise: number }>(
  rows: readonly T[],
  position: (row: T) => Position,
  side: (row: T) => StatementSide = (r) => (r.amountPaise > 0 ? "debit" : "credit"),
): Statement<T> {
  let opening = 0;
  let upToEnd = 0;
  let debits = 0;
  let credits = 0;
  const inside: T[] = [];
  for (const r of rows) {
    if (!Number.isSafeInteger(r.amountPaise)) throw new RangeError("Amounts must be whole paise");
    const where = position(r);
    if (where === "after") continue;
    upToEnd += r.amountPaise;
    if (where === "before") opening += r.amountPaise;
    else {
      inside.push(r);
      if (side(r) === "debit") debits += r.amountPaise;
      else credits += r.amountPaise;
    }
  }
  let running = opening;
  const entries = inside.map((r) => {
    running += r.amountPaise;
    return { ...r, balancePaise: running };
  });
  const closing = opening + debits + credits;
  return {
    openingPaise: opening,
    entries,
    debitsPaise: debits,
    creditsPaise: credits,
    closingPaise: closing,
    reconciles: closing === upToEnd && running === closing,
  };
}

/**
 * A shop's ledger row in its statement: goods sent and goods returned are Billed (a return lowers it);
 * payments and reversed payments are Paid (a reversal lowers it). Opening and adjustments go by sign.
 */
export function retailerEntrySide(row: { kind: string; amountPaise: number }): StatementSide {
  if (row.kind === "order_debit" || row.kind === "dispatch_reversal") return "debit";
  if (row.kind === "receipt_credit" || row.kind === "receipt_reversal") return "credit";
  return row.amountPaise > 0 ? "debit" : "credit";
}

/**
 * Where a row falls when either end may be open (a shop's ledger "Filter by date"): no `start` = from the
 * first entry, no `end` = up to now. `start` included, `end` excluded, like the reports.
 */
export function byOptionalMoment(range: { start: Date | null; end: Date | null }) {
  return (at: Date | string): Position => {
    const t = new Date(at).getTime();
    if (range.start && t < range.start.getTime()) return "before";
    if (range.end && t >= range.end.getTime()) return "after";
    return "in";
  };
}

/** Where a row with an exact moment falls (retailer ledger: `createdAt`). */
export function byMoment(range: Pick<ReportRange, "start" | "end">) {
  return (at: Date | string): Position => {
    const t = new Date(at).getTime();
    if (t < range.start.getTime()) return "before";
    return t < range.end.getTime() ? "in" : "after";
  };
}

/** Where a row with a calendar day falls (supplier account: `entryDate`, "YYYY-MM-DD"). */
export function byDay(range: Pick<ReportRange, "from" | "to">) {
  return (day: string): Position => {
    if (day < range.from) return "before";
    return day <= range.to ? "in" : "after";
  };
}
