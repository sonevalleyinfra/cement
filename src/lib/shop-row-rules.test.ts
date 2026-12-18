import { describe, expect, it } from "vitest";
import { godownCements, godownRowSub, shopRowSub } from "./shop-row-rules";

const shop = { place: "Patna", ownerName: "Rajesh Sharma", duesPaise: 2140000, lateDays: 0, creditStatus: "ok" as const };

describe("shopRowSub", () => {
  it("shows what the shop owes", () => {
    expect(shopRowSub(shop)).toEqual({ text: "Patna · owes ₹21,400", risk: false });
    expect(shopRowSub({ ...shop, duesPaise: 0 })).toEqual({ text: "Patna · no dues", risk: false });
  });

  it("marks a late or stopped shop in red", () => {
    expect(shopRowSub({ ...shop, duesPaise: 990000, lateDays: 72, creditStatus: "hold" })).toEqual({
      text: "Patna · owes ₹9,900 · late 72 days · on hold",
      risk: true,
    });
    expect(shopRowSub({ ...shop, lateDays: 1 }).text).toBe("Patna · owes ₹21,400 · late 1 day");
    expect(shopRowSub({ ...shop, creditStatus: "blocked" })).toEqual({ text: "Patna · owes ₹21,400 · blocked", risk: true });
  });

  it("is not late when nothing is owed", () => {
    expect(shopRowSub({ ...shop, duesPaise: 0, lateDays: 9 })).toEqual({ text: "Patna · no dues", risk: false });
  });

  it("shows place and owner to staff who may not see dues", () => {
    expect(shopRowSub({ ...shop, duesPaise: null, creditStatus: null })).toEqual({ text: "Patna · Rajesh Sharma", risk: false });
    expect(shopRowSub({ ...shop, duesPaise: null, ownerName: null, place: "" })).toEqual({ text: "", risk: false });
    expect(shopRowSub({ ...shop, duesPaise: null, creditStatus: "hold" })).toEqual({ text: "Patna · Rajesh Sharma · on hold", risk: true });
  });
});

describe("godowns", () => {
  it("lists a godown's cements, most bags first, without empty ones", () => {
    const list = godownCements([
      { name: "OPC 43", bags: 563 },
      { name: "Champion Plus", bags: 885 },
      { name: "Gone", bags: 0 },
      { name: "Duratech", bags: 700 },
      { name: "All weather", bags: 700 },
    ]);
    expect(list.map((p) => p.name)).toEqual(["Champion Plus", "All weather", "Duratech", "OPC 43"]);
  });

  it("says how many cements a godown holds", () => {
    expect(godownRowSub("Main depot", 16)).toBe("Main depot · 16 cements");
    expect(godownRowSub("", 1)).toBe("1 cement");
    expect(godownRowSub(" ", 0)).toBe("Empty");
  });
});
