import { describe, expect, it } from "vitest";
import { approvalFacts, approvalVerdict, nextInQueue, queueIndex, verdictExtras } from "./approval-view-rules";
import type { CreditAssessment } from "./credit-check-rules";

const credit = (o: Partial<CreditAssessment> = {}): CreditAssessment => ({
  balancePaise: 9_900_00,
  notSentPaise: 0,
  thisOrderPaise: 38_500_00,
  afterPaise: 48_400_00,
  limitPaise: 2_00_000_00,
  noLimit: false,
  overLimitByPaise: 0,
  overLimitPaiseApproved: 0,
  oldestOverdueDays: 0,
  creditDays: 30,
  status: "ok",
  flags: [],
  needsOverride: false,
  headlines: [],
  lastPayment: null,
  ...o,
});

describe("approvalVerdict", () => {
  it("a healthy shop is safe to approve", () => {
    expect(approvalVerdict(credit())).toEqual({ tone: "safe", text: "Safe to approve" });
  });
  it("a red check shows its first headline", () => {
    const c = credit({ needsOverride: true, headlines: ["Payment late by 71 days", "Shop on hold"] });
    expect(approvalVerdict(c)).toEqual({ tone: "risk", text: "Payment late by 71 days" });
    expect(verdictExtras(c)).toEqual(["Shop on hold"]);
  });
  it("dues that could not be read are a risk, not safe", () => {
    expect(approvalVerdict(null)).toEqual({ tone: "risk", text: "Couldn't check dues" });
    expect(verdictExtras(null)).toEqual([]);
  });
  it("no limit is a caution when nothing else is wrong", () => {
    expect(approvalVerdict(credit({ noLimit: true, limitPaise: null })).tone).toBe("caution");
  });
  it("red wins over no limit", () => {
    expect(approvalVerdict(credit({ noLimit: true, needsOverride: true, headlines: ["Shop blocked"] })).tone).toBe("risk");
  });
  it("a healthy shop has no extra lines", () => {
    expect(verdictExtras(credit())).toEqual([]);
  });
});

describe("approvalFacts", () => {
  const labels = (c: CreditAssessment | null) => approvalFacts(c, null).map((f) => f.label);

  it("always gives six facts in the same order", () => {
    expect(labels(credit())).toEqual(["Owes now", "Not sent yet", "With this order", "Credit limit", "Last payment", "Last rate"]);
    expect(approvalFacts(null, null)).toHaveLength(6);
  });
  it("shows the money in whole rupees", () => {
    const f = approvalFacts(credit(), null);
    expect(f[0].value).toBe("₹9,900");
    expect(f[1].value).toBe("₹0");
    expect(f[2].value).toBe("₹48,400");
    expect(f[3].value).toBe("₹2,00,000");
  });
  it("orders approved but not sent yet are shown, so the new total adds up", () => {
    const f = approvalFacts(credit({ notSentPaise: 20_000_00, afterPaise: 68_400_00 }), null);
    expect(f[1]).toEqual({ label: "Not sent yet", value: "₹20,000" });
    expect(f[2].value).toBe("₹68,400");
  });
  it("going over the limit marks the new total as a risk", () => {
    expect(approvalFacts(credit({ overLimitByPaise: 100 }), null)[2].tone).toBe("risk");
    expect(approvalFacts(credit(), null)[2].tone).toBeUndefined();
  });
  it("a shop that paid ahead shows its advance, not a minus", () => {
    expect(approvalFacts(credit({ balancePaise: -5_000_00 }), null)[0]).toEqual({ label: "Paid in advance", value: "₹5,000" });
  });
  it("no limit and no payment are said in words", () => {
    const f = approvalFacts(credit({ limitPaise: null }), null);
    expect(f[3].value).toBe("Not set");
    expect(f[4].value).toBe("None");
  });
  it("the last rate comes with its day, or says first order", () => {
    expect(approvalFacts(credit(), { last: { ratePaise: 350_00, atIso: "2026-11-16T06:00:00.000Z" }, week: null })[5].value).toBe("₹350 · 16 Nov");
    expect(approvalFacts(credit(), null)[5].value).toBe("First order");
  });
  it("unread dues say not known and never show a made-up zero", () => {
    expect(approvalFacts(null, null).slice(0, 5).every((f) => f.value === "Not known")).toBe(true);
  });
});

describe("queue", () => {
  it("stays in place, never past the end", () => {
    expect(queueIndex(1, 3)).toBe(1);
    expect(queueIndex(2, 2)).toBe(1);
    expect(queueIndex(5, 0)).toBe(0);
    expect(queueIndex(-1, 3)).toBe(0);
  });
  it("skip goes to the next order and wraps round", () => {
    expect(nextInQueue(0, 3)).toBe(1);
    expect(nextInQueue(2, 3)).toBe(0);
    expect(nextInQueue(0, 1)).toBe(0);
  });
});
