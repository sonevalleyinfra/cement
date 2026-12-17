import { describe, expect, it } from "vitest";
import { shopAccount, type ShopAccountRow } from "./shop-account-rules";

const day = (d: number) => new Date(Date.UTC(2026, 10, d, 6));
const row = (over: Partial<ShopAccountRow> & { id: string; kind: string }): ShopAccountRow => ({
  amountPaise: 0,
  createdAt: day(1),
  product: null,
  bags: null,
  ...over,
});

describe("shopAccount", () => {
  it("splits payments and goods, newest first", () => {
    const a = shopAccount([
      row({ id: "g1", kind: "order_debit", amountPaise: 700000, createdAt: day(8), product: "OPC 43", bags: 20, vehicle: "BR01GH3456" }),
      row({ id: "p1", kind: "receipt_credit", amountPaise: -1500000, createdAt: day(12), receiptMode: "online", receiptId: "r1" }),
      row({ id: "g2", kind: "order_debit", amountPaise: 1400000, createdAt: day(17), product: "Prism Champion Plus", bags: 40, vehicle: "UP65AB1234" }),
    ]);
    expect(a.payments).toEqual([{ id: "p1", at: day(12), how: "Online", amountPaise: 1500000, cancelled: false }]);
    expect(a.goods.map((g) => [g.text, g.truck])).toEqual([
      ["40 bags · Prism Champion Plus", "UP65AB1234"],
      ["20 bags · OPC 43", "BR01GH3456"],
    ]);
    expect(a.other).toEqual([]);
  });

  it("never carries a goods amount", () => {
    const a = shopAccount([row({ id: "g1", kind: "order_debit", amountPaise: 700000, product: "OPC 43", bags: 20 })]);
    expect(JSON.stringify(a.goods)).not.toContain("700000");
    expect(Object.keys(a.goods[0])).toEqual(["id", "at", "text", "truck", "returned"]);
  });

  it("shows a payment that was put back once, crossed out", () => {
    const a = shopAccount([
      row({ id: "p1", kind: "receipt_credit", amountPaise: -200000, createdAt: day(16), receiptMode: "cash", receiptId: "r1" }),
      row({ id: "x1", kind: "receipt_reversal", amountPaise: 200000, createdAt: day(16), receiptId: "r1" }),
    ]);
    expect(a.payments).toEqual([{ id: "p1", at: day(16), how: "Cash", amountPaise: 200000, cancelled: true }]);
    expect(a.lastPaid).toBeNull();
  });

  it("pairs an old-style reversal (a plus payment row) too", () => {
    const a = shopAccount([
      row({ id: "p1", kind: "receipt_credit", amountPaise: -200000, receiptId: "r1" }),
      row({ id: "x1", kind: "receipt_credit", amountPaise: 200000, receiptId: "r1" }),
    ]);
    expect(a.payments).toHaveLength(1);
    expect(a.payments[0].cancelled).toBe(true);
  });

  it("keeps a reversal that matches no payment as its own row", () => {
    const a = shopAccount([
      row({ id: "p1", kind: "receipt_credit", amountPaise: -500000, receiptId: "r1" }),
      row({ id: "x1", kind: "receipt_reversal", amountPaise: 200000, receiptId: "r1" }),
    ]);
    expect(a.payments.map((p) => [p.how, p.amountPaise, p.cancelled])).toEqual([
      ["Paid", 500000, false],
      ["Payment cancelled", 200000, true],
    ]);
  });

  it("last paid is the newest payment that still counts", () => {
    const a = shopAccount([
      row({ id: "p1", kind: "receipt_credit", amountPaise: -1500000, createdAt: day(2), receiptId: "r1" }),
      row({ id: "p2", kind: "receipt_credit", amountPaise: -200000, createdAt: day(16), receiptId: "r2" }),
      row({ id: "x2", kind: "receipt_reversal", amountPaise: 200000, createdAt: day(16), receiptId: "r2" }),
    ]);
    expect(a.lastPaid).toEqual({ amountPaise: 1500000, at: day(2) });
  });

  it("lists returned bags under goods and other rows without amounts", () => {
    const a = shopAccount([
      row({ id: "b1", kind: "dispatch_reversal", amountPaise: -35000, bags: -1, product: "OPC 43", createdAt: day(9) }),
      row({ id: "o1", kind: "opening", amountPaise: 900000, createdAt: day(1) }),
      row({ id: "a1", kind: "adjustment", amountPaise: -5000, createdAt: day(3) }),
    ]);
    expect(a.goods).toEqual([{ id: "b1", at: day(9), text: "1 bag returned · OPC 43", truck: null, returned: true }]);
    expect(a.other.map((o) => o.text)).toEqual(["Correction", "Starting balance"]);
  });
});
