import { describe, expect, it } from "vitest";
import {
  cancelledNote,
  historyForViewer,
  historyRateLine,
  historyReason,
  historyStepLabel,
  isReversalEvent,
  mentionsMoney,
  orderAmountSummary, orderCardActions,
  canPlaceOrder,
  canSeePrice,
  showsDeliveryPlace,
  isBagsInRange,
  isRetailerOnly,
  orderListScope,
  resolveOrderRetailer,
  validatePlaceOrder,
} from "./order-access";
import { rateEditReason } from "./rate-rules";

describe("price and placing", () => {
  it("retailer-only sees no price", () => {
    expect(isRetailerOnly("retailer")).toBe(true);
    expect(canSeePrice("retailer")).toBe(false);
  });
  it("staff and admin see price", () => {
    expect(canSeePrice("sales")).toBe(true);
    expect(canSeePrice("retailer,sales")).toBe(true);
    expect(canSeePrice("admin")).toBe(true);
    expect(canSeePrice("retailer,admin")).toBe(true);
  });
  it("default deny: no known staff role sees no price", () => {
    for (const role of [null, undefined, "", "user", "guest", "retailer", " , "]) expect(canSeePrice(role)).toBe(false);
  });
  it("sales, retailer and admin can place; others cannot", () => {
    expect(canPlaceOrder("sales")).toBe(true);
    expect(canPlaceOrder("retailer")).toBe(true);
    expect(canPlaceOrder("admin")).toBe(true);
    expect(canPlaceOrder("accounts")).toBe(false);
    expect(canPlaceOrder("logistics")).toBe(false);
    expect(canPlaceOrder(null)).toBe(false);
  });
});

describe("validatePlaceOrder", () => {
  const good = { bags: 10, retailerId: "r", productId: "p" };
  it("accepts a good order", () => expect(validatePlaceOrder(good)).toEqual({ ok: true }));
  it("needs retailer, product, bags", () => {
    expect(validatePlaceOrder({ ...good, retailerId: null }).ok).toBe(false);
    expect(validatePlaceOrder({ ...good, productId: null }).ok).toBe(false);
    expect(validatePlaceOrder({ ...good, bags: 0 }).ok).toBe(false);
    expect(validatePlaceOrder({ ...good, bags: 1.5 }).ok).toBe(false);
  });
});

describe("isBagsInRange", () => {
  it("limits bags", () => {
    expect(isBagsInRange(1)).toBe(true);
    expect(isBagsInRange(100000)).toBe(true);
    expect(isBagsInRange(100001)).toBe(false);
    expect(isBagsInRange(0)).toBe(false);
  });
});

describe("retailer scoping", () => {
  it("retailer is fixed to own shop", () =>
    expect(resolveOrderRetailer("retailer", "mine", "other")).toBe("mine"));
  it("sales chooses", () => expect(resolveOrderRetailer("sales", null, "other")).toBe("other"));
  it("list scope", () => {
    expect(orderListScope("sales", null)).toEqual({ kind: "all" });
    expect(orderListScope("logistics", null)).toEqual({ kind: "all" });
    expect(orderListScope("retailer", "mine")).toEqual({ kind: "retailer", retailerId: "mine" });
    expect(orderListScope("retailer", null)).toEqual({ kind: "none" });
  });
  it("a login with no known role sees only its own shop, never every order", () => {
    expect(orderListScope("user", null)).toEqual({ kind: "none" });
    expect(orderListScope(null, null)).toEqual({ kind: "none" });
    expect(orderListScope("guest", "mine")).toEqual({ kind: "retailer", retailerId: "mine" });
    expect(resolveOrderRetailer("user", null, "other")).toBeNull();
  });
});

describe("cancelledNote", () => {
  it("says how many bags went out before the rest was cancelled", () => {
    expect(cancelledNote("cancelled", 100, 40)).toBe("40 bags sent · 60 cancelled");
  });
  it("is empty when nothing was sent or the order is not cancelled", () => {
    expect(cancelledNote("cancelled", 100, 0)).toBeNull();
    expect(cancelledNote("partly_dispatched", 100, 40)).toBeNull();
  });
});

