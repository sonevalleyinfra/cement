import { describe, expect, it } from "vitest";
import { checkTruckMove, moveButtonLabel, startLines, staysOnTruck } from "./move-stock-rules";

const G = "godown:11111111-1111-4111-8111-111111111111";
const loads = [
  { productId: "b", bags: 400 },
  { productId: "a", bags: 200 },
];

describe("startLines", () => {
  it("starts with every bag of every cement", () => {
    expect(startLines(loads)).toEqual(loads);
  });
  it("leaves out a cement with no bags", () => {
    expect(startLines([{ productId: "a", bags: 0 }])).toEqual([]);
  });
});

describe("checkTruckMove", () => {
  it("moves part of one cement and leaves the other", () => {
    const plan = checkTruckMove({ loads, lines: [{ productId: "b", bags: 150 }, { productId: "a", bags: 0 }], to: { kind: "godown", placeKey: G } });
    expect(plan).toEqual({ ok: true, lines: [{ productId: "b", bags: 150 }], to: { kind: "godown", placeKey: G } });
  });
  it("saves the lines in a fixed order", () => {
    const plan = checkTruckMove({ loads, lines: [{ productId: "b", bags: 400 }, { productId: "a", bags: 200 }], to: { kind: "godown", placeKey: G } });
    expect(plan.ok && plan.lines.map((l) => l.productId)).toEqual(["a", "b"]);
  });
  it("refuses more bags than the truck holds", () => {
    expect(checkTruckMove({ loads, lines: [{ productId: "a", bags: 201 }], to: { kind: "godown", placeKey: G } })).toEqual({
      ok: false,
      error: "Only 200 bags on this truck.",
    });
  });
  it("refuses a cement that is not on the truck", () => {
    expect(checkTruckMove({ loads, lines: [{ productId: "z", bags: 1 }], to: { kind: "godown", placeKey: G } }).ok).toBe(false);
  });
  it("refuses no bags, part bags and minus bags", () => {
    expect(checkTruckMove({ loads, lines: [{ productId: "a", bags: 0 }], to: { kind: "godown", placeKey: G } })).toEqual({ ok: false, error: "Enter the bags." });
    expect(checkTruckMove({ loads, lines: [{ productId: "a", bags: 1.5 }], to: { kind: "godown", placeKey: G } }).ok).toBe(false);
    expect(checkTruckMove({ loads, lines: [{ productId: "a", bags: -5 }], to: { kind: "godown", placeKey: G } }).ok).toBe(false);
  });
  it("refuses the same cement twice", () => {
    const plan = checkTruckMove({ loads, lines: [{ productId: "a", bags: 100 }, { productId: "a", bags: 100 }], to: { kind: "godown", placeKey: G } });
    expect(plan).toEqual({ ok: false, error: "Pick each cement once." });
  });
  it("needs a real godown", () => {
    expect(checkTruckMove({ loads, lines: [{ productId: "a", bags: 10 }], to: { kind: "godown", placeKey: "" } })).toEqual({ ok: false, error: "Pick a godown." });
    expect(
      checkTruckMove({ loads, lines: [{ productId: "a", bags: 10 }], to: { kind: "godown", placeKey: "vehicle:11111111-1111-4111-8111-111111111111" } }).ok,
    ).toBe(false);
  });
  it("moves to another truck with its number and driver", () => {
    const plan = checkTruckMove({
      loads,
      lines: [{ productId: "a", bags: 50 }],
      to: { kind: "truck", number: "br01 xy 9999", driverName: "Ravi", driverPhone: "" },
      truckNumber: "UP65AB1234",
    });
    expect(plan.ok && plan.to).toMatchObject({ kind: "truck", truck: { number: "BR01XY9999", driverName: "Ravi" } });
  });
  it("refuses the truck the bags are on, and a truck with no driver", () => {
    expect(
      checkTruckMove({ loads, lines: [{ productId: "a", bags: 50 }], to: { kind: "truck", number: "UP65AB1234", driverName: "Ravi", driverPhone: "" }, truckNumber: "UP65AB1234" }),
    ).toEqual({ ok: false, error: "Pick a different truck." });
    expect(checkTruckMove({ loads, lines: [{ productId: "a", bags: 50 }], to: { kind: "truck", number: "BR01XY9999", driverName: "", driverPhone: "" } }).ok).toBe(false);
  });
});

describe("moveButtonLabel", () => {
  it("says what it will do", () => {
    expect(moveButtonLabel(400, "godown")).toBe("Unload 400 bags");
    expect(moveButtonLabel(1, "truck")).toBe("Move 1 bag");
    expect(moveButtonLabel(0, "godown")).toBe("Unload");
  });
});

describe("staysOnTruck", () => {
  it("counts the bags left on the truck", () => {
    expect(staysOnTruck(loads, [{ productId: "b", bags: 150 }])).toBe(450);
    expect(staysOnTruck(loads, loads)).toBe(0);
  });
});
