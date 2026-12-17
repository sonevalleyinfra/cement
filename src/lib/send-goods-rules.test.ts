import { describe, expect, it } from "vitest";
import {
  autoPick,
  cementLabel,
  cementPlace,
  cementTone,
  CEMENT_TONES,
  checkTruckSend,
  loadSummary,
  needText,
  ordersForTruck,
  stepBags,
  truckSendLabel,
} from "./send-goods-rules";

const PLUS = "11111111-1111-4111-8111-111111111111";
const OPC = "22222222-2222-4222-8222-222222222222";
const GODOWN = "godown:33333333-3333-4333-8333-333333333333";

const orders = [
  { id: "a", productId: PLUS, left: 50 },
  { id: "b", productId: PLUS, left: 30 },
  { id: "c", productId: OPC, left: 60 },
  { id: "d", productId: PLUS, left: 40 },
];

describe("cementLabel", () => {
  it("adds the type and trade / non-trade to a short name", () => {
    expect(cementLabel({ name: "Prism Champion Plus", typeCode: "PPC", channel: "trade" })).toBe("Prism Champion Plus · PPC · Trade");
    expect(cementLabel({ name: "Prism NFR", typeCode: "PPC", channel: "non_trade" })).toBe("Prism NFR · PPC · Non-trade");
  });
  it("does not repeat what the name already says", () => {
    expect(cementLabel({ name: "OPC 43", typeCode: "OPC", channel: "trade" })).toBe("OPC 43 · Trade");
    expect(cementLabel({ name: "Prism Trade PPC 53", typeCode: "PPC", channel: "trade" })).toBe("Prism Trade PPC 53");
    expect(cementLabel({ name: "Prism Non-trade OPC 43", typeCode: "OPC", channel: "non_trade" })).toBe("Prism Non-trade OPC 43");
  });
  it("leaves out a part that is not known", () => {
    expect(cementLabel({ name: "Prism Duratech", typeCode: "", channel: "other" })).toBe("Prism Duratech");
  });
});

describe("cementTone", () => {
  it("gives the same cement the same colour every time, inside the range", () => {
    expect(cementTone(PLUS)).toBe(cementTone(PLUS));
    for (const id of [PLUS, OPC, "x", ""]) {
      expect(cementTone(id)).toBeGreaterThanOrEqual(0);
      expect(cementTone(id)).toBeLessThan(CEMENT_TONES);
    }
  });
});

describe("ordersForTruck", () => {
  it("keeps only orders whose cement is on the truck, in the same order", () => {
    expect(ordersForTruck([{ productId: PLUS, bags: 100 }], orders).map((o) => o.id)).toEqual(["a", "b", "d"]);
  });
  it("ignores a cement with no bags left and orders with nothing left to send", () => {
    expect(ordersForTruck([{ productId: OPC, bags: 0 }], orders)).toEqual([]);
    expect(ordersForTruck([{ productId: OPC, bags: 5 }], [{ id: "z", productId: OPC, left: 0 }])).toEqual([]);
  });
});

describe("autoPick", () => {
  it("fills the most urgent orders first until the truck is empty", () => {
    expect(autoPick([{ productId: PLUS, bags: 100 }], orders)).toEqual([
      { orderId: "a", bags: 50 },
      { orderId: "b", bags: 30 },
      { orderId: "d", bags: 20 },
    ]);
  });
  it("gives the last shop only what is left, and skips shops once the truck is empty", () => {
    expect(autoPick([{ productId: PLUS, bags: 60 }], orders)).toEqual([
      { orderId: "a", bags: 50 },
      { orderId: "b", bags: 10 },
    ]);
  });
  it("handles two cements on one truck", () => {
    expect(autoPick([{ productId: PLUS, bags: 50 }, { productId: OPC, bags: 100 }], orders)).toEqual([
      { orderId: "a", bags: 50 },
      { orderId: "c", bags: 60 },
    ]);
  });
  it("picks nothing when no order needs the cement", () => {
    expect(autoPick([{ productId: OPC, bags: 100 }], [orders[0]])).toEqual([]);
  });
});

describe("loadSummary", () => {
  it("counts bags going, shops and bags left", () => {
    expect(loadSummary([{ productId: PLUS, bags: 100 }], [{ orderId: "a", bags: 50 }, { orderId: "b", bags: 30 }])).toEqual({
      going: 80,
      shops: 2,
      left: 20,
      percent: 80,
    });
  });
  it("ignores a shop with 0 bags and never shows less than 0 left", () => {
    expect(loadSummary([{ productId: PLUS, bags: 40 }], [{ orderId: "a", bags: 50 }, { orderId: "b", bags: 0 }])).toEqual({
      going: 50,
      shops: 1,
      left: 0,
      percent: 100,
    });
  });
  it("an empty truck is 0 percent", () => {
    expect(loadSummary([], []).percent).toBe(0);
  });
});