describe("historyForViewer", () => {
  const events = [
    { id: "1", toStatus: "placed", reason: "" },
    { id: "2", toStatus: "rejected", reason: "Dues too high" },
    { id: "3", toStatus: "approved", reason: "Rate edited: market went up" },
    { id: "4", toStatus: "partly_dispatched", reason: "40 bags in KA01AB1234" },
    { id: "5", toStatus: "cancelled", reason: "Rate too low for this shop" },
    { id: "6", toStatus: "placed", reason: "Rate filled" },
    { id: "7", toStatus: "cancelled", reason: "Shop closed" },
    { id: "8", toStatus: "cancelled", reason: "Gave ₹10 off" },
  ];
  it("staff see everything", () => {
    expect(historyForViewer("sales", events)).toEqual(events);
    expect(historyForViewer("retailer,sales", events)).toEqual(events);
    expect(historyForViewer("admin", events)).toEqual(events);
  });
  it("a pure retailer never sees rate rows or money talk", () => {
    const seen = historyForViewer("retailer", events);
    expect(seen.map((e) => e.id)).toEqual(["1", "2", "4", "5", "7", "8"]);
    const reason = (id: string) => seen.find((e) => e.id === id)?.reason;
    expect(reason("2")).toBe("Dues too high");
    expect(reason("4")).toBe("40 bags in KA01AB1234");
    expect(reason("5")).toBe("");
    expect(reason("7")).toBe("Shop closed");
    expect(reason("8")).toBe("");
  });
  it("a login with no known role is treated like a retailer", () => {
    expect(historyForViewer("user", events).map((e) => e.id)).toEqual(["1", "2", "4", "5", "7", "8"]);
    expect(historyForViewer(null, events).map((e) => e.id)).toEqual(["1", "2", "4", "5", "7", "8"]);
  });
  describe("with reason codes", () => {
    const coded = [
      { id: "a", toStatus: "rejected", reason: "", reasonCode: "over_credit" },
      { id: "b", toStatus: "rejected", reason: "same order twice", reasonCode: "duplicate" },
      { id: "c", toStatus: "cancelled", reason: "rate too high for them", reasonCode: "shop_asked" },
      { id: "d", toStatus: "rejected", reason: "talked to owner", reasonCode: "rate_dispute" },
      { id: "e", toStatus: "approved", reason: "Rate edited:", reasonCode: "price_revision" },
      { id: "f", toStatus: "cancelled", reason: "truck broke down", reasonCode: "truck_issue" },
      { id: "g", toStatus: "cancelled", reason: "moved town", reasonCode: "other" },
      { id: "h", toStatus: "cancelled", reason: "Shop closed", reasonCode: null },
    ];
    it("staff see every code and note", () => {
      expect(historyForViewer("accounts", coded)).toEqual(coded);
      expect(historyReason(coded[0])).toBe("Over limit");
      expect(historyReason(coded[3])).toBe("Rate dispute · talked to owner");
      expect(historyReason(coded[4])).toBe("Market change");
    });
    it("a shop sees only shop-visible labels and their notes (without money talk), and no rate rows", () => {
      for (const role of ["retailer", null, "user"]) {
        const seen = historyForViewer(role, coded);
        expect(seen.map((e) => e.id)).toEqual(["a", "b", "c", "d", "f", "g", "h"]);
        const line = (id: string) => historyReason(seen.find((e) => e.id === id)!);
        expect(line("a")).toBe("");
        expect(line("b")).toBe("Duplicate · same order twice");
        expect(line("c")).toBe("Shop asked");
        // A staff-only code hides its note as well.
        expect(line("d")).toBe("");
        expect(line("f")).toBe("Truck issue · truck broke down");
        expect(line("g")).toBe("");
        expect(line("h")).toBe("Shop closed");
      }
    });
  });
  it("spots money words", () => {
    for (const t of ["new RATE", "price", "₹400", "Rs 400", "rs.400", "400/-", "rupees", "discount", "cost"]) {
      expect(mentionsMoney(t)).toBe(true);
    }
    for (const t of ["", "Dues too high", "40 bags in KA01", "wrong product", "hrs late", "separate truck"]) {
      expect(mentionsMoney(t)).toBe(false);
    }
  });
});

