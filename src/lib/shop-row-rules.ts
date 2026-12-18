import { formatINR } from "./money";
import { daysText } from "./words";

/**
 * The small line under a shop's name in the Shops list.
 * With dues in hand (the owner): "Patna · owes ₹21,400", plus "late 72 days" and "on hold" / "blocked"
 * when they apply; red when the shop is late or stopped. Without dues (other staff): place and owner.
 */
export function shopRowSub(s: {
  place: string;
  ownerName: string | null;
  /** null = this viewer may not see dues. */
  duesPaise: number | null;
  /** Days the oldest unpaid bill is past its terms; 0 when not late. */
  lateDays: number;
  /** null = this viewer may not see credit terms. */
  creditStatus: "ok" | "hold" | "blocked" | null;
}): { text: string; risk: boolean } {
  const stopped = s.creditStatus === "hold" ? "on hold" : s.creditStatus === "blocked" ? "blocked" : "";
  if (s.duesPaise === null) {
    return { text: [s.place, s.ownerName, stopped].filter(Boolean).join(" · "), risk: stopped !== "" };
  }
  const late = s.duesPaise > 0 && s.lateDays > 0;
  const parts = [
    s.place,
    s.duesPaise > 0 ? `owes ${formatINR(s.duesPaise, { hidePaise: true })}` : "no dues",
    late ? `late ${daysText(s.lateDays)}` : "",
    stopped,
  ];
  return { text: parts.filter(Boolean).join(" · "), risk: late || stopped !== "" };
}

/** A godown's cements for its page: only those with bags, most bags first, then by name. */
export function godownCements<T extends { name: string; bags: number }>(products: readonly T[]): T[] {
  return products.filter((p) => p.bags > 0).sort((a, b) => b.bags - a.bags || a.name.localeCompare(b.name));
}

/** Under a godown's name in the list: "Main depot · 16 cements" / "1 cement" / "Empty". */
export function godownRowSub(address: string, cements: number): string {
  const count = cements === 0 ? "Empty" : `${cements} ${cements === 1 ? "cement" : "cements"}`;
  return [address.trim(), count].filter(Boolean).join(" · ");
}
