import { describe, expect, it } from "vitest";
import { collectedSub, overviewPeriod, profitSub, roundedRupees, supplierLine, watchRows, type WatchInput } from "./business-overview-rules";

const base: WatchInput = {
  overdueShops: 0,
  overduePaise: 0,
  lateShops: [],
  cashStaff: [],
  noLimitShops: 0,
  overrides: { count: 0, text: "No overrides this month", href: "/reports/overrides" },
  noLimitHref: "/retailers?filter=no-limit",
};

describe("overviewPeriod", () => {
  it("is this month unless the address says today", () => {
    expect(overviewPeriod(undefined)).toBe("month");
    expect(overviewPeriod("today")).toBe("today");
    expect(overviewPeriod("year")).toBe("month");
    expect(overviewPeriod(["today"])).toBe("month");
  });
});

describe("collectedSub", () => {
  it("says how the money came in", () => {
    expect(collectedSub({ totalPaise: 0, cashPaise: 0, onlinePaise: 0 })).toBe("");
    expect(collectedSub({ totalPaise: 90000, cashPaise: 0, onlinePaise: 90000 })).toBe("all online");
    expect(collectedSub({ totalPaise: 90000, cashPaise: 90000, onlinePaise: 0 })).toBe("all cash");
    expect(collectedSub({ totalPaise: 300000, cashPaise: 200000, onlinePaise: 100000 })).toBe("cash ₹2,000 · online ₹1,000");
  });
});

describe("profitSub", () => {
  it("shows whole rupees a bag, or nothing with no sale", () => {
    expect(profitSub(4551)).toBe("₹46 a bag");
    expect(profitSub(null)).toBe("");
    expect(roundedRupees(432365)).toBe("₹4,324");
    expect(roundedRupees(-432365)).toBe("−₹4,324");
    expect(roundedRupees(0)).toBe("₹0");
  });
});

describe("watchRows", () => {
  it("is empty when nothing needs the owner", () => {
    expect(watchRows(base)).toEqual([]);
  });

  it("puts late shops first, in red, with the oldest", () => {
    const rows = watchRows({ ...base, overdueShops: 2, overduePaise: 4390000, lateShops: [{ daysPastTerms: 22 }, { daysPastTerms: 72 }] });
    expect(rows).toEqual([{ key: "late", text: "2 shops are late", sub: "oldest 72 days", amountPaise: 4390000, tone: "risk", href: "/ledger?show=overdue" }]);
  });

  it("does not name an oldest when some late shops are not in hand", () => {
    const rows = watchRows({ ...base, overdueShops: 12, overduePaise: 100, lateShops: [{ daysPastTerms: 5 }] });
    expect(rows[0].sub).toBe("");
    expect(watchRows({ ...base, overdueShops: 1, overduePaise: 100, lateShops: [{ daysPastTerms: 1 }] })[0].text).toBe("1 shop is late");
  });

  it("names each person holding cash, red after one day", () => {
    const rows = watchRows({
      ...base,
      cashStaff: [
        { personId: "a", name: "Demo Sales", heldPaise: 900000, ageDays: 32 },
        { personId: "b", name: "Ravi", heldPaise: 50000, ageDays: 0 },
        { personId: "c", name: "Nobody", heldPaise: 0, ageDays: 9 },
      ],
    });
    expect(rows.map((r) => [r.text, r.sub, r.amountPaise, r.tone])).toEqual([
      ["Demo Sales holds cash", "for 32 days", 900000, "risk"],
      ["Ravi holds cash", "since today", 50000, "plain"],
    ]);
    expect(watchRows({ ...base, cashStaff: [{ personId: "a", name: "A", heldPaise: 1, ageDays: 1 }] })[0].tone).toBe("plain");
  });

  it("adds shops with no limit and this month's overrides last", () => {
    const rows = watchRows({ ...base, noLimitShops: 1, overrides: { count: 2, text: "2 overrides this month", href: "/x" } });
    expect(rows.map((r) => [r.text, r.href])).toEqual([
      ["1 shop has no credit limit", "/retailers?filter=no-limit"],
      ["2 overrides this month", "/x"],
    ]);
  });
});

describe("supplierLine", () => {
  it("says who owes whom", () => {
    expect(supplierLine(92630000)).toEqual({ label: "You owe suppliers", amountPaise: 92630000 });
    expect(supplierLine(-5000)).toEqual({ label: "Advance with suppliers", amountPaise: 5000 });
    expect(supplierLine(0)).toEqual({ label: "You owe suppliers", amountPaise: 0 });
  });
});