describe("reversal history rows (v2 B2)", () => {
  const staffOnly = { id: "r1", toStatus: "approved", reasonCode: "returned", reason: "Returned 30 bags in KA01AB1234: Returned · shop said wet" };
  const visibleCode = {
    id: "r2",
    toStatus: "partly_dispatched",
    reasonCode: "entry_mistake",
    reason: "Returned 10 bags in KA01AB1234: Wrong entry · typed 110 not 100",
  };
  const onCancelled = { id: "r3", toStatus: "cancelled", reasonCode: "wrong_shop", reason: "Returned 5 bags in KA01AB1234: Wrong shop" };
  it("are labelled 'Bags returned', never the new status", () => {
    for (const e of [staffOnly, visibleCode, onCancelled]) expect(historyStepLabel(e)).toBe("Bags returned");
    expect(isReversalEvent({ reason: "40 bags in KA01AB1234", reasonCode: null })).toBe(false);
    expect(historyStepLabel({ toStatus: "approved", reason: "" })).toBe("Approved");
    expect(historyStepLabel({ toStatus: "cancelled", reason: "Shop closed" })).toBe("Cancelled");
  });
  it("staff see the whole reason once; a shop sees the bags and truck only, no code or note", () => {
    expect(historyReason(visibleCode)).toBe("10 bags from KA01AB1234 · Wrong entry · typed 110 not 100");
    expect(historyForViewer("admin", [visibleCode])).toEqual([visibleCode]);
    const seen = historyForViewer("retailer", [staffOnly, visibleCode, onCancelled]);
    expect(seen.map((e) => [e.reason, e.reasonCode])).toEqual([
      ["Returned 30 bags in KA01AB1234", null],
      ["Returned 10 bags in KA01AB1234", null],
      ["Returned 5 bags in KA01AB1234", null],
    ]);
    expect(seen.map(historyStepLabel)).toEqual(["Bags returned", "Bags returned", "Bags returned"]);
    expect(seen.map(historyReason)).toEqual(["30 bags from KA01AB1234", "10 bags from KA01AB1234", "5 bags from KA01AB1234"]);
  });
});

describe("reversal rows need the code and the exact shape (gatekeeper, PR #65)", () => {
  it("a staff note that only starts like a reversal goes through the staff-code and money filters", () => {
    const owes = { reason: "Returned 5 bags in town, shop owes Rs 2,00,000 at 360 rate", reasonCode: "over_credit" };
    expect(historyForViewer("retailer", [owes]).map((e) => e.reason)).toEqual([""]);
    const colon = { reason: "Returned 5 bags in town ₹9000: x", reasonCode: "over_credit" };
    expect(historyForViewer("retailer", [colon]).map((e) => [e.reason, e.reasonCode])).toEqual([["", null]]);
    // A reversal code is not enough without the shape lib/reversals.ts writes.
    const loose = { reason: "Returned 5 bags in town rate 360: x", reasonCode: "entry_mistake" };
    expect(isReversalEvent(loose)).toBe(false);
    expect(historyForViewer("retailer", [loose]).map((e) => e.reason)).toEqual([""]);
    // Nor the shape without a reversal code.
    expect(isReversalEvent({ reason: "Returned 5 bags in KA01AB1234: x", reasonCode: "over_credit" })).toBe(false);
    expect(isReversalEvent({ reason: "Returned 5 bags in KA01AB1234: x", reasonCode: null })).toBe(false);
  });
  it("a real reversal row shows the shop its bags and truck only", () => {
    const real = { reason: "Returned 30 bags in KA01AB1234: Wrong entry · note", reasonCode: "entry_mistake" };
    const [seen] = historyForViewer("retailer", [real]);
    expect([seen.reason, seen.reasonCode]).toEqual(["Returned 30 bags in KA01AB1234", null]);
    expect(historyReason(seen)).toBe("30 bags from KA01AB1234");
    expect(historyReason({ reason: "Returned 1 bags in truck: Other", reasonCode: "other" })).toBe("1 bag from truck · Other");
  });
  it("a cancel row with a code reversals share, but no reversal shape, is unchanged", () => {
    const cancel = { toStatus: "cancelled", reason: "Typed the wrong shop", reasonCode: "entry_mistake" };
    expect(historyForViewer("retailer", [cancel])).toEqual([cancel]);
    expect(historyStepLabel(cancel)).toBe("Cancelled");
  });
});

