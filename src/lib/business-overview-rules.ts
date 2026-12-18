import { formatINR } from "./money";
import { daysText, shopsText } from "./words";

/**
 * The owner's Business overview: four numbers for today or this month, a "Watch" list of only the
 * things that need the owner, and three balances. Plain words, whole rupees, each number once.
 */

export type OverviewPeriod = "today" | "month";

/** The period in the address: "today", otherwise this month (Home already shows today). */
export function overviewPeriod(text: string | string[] | undefined): OverviewPeriod {
  return text === "today" ? "today" : "month";
}

const rupees = (paise: number) => formatINR(paise, { hidePaise: true });

/** Under "Collected": how it came in. Nothing when nothing was collected. */
export function collectedSub(c: { totalPaise: number; cashPaise: number; onlinePaise: number }): string {
  if (c.totalPaise <= 0) return "";
  if (c.onlinePaise <= 0) return "all cash";
  if (c.cashPaise <= 0) return "all online";
  return `cash ${rupees(c.cashPaise)} · online ${rupees(c.onlinePaise)}`;
}

/**
 * Profit is a worked-out figure (sale price minus average cost), so it is shown to the nearest rupee.
 * Real money (dues, payments) is never rounded: that stays with formatINR.
 */
export function roundedRupees(paise: number): string {
  return rupees(Math.round(paise / 100) * 100);
}

/** Under "Profit": "₹46 a bag" (nearest rupee). Nothing when no bag was sold. */
export function profitSub(perBagPaise: number | null): string {
  return perBagPaise === null ? "" : `${roundedRupees(perBagPaise)} a bag`;
}

export type WatchRow = {
  key: string;
  text: string;
  sub: string;
  amountPaise: number | null;
  /** "risk" is shown in red: money that is late or held too long. */
  tone: "risk" | "plain";
  href: string;
};

export type WatchInput = {
  overdueShops: number;
  overduePaise: number;
  /** The late shops we have rows for (may be only the biggest ones). */
  lateShops: readonly { daysPastTerms: number }[];
  cashStaff: readonly { personId: string; name: string; heldPaise: number; ageDays: number }[];
  noLimitShops: number;
  overrides: { count: number; text: string; href: string };
  noLimitHref: string;
};

/** Only what needs the owner, the money at risk first. Empty when all is well. */
export function watchRows(i: WatchInput): WatchRow[] {
  const rows: WatchRow[] = [];
  if (i.overdueShops > 0 && i.overduePaise > 0) {
    // "Oldest" only when every late shop is in hand, or the oldest one could be missing.
    const oldest = i.lateShops.length >= i.overdueShops ? Math.max(...i.lateShops.map((s) => s.daysPastTerms)) : null;
    rows.push({
      key: "late",
      text: `${shopsText(i.overdueShops)} ${i.overdueShops === 1 ? "is" : "are"} late`,
      sub: oldest !== null && oldest > 0 ? `oldest ${daysText(oldest)}` : "",
      amountPaise: i.overduePaise,
      tone: "risk",
      href: "/ledger?show=overdue",
    });
  }
  for (const p of i.cashStaff) {
    if (p.heldPaise <= 0) continue;
    rows.push({
      key: `cash-${p.personId}`,
      text: `${p.name} holds cash`,
      sub: p.ageDays === 0 ? "since today" : `for ${daysText(p.ageDays)}`,
      amountPaise: p.heldPaise,
      // Cash kept more than a day is late (the same line as the cash age pill).
      tone: p.ageDays > 1 ? "risk" : "plain",
      href: "/wallet",
    });
  }
  if (i.noLimitShops > 0) {
    rows.push({
      key: "no-limit",
      text: `${shopsText(i.noLimitShops)} ${i.noLimitShops === 1 ? "has" : "have"} no credit limit`,
      sub: "",
      amountPaise: null,
      tone: "plain",
      href: i.noLimitHref,
    });
  }
  if (i.overrides.count > 0) {
    rows.push({ key: "overrides", text: i.overrides.text, sub: "", amountPaise: null, tone: "plain", href: i.overrides.href });
  }
  return rows;
}

/** The suppliers line: what we owe them, or what they hold of ours when we paid ahead. */
export function supplierLine(totalPaise: number): { label: string; amountPaise: number } {
  return totalPaise < 0 ? { label: "Advance with suppliers", amountPaise: -totalPaise } : { label: "You owe suppliers", amountPaise: totalPaise };
}
