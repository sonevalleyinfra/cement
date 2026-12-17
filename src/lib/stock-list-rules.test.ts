import { describe, expect, it } from "vitest";
import { godownLists, stockTab, stockTotals, type PlaceStock } from "./stock-list-rules";

const row = (productId: string, placeKey: string, kind: string, bags: number): PlaceStock => ({ productId, placeKey, placeName: placeKey, kind, bags });
const look = new Map([
  ["a", { label: "OPC 43", tone: 1 }],
  ["b", { label: "Champion", tone: 2 }],
]);

describe("stockTab", () => {
  it("opens the trucks tab unless godown is asked for", () => {
    expect(stockTab("godown")).toBe("godown");
    expect(stockTab("trucks")).toBe("trucks");
    expect(stockTab(undefined)).toBe("trucks");
    expect(stockTab("x")).toBe("trucks");
  });
});

describe("stockTotals", () => {
  it("adds godown and truck bags apart", () => {
    expect(stockTotals([row("a", "g1", "godown", 500), row("b", "g1", "godown", 60), row("a", "t1", "vehicle", 40)])).toEqual({ godown: 560, trucks: 40 });
  });
  it("counts minus and broken numbers as nothing", () => {
    expect(stockTotals([row("a", "g1", "godown", -5), row("a", "t1", "vehicle", Number.NaN)])).toEqual({ godown: 0, trucks: 0 });
  });
});

describe("godownLists", () => {
  const godowns = [
    { key: "g2", name: "Side Godown" },
    { key: "g1", name: "Main Godown" },
  ];
  it("lists each godown by name with most bags first", () => {
    const lists = godownLists([row("a", "g1", "godown", 100), row("b", "g1", "godown", 700), row("a", "g2", "godown", 5)], godowns, look);
    expect(lists.map((l) => l.name)).toEqual(["Main Godown", "Side Godown"]);
    expect(lists[0]).toMatchObject({ bags: 800, items: [{ label: "Champion", bags: 700 }, { label: "OPC 43", bags: 100 }] });
  });
  it("leaves out trucks and cements with no bags, and shows an empty godown", () => {
    const lists = godownLists([row("a", "g1", "godown", 0), row("b", "t1", "vehicle", 50)], godowns, look);
    expect(lists).toEqual([
      { key: "g1", name: "Main Godown", bags: 0, items: [] },
      { key: "g2", name: "Side Godown", bags: 0, items: [] },
    ]);
  });
  it("orders equal bags by name and names an unknown cement", () => {
    const lists = godownLists([row("a", "g1", "godown", 50), row("b", "g1", "godown", 50), row("z", "g1", "godown", 50)], godowns, look);
    expect(lists[0].items.map((i) => i.label)).toEqual(["Cement", "Champion", "OPC 43"]);
  });
});