describe("historyStepLabel", () => {
  it("shows rate rows (status unchanged) as Rate filled / Rate edited", () => {
    expect(historyStepLabel({ toStatus: "approved", reason: "Rate edited: market went up" })).toBe("Rate edited");
    expect(historyStepLabel({ toStatus: "partly_dispatched", reason: "Rate edited: diesel" })).toBe("Rate edited");
    expect(historyStepLabel({ toStatus: "placed", reason: "Rate filled" })).toBe("Rate filled");
  });
  it("shows other rows by their new status", () => {
    expect(historyStepLabel({ toStatus: "approved", reason: "" })).toBe("Approved");
    // Old rows from before the simpler flow still read well.
    expect(historyStepLabel({ toStatus: "rate_filled", reason: "" })).toBe("Rate filled");
    // A second partial load keeps the status but is a real step, not a rate edit.
    expect(historyStepLabel({ toStatus: "partly_dispatched", reason: "40 bags in KA01AB1234" })).toBe("Partly sent");
    expect(historyStepLabel({ toStatus: "dispatched", reason: "" })).toBe("Sent");
  });
});

describe("historyReason", () => {
  it("drops the rate prefix and the bare rate-filled row", () => {
    expect(historyReason({ reason: "Rate edited: diesel up" })).toBe("diesel up");
    expect(historyReason({ reason: "Rate filled" })).toBe("");
    expect(historyReason({ reason: "40 bags in KA01AB1234" })).toBe("40 bags in KA01AB1234");
  });
  it("a rate change with only a code shows the label (rateEditReason('') round trip)", () => {
    expect(historyReason({ reason: rateEditReason(""), reasonCode: "owner_said" })).toBe("Owner said");
    expect(historyReason({ reason: rateEditReason("diesel"), reasonCode: "price_revision" })).toBe("Market change · diesel");
    expect(historyStepLabel({ toStatus: "approved", reason: rateEditReason("") })).toBe("Rate edited");
  });
});

describe("historyRateLine", () => {
  it("staff see old → new rate on a rate row", () => {
    expect(historyRateLine("accounts", { fromRatePaise: 35000, toRatePaise: 36000 })).toBe("₹350 → ₹360");
    expect(historyRateLine("admin", { fromRatePaise: null, toRatePaise: 35050 })).toBe("₹350.50");
  });
  it("nobody else sees it, and other rows have none", () => {
    for (const role of ["retailer", "user", null]) {
      expect(historyRateLine(role, { fromRatePaise: 35000, toRatePaise: 36000 })).toBeNull();
    }
    expect(historyRateLine("sales", { fromRatePaise: null, toRatePaise: null })).toBeNull();
  });
});

describe("orderAmountSummary", () => {
  it("nothing sent: the order's rate and the total at that rate", () => {
    expect(orderAmountSummary({ status: "approved", bags: 50, ratePaise: 36000, loads: [] })).toEqual({
      totalPaise: 1_800_000,
      lines: ["₹360 per bag"],
    });
  });
  it("no rate yet: nothing to show", () => {
    expect(orderAmountSummary({ status: "placed", bags: 50, ratePaise: null, loads: [] })).toBeNull();
  });
  it("partly dispatched: total, billed so far and the bags still to send at the current rate", () => {
    const a = orderAmountSummary({
      status: "partly_dispatched",
      bags: 100,
      ratePaise: 37000,
      loads: [{ bags: 40, ratePaise: 36000 }],
    });
    expect(a).toEqual({
      totalPaise: 40 * 36000 + 60 * 37000,
      lines: ["Sent so far ₹14,400", "60 bags not sent, at ₹370 per bag"],
    });
  });
  it("one bag left is singular", () => {
    const a = orderAmountSummary({ status: "partly_dispatched", bags: 41, ratePaise: 36000, loads: [{ bags: 40, ratePaise: 36000 }] });
    expect(a?.lines[1]).toBe("1 bag not sent, at ₹360 per bag");
  });
  it("cancelled after some bags went out: only what was billed, no single rate", () => {
    const a = orderAmountSummary({ status: "cancelled", bags: 100, ratePaise: 36000, loads: [{ bags: 40, ratePaise: 35000 }] });
    expect(a).toEqual({ totalPaise: 1_400_000, lines: [] });
  });
  it("cancelled or rejected with nothing sent: nothing, so no misleading rate", () => {
    expect(orderAmountSummary({ status: "cancelled", bags: 100, ratePaise: 36000, loads: [] })).toBeNull();
    expect(orderAmountSummary({ status: "rejected", bags: 100, ratePaise: 36000, loads: [] })).toBeNull();
  });
  it("fully dispatched at different rates: the billed total", () => {
    const a = orderAmountSummary({
      status: "dispatched",
      bags: 100,
      ratePaise: 37000,
      loads: [
        { bags: 40, ratePaise: 36000 },
        { bags: 60, ratePaise: 37000 },
      ],
    });
    expect(a).toEqual({ totalPaise: 40 * 36000 + 60 * 37000, lines: [] });
  });
  it("a rate with paise keeps them", () => {
    expect(orderAmountSummary({ status: "placed", bags: 10, ratePaise: 36050, loads: [] })?.lines).toEqual(["₹360.50 per bag"]);
  });
});


