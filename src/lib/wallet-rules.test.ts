import { describe, expect, it } from "vitest";
import {
  canAnswerRequest,
  canConfirmHandover,
  heldCashByRetailer,
  pendingRequestIds,
  planHandoverAnswer,
  validateHandoverRequest,
  WALLET_KINDS,
  walletBalance,
} from "./wallet-rules";

const moves = [
  { id: "1", kind: "collected", amountPaise: 100000 },
  { id: "2", kind: "collected", amountPaise: 50000 },
  { id: "3", kind: "handover_request", amountPaise: 60000 },
  { id: "4", kind: "handover_confirmed", amountPaise: 60000, refId: "3" },
  { id: "5", kind: "handover_request", amountPaise: 30000 },
];

describe("walletBalance", () => {
  it("is collected minus confirmed handovers; pending is held back", () => {
    expect(walletBalance(moves)).toEqual({
      collectedPaise: 150000,
      reversedPaise: 0,
      handedOverPaise: 60000,
      pendingPaise: 30000,
      balancePaise: 90000,
      availablePaise: 60000,
    });
  });
  it("a rejected request frees the cash again", () => {
    const b = walletBalance([...moves, { id: "6", kind: "handover_rejected", amountPaise: 0, refId: "5" }]);
    expect(b.pendingPaise).toBe(0);
    expect(b.availablePaise).toBe(90000);
  });
  it("a reversed cash receipt takes its cash back out of the wallet", () => {
    const b = walletBalance([...moves, { id: "6", kind: "reversed", amountPaise: 40000 }]);
    expect(b.reversedPaise).toBe(40000);
    expect(b.collectedPaise).toBe(150000);
    expect(b.balancePaise).toBe(50000); // 150000 - 40000 - 60000
    expect(b.availablePaise).toBe(20000); // minus the 30000 still pending
  });
  it("a reversal is not mistaken for a handover", () => {
    const b = walletBalance([{ id: "1", kind: "collected", amountPaise: 500 }, { id: "2", kind: "reversed", amountPaise: 500 }]);
    expect(b.handedOverPaise).toBe(0);
    expect(b.pendingPaise).toBe(0);
    expect(b.balancePaise).toBe(0);
  });
  it("lists every kind, including reversed", () => {
    expect(WALLET_KINDS).toEqual(["collected", "handover_request", "handover_confirmed", "handover_rejected", "reversed"]);
  });
  it("empty wallet is zero", () => {
    expect(walletBalance([]).balancePaise).toBe(0);
  });
});

describe("pendingRequestIds", () => {
  it("lists only unanswered requests", () => expect(pendingRequestIds(moves)).toEqual(["5"]));
});

describe("validateHandoverRequest", () => {
  it("accepts up to the available cash", () => {
    expect(validateHandoverRequest(60000, 60000).ok).toBe(true);
    expect(validateHandoverRequest(60001, 60000).ok).toBe(false);
  });
  it("says the cash is pending when an open request already covers it", () => {
    const r = validateHandoverRequest(60000, 0, 60000);
    expect(r).toEqual({ ok: false, error: "That cash is already pending handover." });
    expect(validateHandoverRequest(60001, 0, 60000)).toEqual({ ok: false, error: "That is more cash than you hold." });
    expect(validateHandoverRequest(100, 0)).toEqual({ ok: false, error: "That is more cash than you hold." });
  });
  it("refuses zero, negative and fractional paise", () => {
    expect(validateHandoverRequest(0, 100).ok).toBe(false);
    expect(validateHandoverRequest(-5, 100).ok).toBe(false);
    expect(validateHandoverRequest(1.5, 100).ok).toBe(false);
  });
});

describe("canConfirmHandover", () => {
  it("lets accounts and admin confirm someone else's handover", () => {
    expect(canConfirmHandover("accounts", "a", "c").ok).toBe(true);
    expect(canConfirmHandover("admin", "a", "c").ok).toBe(true);
  });
  it("refuses sales and self-confirmation", () => {
    expect(canConfirmHandover("sales", "a", "c").ok).toBe(false);
    expect(canConfirmHandover("accounts", "c", "c").ok).toBe(false);
  });
  it("answers a request only once", () => {
    expect(canAnswerRequest(false).ok).toBe(true);
    expect(canAnswerRequest(true).ok).toBe(false);
  });
});

