import { lastPaymentText, type CreditAssessment } from "./credit-check-rules";
import { formatDayMonth } from "./datetime";
import { formatINR } from "./money";
import type { RateHint } from "./rate-hint-rules";

/**
 * What the Approve orders screen says about one order: one verdict line and six facts.
 * A late payment is said in the verdict lines, so the facts do not repeat it. Plain
 * functions, no database. `credit` null = the dues could not be read (approving then needs a reason).
 */

const money = (p: number) => formatINR(p, { hidePaise: true });

export type Tone = "safe" | "caution" | "risk";
export type Verdict = { tone: Tone; text: string };

/** The one line that answers "is this shop safe to give more goods to?". */
export function approvalVerdict(credit: CreditAssessment | null): Verdict {
  if (!credit) return { tone: "risk", text: "Couldn't check dues" };
  if (credit.needsOverride) return { tone: "risk", text: credit.headlines[0] ?? "Needs a second look" };
  if (credit.noLimit) return { tone: "caution", text: "No credit limit set" };
  return { tone: "safe", text: "Safe to approve" };
}

/** The other red lines under the verdict ("Payment late by 42 days", "Shop on hold"), when there are more than one. */
export function verdictExtras(credit: CreditAssessment | null): string[] {
  return credit?.needsOverride ? credit.headlines.slice(1) : [];
}

export type Fact = { label: string; value: string; tone?: "risk" };

/**
 * Six facts, always in the same order, so the grid looks the same for every order:
 * owes now, orders not sent yet, with this order, credit limit, last payment, last rate.
 */
export function approvalFacts(credit: CreditAssessment | null, hint: RateHint | null | undefined): Fact[] {
  const lastRate: Fact = {
    label: "Last rate",
    value: hint?.last ? `${money(hint.last.ratePaise)} · ${formatDayMonth(hint.last.atIso)}` : "First order",
  };
  if (!credit) {
    const unknown = "Not known";
    return [
      { label: "Owes now", value: unknown },
      { label: "Not sent yet", value: unknown },
      { label: "With this order", value: unknown },
      { label: "Credit limit", value: unknown },
      { label: "Last payment", value: unknown },
      lastRate,
    ];
  }
  const over = credit.overLimitByPaise > 0;
  return [
    credit.balancePaise < 0
      ? { label: "Paid in advance", value: money(-credit.balancePaise) }
      : { label: "Owes now", value: money(credit.balancePaise) },
    // Orders already approved for this shop whose goods have not gone out: they count against the limit too.
    { label: "Not sent yet", value: money(credit.notSentPaise) },
    { label: "With this order", value: money(credit.afterPaise), ...(over ? { tone: "risk" as const } : {}) },
    { label: "Credit limit", value: credit.limitPaise === null ? "Not set" : money(credit.limitPaise) },
    { label: "Last payment", value: lastPaymentText(credit.lastPayment) },
    lastRate,
  ];
}

/** Which order to show after the list changes: the same place in the queue, never past the end. */
export function queueIndex(index: number, length: number): number {
  if (length <= 0) return 0;
  return Math.min(Math.max(index, 0), length - 1);
}

/** "Skip for now" goes to the next order and wraps round to the first. */
export function nextInQueue(index: number, length: number): number {
  return length <= 1 ? 0 : (queueIndex(index, length) + 1) % length;
}
