import { describe, expect, it } from "vitest";
import { reportRange } from "./report-range";
import { buildStatement, byDay, byMoment, byOptionalMoment, retailerEntrySide } from "./statement-rules";

type Row = { amountPaise: number; at: string };
const range = reportRange({ from: "2026-10-02", to: "2026-10-05" });
const at = byMoment(range);
const pos = (r: Row) => at(r.at);

describe("buildStatement", () => {
  it("no data: everything zero and it reconciles", () => {
    const s = buildStatement<Row>([], pos);
    expect(s).toEqual({ openingPaise: 0, entries: [], debitsPaise: 0, creditsPaise: 0, closingPaise: 0, reconciles: true });
  });

  it("opening + entries = closing, with running balances", () => {
    const rows: Row[] = [
      { amountPaise: 10_000, at: "2026-09-20T10:00:00Z" },
      { amountPaise: -4_000, at: "2026-10-01T18:29:59Z" }, // 23:59:59 IST on 1 Oct: before
      { amountPaise: 2_500, at: "2026-10-01T18:30:00Z" }, // 00:00 IST on 2 Oct: in
      { amountPaise: -1_000, at: "2026-10-04T12:00:00Z" },
      { amountPaise: 9_999, at: "2026-10-05T18:30:00Z" }, // 00:00 IST on 6 Oct: after
    ];
    const s = buildStatement(rows, pos);
    expect(s.openingPaise).toBe(6_000);
    expect(s.entries.map((e) => [e.amountPaise, e.balancePaise])).toEqual([
      [2_500, 8_500],
      [-1_000, 7_500],
    ]);
    expect([s.debitsPaise, s.creditsPaise, s.closingPaise]).toEqual([2_500, -1_000, 7_500]);
    expect(s.openingPaise + s.debitsPaise + s.creditsPaise).toBe(s.closingPaise);
    expect(s.reconciles).toBe(true);
  });

  it("an advance (negative balance) carries through", () => {
    const s = buildStatement(
      [
        { amountPaise: -50_000, at: "2026-09-01T00:00:00Z" },
        { amountPaise: 20_000, at: "2026-10-03T00:00:00Z" },
      ],
      pos,
    );
    expect([s.openingPaise, s.closingPaise]).toEqual([-50_000, -30_000]);
  });

  it("refuses fractional paise", () => {
    expect(() => buildStatement([{ amountPaise: 1.5, at: "2026-10-03T00:00:00Z" }], pos)).toThrow();
  });

  it("reconciles on random data (seeded)", () => {
    let seed = 3;
    const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    for (let n = 0; n < 300; n++) {
      const rows: Row[] = Array.from({ length: Math.floor(rand() * 20) }, () => ({
        amountPaise: Math.floor(rand() * 2_000_000) - 1_000_000 || 1,
        at: new Date(Date.UTC(2026, 8, 25) + Math.floor(rand() * 20 * 86_400_000)).toISOString(),
      })).sort((a, b) => a.at.localeCompare(b.at));
      const s = buildStatement(rows, pos);
      expect(s.reconciles).toBe(true);
      const all = rows.filter((r) => pos(r) !== "after").reduce((t, r) => t + r.amountPaise, 0);
      expect(s.closingPaise).toBe(all);
    }
  });
});

describe("byDay", () => {
  it("compares calendar days, both ends included", () => {
    const p = byDay({ from: "2026-10-02", to: "2026-10-05" });
    expect(["2026-10-01", "2026-10-02", "2026-10-05", "2026-10-06"].map(p)).toEqual(["before", "in", "in", "after"]);
  });
});

describe("retailerEntrySide", () => {
  type K = { kind: string; amountPaise: number; at: string };
  const kpos = (r: K) => at(r.at);

  it("puts a reversed payment against Paid and a return against Billed", () => {
    // The beta-test shop: 60 bags sent, paid in cash, payment reversed, 10 bags returned.
    const rows: K[] = [
      { kind: "order_debit", amountPaise: 2104500, at: "2026-10-03T05:00:00Z" },
      { kind: "receipt_credit", amountPaise: -2500050, at: "2026-10-03T06:00:00Z" },
      { kind: "receipt_reversal", amountPaise: 2500050, at: "2026-10-03T07:00:00Z" },
      { kind: "dispatch_reversal", amountPaise: -350750, at: "2026-10-03T08:00:00Z" },
    ];
    const s = buildStatement(rows, kpos, retailerEntrySide);
    expect(s.debitsPaise).toBe(1753750);
    expect(s.creditsPaise).toBe(0);
    expect(s.closingPaise).toBe(1753750);
    expect(s.reconciles).toBe(true);
  });

  it("sorts opening and adjustments by sign", () => {
    expect(retailerEntrySide({ kind: "adjustment", amountPaise: 500 })).toBe("debit");
    expect(retailerEntrySide({ kind: "adjustment", amountPaise: -500 })).toBe("credit");
    expect(retailerEntrySide({ kind: "opening", amountPaise: -500 })).toBe("credit");
  });
});

describe("byOptionalMoment", () => {
  const start = new Date("2026-11-30T18:30:00Z"); // 1 Dec, 00:00 IST
  const end = new Date("2026-12-10T18:30:00Z"); // 11 Dec, 00:00 IST

  it("both ends set: before, in (start included), after (end excluded)", () => {
    const pos = byOptionalMoment({ start, end });
    expect(pos("2026-11-30T18:29:59Z")).toBe("before");
    expect(pos(start)).toBe("in");
    expect(pos("2026-12-10T18:29:59Z")).toBe("in");
    expect(pos(end)).toBe("after");
  });

  it("an open end has no limit on that side", () => {
    expect(byOptionalMoment({ start: null, end })("2020-01-01T00:00:00Z")).toBe("in");
    expect(byOptionalMoment({ start, end: null })("2030-01-01T00:00:00Z")).toBe("in");
  });

  it("gives a shop's balance at the start and end of the picked days", () => {
    type R = { kind: string; amountPaise: number; at: string };
    const rows: R[] = [
      { kind: "opening", amountPaise: 10_000_00, at: "2026-11-01T05:00:00Z" },
      { kind: "order_debit", amountPaise: 35_000_00, at: "2026-12-02T05:00:00Z" },
      { kind: "receipt_credit", amountPaise: -20_000_00, at: "2026-12-05T05:00:00Z" },
      { kind: "order_debit", amountPaise: 7_000_00, at: "2026-12-15T05:00:00Z" },
    ];
    const pos = byOptionalMoment({ start, end });
    const s = buildStatement(rows, (r) => pos(r.at), retailerEntrySide);
    expect(s.openingPaise).toBe(10_000_00);
    expect(s.debitsPaise).toBe(35_000_00);
    expect(s.creditsPaise).toBe(-20_000_00);
    expect(s.closingPaise).toBe(25_000_00);
    expect(s.entries.map((e) => e.kind)).toEqual(["order_debit", "receipt_credit"]);
  });
});