describe("planHandoverAnswer", () => {
  const request = { collectorId: "c", amountPaise: 50000 };

  it("confirms the full amount", () => {
    expect(planHandoverAnswer("accounts", "a", request, false, { action: "confirm", amountPaise: 50000 })).toEqual({
      ok: true,
      kind: "handover_confirmed",
      amountPaise: 50000,
      part: false,
      note: "",
    });
  });
  it("confirms a smaller amount actually received; the rest stays with the collector", () => {
    const p = planHandoverAnswer("admin", "a", request, false, { action: "confirm", amountPaise: 30000 });
    expect(p).toMatchObject({ ok: true, kind: "handover_confirmed", amountPaise: 30000, part: true });
    const moves = [
      { id: "1", kind: "collected", amountPaise: 80000 },
      { id: "2", kind: "handover_request", amountPaise: 50000 },
      { id: "3", kind: "handover_confirmed", amountPaise: p.ok ? p.amountPaise : 0, refId: "2" },
    ];
    expect(walletBalance(moves)).toMatchObject({ balancePaise: 50000, pendingPaise: 0, availablePaise: 50000 });
  });
  it("refuses more than the request, zero, negative and fractions", () => {
    for (const amountPaise of [50001, 0, -1, 1.5]) {
      expect(planHandoverAnswer("accounts", "a", request, false, { action: "confirm", amountPaise }).ok).toBe(false);
    }
  });
  it("rejects with a reason only, and nothing is handed over", () => {
    expect(planHandoverAnswer("accounts", "a", request, false, { action: "reject", reason: " Wrong amount " })).toEqual({
      ok: true,
      kind: "handover_rejected",
      amountPaise: 0,
      part: false,
      note: "Wrong amount",
    });
    expect(planHandoverAnswer("accounts", "a", request, false, { action: "reject", reason: "" }).ok).toBe(false);
  });
  it("only accounts or admin, never their own, only once", () => {
    const full = { action: "confirm", amountPaise: 50000 } as const;
    expect(planHandoverAnswer("sales", "a", request, false, full).ok).toBe(false);
    expect(planHandoverAnswer("logistics", "a", request, false, full).ok).toBe(false);
    expect(planHandoverAnswer("accounts", "c", request, false, full).ok).toBe(false);
    expect(planHandoverAnswer("accounts", "a", request, true, full).ok).toBe(false);
  });
});


describe("heldCashByRetailer", () => {
  const shops = new Map([
    ["r1", { retailerId: "shop-a", retailerName: "Gupta Hardware" }],
    ["r2", { retailerId: "shop-b", retailerName: "Verma Traders" }],
    ["r3", { retailerId: "shop-a", retailerName: "Gupta Hardware" }],
  ]);

  it("aggregates active cash collections by retailer, deducting reversed receipts and FIFO confirmed handovers", () => {
    const timeline = [
      { kind: "collected", amountPaise: 50000, receiptId: "r1", createdAt: 1000 },
      { kind: "collected", amountPaise: 40000, receiptId: "r2", createdAt: 2000 },
      { kind: "collected", amountPaise: 60000, receiptId: "r3", createdAt: 3000 },
      { kind: "reversed", amountPaise: 40000, receiptId: "r2", createdAt: 4000 },
      { kind: "handover_confirmed", amountPaise: 30000, createdAt: 5000 },
    ];
    // r2 (40000) is reversed; r1 gets 30000 consumed by handover_confirmed -> 20000 left + r3 60000 = 80000 from Gupta Hardware.
    expect(heldCashByRetailer(timeline, shops)).toEqual([
      { retailerId: "shop-a", retailerName: "Gupta Hardware", amountPaise: 80000, receiptCount: 2 },
    ]);
  });

  it("keeps unconfirmed handover cash listed under the retailers it was collected from", () => {
    const timeline = [
      { kind: "collected", amountPaise: 60000, receiptId: "r1", createdAt: 1000 },
      { kind: "collected", amountPaise: 40000, receiptId: "r2", createdAt: 2000 },
      { kind: "handover_request", amountPaise: 100000, createdAt: 3000 },
    ];
    expect(heldCashByRetailer(timeline, shops)).toEqual([
      { retailerId: "shop-a", retailerName: "Gupta Hardware", amountPaise: 60000, receiptCount: 1 },
      { retailerId: "shop-b", retailerName: "Verma Traders", amountPaise: 40000, receiptCount: 1 },
    ]);
  });

  it("returns empty once all collected cash is handed over and confirmed", () => {
    const timeline = [
      { kind: "collected", amountPaise: 60000, receiptId: "r1", createdAt: 1000 },
      { kind: "handover_confirmed", amountPaise: 60000, createdAt: 2000 },
    ];
    expect(heldCashByRetailer(timeline, shops)).toEqual([]);
  });
});