describe("orderCardActions", () => {
  const approvedOrder = { status: "approved", ratePaise: 30000, salesRepId: "rep-1" };
  const placedWithRate = { status: "placed", ratePaise: 30000, salesRepId: "rep-1" };
  const placedNoRate = { status: "placed", ratePaise: null, salesRepId: "rep-1" };

  it("accounts sees Approve only (never Dispatch or Set Rate)", () => {
    expect(orderCardActions({ role: "accounts", userId: "acc-1" }, approvedOrder, 500)).toEqual({
      canDispatch: false,
      canApprove: false,
      canFillRate: false,
      canAlsoApprove: true,
    });
    expect(orderCardActions({ role: "accounts", userId: "acc-1" }, placedWithRate, 500)).toEqual({
      canDispatch: false,
      canApprove: true,
      canFillRate: false,
      canAlsoApprove: true,
    });
    expect(orderCardActions({ role: "accounts", userId: "acc-1" }, placedNoRate, 500)).toEqual({
      canDispatch: false,
      canApprove: false,
      canFillRate: false,
      canAlsoApprove: true,
    });
  });

  it("logistics sees Dispatch on approved/partly_dispatched only (never Approve or Set Rate)", () => {
    expect(orderCardActions({ role: "logistics", userId: "log-1" }, approvedOrder, 100)).toEqual({
      canDispatch: true,
      canApprove: false,
      canFillRate: false,
      canAlsoApprove: false,
    });
    expect(orderCardActions({ role: "logistics", userId: "log-1" }, approvedOrder, 0)).toEqual({
      canDispatch: false,
      canApprove: false,
      canFillRate: false,
      canAlsoApprove: false,
    });
    expect(orderCardActions({ role: "logistics", userId: "log-1" }, placedWithRate, 100).canApprove).toBe(false);
  });

  it("sales sees Set Rate only on own placed order without rate", () => {
    expect(orderCardActions({ role: "sales", userId: "rep-1" }, placedNoRate, 100)).toEqual({
      canDispatch: false,
      canApprove: false,
      canFillRate: true,
      canAlsoApprove: false,
    });
    expect(orderCardActions({ role: "sales", userId: "rep-2" }, placedNoRate, 100).canFillRate).toBe(false);
    expect(orderCardActions({ role: "sales", userId: "rep-1" }, approvedOrder, 100).canDispatch).toBe(false);
  });

  it("admin sees Dispatch, Approve, and Set Rate according to status", () => {
    expect(orderCardActions({ role: "admin", userId: "adm-1" }, approvedOrder, 100).canDispatch).toBe(true);
    expect(orderCardActions({ role: "admin", userId: "adm-1" }, placedWithRate, 100).canApprove).toBe(true);
    expect(orderCardActions({ role: "admin", userId: "adm-1" }, placedNoRate, 100)).toEqual({
      canDispatch: false,
      canApprove: false,
      canFillRate: true,
      canAlsoApprove: true,
    });
  });
});

describe("showsDeliveryPlace", () => {
  it("always shows staff where the goods go", () => {
    for (const role of ["admin", "sales", "accounts", "logistics"]) {
      expect(showsDeliveryPlace(role, "shop")).toBe(true);
      expect(showsDeliveryPlace(role, "site")).toBe(true);
    }
  });
  it("shows a shop owner the place only when it is a site, not their own shop", () => {
    expect(showsDeliveryPlace("retailer", "shop")).toBe(false);
    expect(showsDeliveryPlace("retailer", "site")).toBe(true);
  });
});
