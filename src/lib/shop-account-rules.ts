/**
 * "My account" as a shop owner sees it: two plain lists, Payments and Goods received.
 * No amount on goods (owner's rule: bags with an amount would give the rate away).
 */

export type ShopAccountRow = {
  id: string;
  kind: string;
  amountPaise: number;
  createdAt: Date;
  backdated?: boolean;
  product: string | null;
  bags: number | null;
  receiptMode?: string | null;
  /** The payment a payment row (or its reversal) belongs to. */
  receiptId?: string | null;
  /** The truck that carried a dispatch. */
  vehicle?: string | null;
};

export type ShopPayment = { id: string; at: Date; how: string; amountPaise: number; cancelled: boolean };
export type ShopGoods = { id: string; at: Date; text: string; truck: string | null; returned: boolean };
export type ShopOther = { id: string; at: Date; text: string };
export type ShopAccount = {
  payments: ShopPayment[];
  goods: ShopGoods[];
  other: ShopOther[];
  /** The newest payment that still counts. */
  lastPaid: { amountPaise: number; at: Date } | null;
};

const isReversal = (r: ShopAccountRow) => r.kind === "receipt_reversal" || (r.kind === "receipt_credit" && r.amountPaise > 0);

function how(mode: string | null | undefined): string {
  if (mode === "cash") return "Cash";
  if (mode === "online") return "Online";
  return "Paid";
}

function bagsWord(bags: number | null): string | null {
  if (bags === null) return null;
  const n = Math.abs(bags);
  return `${n} ${n === 1 ? "bag" : "bags"}`;
}

/**
 * Splits the account rows (any order in, newest first out) into the two lists.
 * A payment that was put back in full shows once, crossed out, not as two rows.
 */
export function shopAccount(rows: readonly ShopAccountRow[]): ShopAccount {
  const sorted = [...rows].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  const paid = sorted.filter((r) => r.kind === "receipt_credit" && r.amountPaise < 0);
  // A reversal cancels the payment of the same receipt when it puts back the whole amount.
  const cancelledPayments = new Set<string>();
  const usedReversals = new Set<string>();
  for (const rev of sorted.filter(isReversal)) {
    const match = paid.find((p) => !cancelledPayments.has(p.id) && !!p.receiptId && p.receiptId === rev.receiptId && -p.amountPaise === rev.amountPaise);
    if (match) {
      cancelledPayments.add(match.id);
      usedReversals.add(rev.id);
    }
  }

  const payments: ShopPayment[] = [];
  const goods: ShopGoods[] = [];
  const other: ShopOther[] = [];
  for (const r of sorted) {
    if (r.kind === "receipt_credit" && r.amountPaise < 0) {
      payments.push({ id: r.id, at: r.createdAt, how: how(r.receiptMode), amountPaise: -r.amountPaise, cancelled: cancelledPayments.has(r.id) });
    } else if (isReversal(r)) {
      // A reversal with no matching payment in the list still has to show.
      if (!usedReversals.has(r.id)) payments.push({ id: r.id, at: r.createdAt, how: "Payment cancelled", amountPaise: r.amountPaise, cancelled: true });
    } else if (r.kind === "order_debit") {
      goods.push({ id: r.id, at: r.createdAt, text: [bagsWord(r.bags), r.product].filter(Boolean).join(" · ") || "Goods received", truck: r.vehicle ?? null, returned: false });
    } else if (r.kind === "dispatch_reversal") {
      goods.push({ id: r.id, at: r.createdAt, text: [bagsWord(r.bags) ? `${bagsWord(r.bags)} returned` : "Bags returned", r.product].filter(Boolean).join(" · "), truck: null, returned: true });
    } else {
      other.push({ id: r.id, at: r.createdAt, text: r.kind === "opening" ? "Starting balance" : "Correction" });
    }
  }
  const last = payments.find((p) => !p.cancelled);
  return { payments, goods, other, lastPaid: last ? { amountPaise: last.amountPaise, at: last.at } : null };
}