import { cashFromStaffSummary, fromShopsText, planNotReceived, shopCountText, stillHeldPaise } from "./wallet-rules";

describe("cash from staff screen", () => {
  it("names up to two shops, then counts them", () => {
    expect(fromShopsText([])).toBe("");
    expect(fromShopsText([{ retailerName: "Yadav Enterprises" }])).toBe("From Yadav Enterprises");
    expect(fromShopsText([{ retailerName: "Gupta" }, { retailerName: "Kumar" }])).toBe("From Gupta, Kumar");
    expect(fromShopsText([{ retailerName: "A" }, { retailerName: "B" }, { retailerName: "C" }])).toBe("From 3 shops");
  });
  it("counts shops in words", () => {
    expect(shopCountText(1)).toBe("1 shop");
    expect(shopCountText(2)).toBe("2 shops");
  });
  it("cash still held leaves out what is already being handed over", () => {
    expect(stillHeldPaise({ balancePaise: 9_000_00, pendingPaise: 0 })).toBe(9_000_00);
    expect(stillHeldPaise({ balancePaise: 5_000_00, pendingPaise: 5_000_00 })).toBe(0);
    // Home "Cash to hand over": ₹50,000 collected, all handed over, office has not tapped Received yet.
    const b = walletBalance([
      { kind: "collected", amountPaise: 50_000_00 },
      { id: "h1", kind: "handover_request", amountPaise: 50_000_00 },
    ]);
    expect(stillHeldPaise(b)).toBe(0);
    expect(stillHeldPaise({ balancePaise: 1_000_00, pendingPaise: 2_000_00 })).toBe(0);
  });
  it("adds up cash to receive and cash still with staff", () => {
    expect(
      cashFromStaffSummary(
        [
          { balancePaise: 9_000_00, pendingPaise: 0 },
          { balancePaise: 5_000_00, pendingPaise: 5_000_00 },
        ],
        [{ amountPaise: 5_000_00 }],
      ),
    ).toEqual({ toReceiveCount: 1, toReceivePaise: 5_000_00, withStaffPaise: 9_000_00 });
  });
});

describe("planNotReceived", () => {
  it("nothing received rejects the handover and needs a reason", () => {
    expect(planNotReceived(0, "", 5_000_00)).toEqual({ ok: false, hint: "Enter a reason" });
    expect(planNotReceived(0, "Cash not given", 5_000_00)).toEqual({
      ok: true,
      answer: { action: "reject", reason: "Cash not given" },
      label: "Not received",
    });
  });
  it("a part received confirms only that part", () => {
    expect(planNotReceived(3_000_00, "", 5_000_00)).toEqual({
      ok: true,
      answer: { action: "confirm", amountPaise: 3_000_00 },
      label: "Save part received",
    });
  });
  it("refuses a bad amount or more than was handed over", () => {
    expect(planNotReceived(null, "x", 5_000_00)).toEqual({ ok: false, hint: "Enter the amount you got" });
    expect(planNotReceived(-1, "x", 5_000_00)).toEqual({ ok: false, hint: "Enter the amount you got" });
    expect(planNotReceived(6_000_00, "x", 5_000_00)).toEqual({ ok: false, hint: "That is more than the handover" });
  });
});
