import { describe, expect, it } from "vitest";
import { truckMatches, truckPastLine, truckPastLines, type TruckPastRow } from "./truck-history-rules";

const at = new Date("2026-12-17T10:00:00Z");
const row = (r: Partial<TruckPastRow>): TruckPastRow => ({ id: "1", at, type: "transfer", bags: 0, ...r });

describe("truckPastLine", () => {
  it("says where a purchase came from", () => {
    expect(truckPastLine(row({ type: "purchase", bags: 600, source: "RLJ Chunar", by: " Ravi " }))).toEqual({
      id: "1",
      at,
      kind: "in",
      text: "600 bags came from RLJ Chunar",
      by: "Ravi",
    });
    expect(truckPastLine(row({ type: "purchase", bags: 1 }))?.text).toBe("1 bag came on a purchase");
  });
  it("says which shop got the bags", () => {
    expect(truckPastLine(row({ type: "delivery", bags: 40, shop: "Sharma Traders" }))).toMatchObject({ kind: "shop", text: "40 bags to Sharma Traders" });
    expect(truckPastLine(row({ type: "delivery", bags: 30, shop: "Kumar", godown: "Main Godown" }))?.text).toBe("30 bags to Kumar, from Main Godown");
    expect(truckPastLine(row({ type: "delivery", bags: -30, shop: "Kumar" }))).toMatchObject({ kind: "fix", text: "30 bags to Kumar cancelled" });
  });
  it("says where moved bags went or came from", () => {
    expect(truckPastLine(row({ bags: -150, godown: "Main Godown" }))).toMatchObject({ kind: "godown", text: "150 bags to Main Godown" });
    expect(truckPastLine(row({ bags: -40, otherTruck: "BR06TT4321" }))).toMatchObject({ kind: "truck", text: "40 bags to truck BR06TT4321" });
    expect(truckPastLine(row({ bags: 40, otherTruck: "UP65EF9012" }))).toMatchObject({ kind: "in", text: "40 bags came from truck UP65EF9012" });
    expect(truckPastLine(row({ bags: 1200, godown: "Main Godown" }))?.text).toBe("1,200 bags came from Main Godown");
    expect(truckPastLine(row({ bags: -5 }))?.text).toBe("5 bags to the godown");
  });
  it("leaves out the stock row of a shop delivery and names the rest", () => {
    expect(truckPastLine(row({ type: "dispatch", bags: -40 }))).toBeNull();
    expect(truckPastLine(row({ type: "adjustment", bags: -2 }))?.text).toBe("2 bags taken off (correction)");
    expect(truckPastLine(row({ type: "adjustment", bags: 2 }))?.text).toBe("2 bags added (correction)");
    expect(truckPastLine(row({ type: "return", bags: 10 }))?.kind).toBe("fix");
    expect(truckPastLine(row({ type: "purchase_reversal", bags: -600 }))?.text).toBe("600 bags taken off: purchase cancelled");
  });
});

describe("truckPastLines", () => {
  it("lists newest first", () => {
    const lines = truckPastLines([
      row({ id: "old", at: new Date("2026-12-16T10:00:00Z"), type: "purchase", bags: 600 }),
      row({ id: "skip", type: "dispatch", bags: -40 }),
      row({ id: "new", bags: -150, godown: "Main Godown" }),
    ]);
    expect(lines.map((l) => l.id)).toEqual(["new", "old"]);
  });
});

describe("truckMatches", () => {
  const truck = { number: "UP65AB1234", driverName: "Ramesh Yadav" };
  it("finds by part of the number or the driver", () => {
    expect(truckMatches(truck, "")).toBe(true);
    expect(truckMatches(truck, "up 65-ab")).toBe(true);
    expect(truckMatches(truck, "yadav")).toBe(true);
    expect(truckMatches(truck, "BR01")).toBe(false);
  });
});