describe("checkTruckSend", () => {
  const loads = [{ productId: PLUS, bags: 100 }];
  const stay = { kind: "stay" } as const;

  it("accepts drops that fit, sorted by order id, and says what is left", () => {
    const plan = checkTruckSend({ loads, orders, drops: [{ orderId: "b", bags: 30 }, { orderId: "a", bags: 50 }], rest: stay });
    expect(plan).toEqual({
      ok: true,
      drops: [{ orderId: "a", bags: 50 }, { orderId: "b", bags: 30 }],
      leftover: [{ productId: PLUS, bags: 20 }],
      rest: { kind: "stay" },
    });
  });
  it("needs at least one shop when the rest stays on the truck", () => {
    expect(checkTruckSend({ loads, orders, drops: [], rest: stay })).toEqual({ ok: false, error: "Pick a shop." });
  });
  it("refuses 0, part bags and negative bags", () => {
    for (const bags of [0, 1.5, -3, Number.NaN]) {
      expect(checkTruckSend({ loads, orders, drops: [{ orderId: "a", bags }], rest: stay })).toEqual({
        ok: false,
        error: "Enter the bags for each shop.",
      });
    }
  });
  it("refuses more than the shop ordered", () => {
    expect(checkTruckSend({ loads, orders, drops: [{ orderId: "b", bags: 31 }], rest: stay })).toEqual({
      ok: false,
      error: "That is more than the shop ordered.",
    });
  });
  it("refuses more than the truck holds, across shops", () => {
    const small = [{ productId: PLUS, bags: 70 }];
    expect(checkTruckSend({ loads: small, orders, drops: [{ orderId: "a", bags: 50 }, { orderId: "b", bags: 30 }], rest: stay })).toEqual({
      ok: false,
      error: "That is more than the truck holds.",
    });
  });
  it("refuses an order for a cement that is not on the truck, an unknown order and the same order twice", () => {
    expect(checkTruckSend({ loads, orders, drops: [{ orderId: "c", bags: 10 }], rest: stay })).toEqual({
      ok: false,
      error: "That is more than the truck holds.",
    });
    expect(checkTruckSend({ loads, orders, drops: [{ orderId: "nope", bags: 10 }], rest: stay }).ok).toBe(false);
    expect(checkTruckSend({ loads, orders, drops: [{ orderId: "a", bags: 10 }, { orderId: "a", bags: 10 }], rest: stay })).toEqual({
      ok: false,
      error: "Pick each shop once.",
    });
  });
  it("unloads everything to a godown with no shop picked", () => {
    expect(checkTruckSend({ loads, orders, drops: [], rest: { kind: "godown", placeKey: GODOWN } })).toEqual({
      ok: true,
      drops: [],
      leftover: [{ productId: PLUS, bags: 100 }],
      rest: { kind: "godown", placeKey: GODOWN },
    });
  });
  it("needs a real godown", () => {
    expect(checkTruckSend({ loads, orders, drops: [], rest: { kind: "godown", placeKey: "" } })).toEqual({ ok: false, error: "Pick a godown." });
    expect(
      checkTruckSend({ loads, orders, drops: [], rest: { kind: "godown", placeKey: "vehicle:33333333-3333-4333-8333-333333333333" } }),
    ).toEqual({ ok: false, error: "Pick a godown." });
  });
  it("moves the rest to another truck: number and driver name needed, phone optional", () => {
    const plan = checkTruckSend({
      loads,
      orders,
      drops: [{ orderId: "a", bags: 50 }],
      rest: { kind: "truck", number: "br01ab1234", driverName: "Ramesh", driverPhone: "" },
    });
    expect(plan.ok && plan.rest).toEqual({ kind: "truck", truck: { number: "BR01AB1234", driverName: "Ramesh", driverPhone: "" } });
    expect(checkTruckSend({ loads, orders, drops: [], rest: { kind: "truck", number: "", driverName: "Ramesh", driverPhone: "" } }).ok).toBe(false);
  });
  it("refuses moving bags onto the truck they are already on", () => {
    expect(
      checkTruckSend({
        loads,
        orders,
        drops: [],
        rest: { kind: "truck", number: "UP65AB1234", driverName: "Ramesh", driverPhone: "" },
        truckNumber: "UP65AB1234",
      }),
    ).toEqual({ ok: false, error: "Pick a different truck." });
  });
  it("with nothing left to move, a move choice alone is not enough", () => {
    expect(
      checkTruckSend({ loads: [{ productId: PLUS, bags: 0 }], orders, drops: [], rest: { kind: "godown", placeKey: GODOWN } }),
    ).toEqual({ ok: false, error: "Pick a shop." });
  });
});

describe("truckSendLabel", () => {
  it("names what the button does", () => {
    expect(truckSendLabel(80, 20, "stay")).toBe("Send 80 bags");
    expect(truckSendLabel(1, 0, "stay")).toBe("Send 1 bag");
    expect(truckSendLabel(0, 100, "stay")).toBe("Pick a shop");
    expect(truckSendLabel(0, 100, "godown")).toBe("Unload 100 bags");
    expect(truckSendLabel(0, 1, "truck")).toBe("Move 1 bag");
  });
});

describe("needText", () => {
  it("counts the orders in plain words", () => {
    expect(needText(0)).toBe("No order yet");
    expect(needText(1)).toBe("1 order needs this");
    expect(needText(3)).toBe("3 orders need this");
  });
});

describe("cementPlace", () => {
  it("shows loaded trucks first, then the godown", () => {
    expect(cementPlace(50, 100, 500)).toEqual({ text: "On truck", where: "truck" });
    expect(cementPlace(60, 50, 500)).toEqual({ text: "50 on truck", where: "truck" });
    expect(cementPlace(60, 0, 500)).toEqual({ text: "Godown", where: "godown" });
    expect(cementPlace(60, 0, 0)).toEqual({ text: "No stock", where: "none" });
  });
});

describe("stepBags", () => {
  it("moves by one step and stays between 0 and the most allowed", () => {
    expect(stepBags(30, 5, 50)).toBe(35);
    expect(stepBags(48, 5, 50)).toBe(50);
    expect(stepBags(3, -5, 50)).toBe(0);
    expect(stepBags(Number.NaN, 5, 50)).toBe(5);
  });
});
