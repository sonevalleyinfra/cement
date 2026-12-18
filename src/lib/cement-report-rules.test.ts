import { describe, expect, it } from "vitest";
import { cementReport, cementView, topSellers, type CementProduct, type CementSale } from "./cement-report-rules";

const products: CementProduct[] = [
  { id: "cp", label: "Champion Plus", brand: "Prism", type: "PPC" },
  { id: "o43", label: "OPC 43", brand: "Prism", type: "OPC" },
  { id: "o53", label: "OPC 53", brand: "Prism", type: "OPC" },
  { id: "ut", label: "UltraTech OPC 43", brand: "UltraTech", type: "OPC" },
  { id: "idle", label: "Never used", brand: "UltraTech", type: "PPC" },
];
const sales: CementSale[] = [
  { productId: "cp", bags: 65, salesPaise: 2340000, profitPaise: 292500 },
  { productId: "o43", bags: 30, salesPaise: 1050000, profitPaise: 139865 },
  { productId: "ut", bags: 10, salesPaise: 380000, profitPaise: null },
];
const bought = new Map([["cp", 400], ["o43", 200]]);
const stock = new Map([["cp", 6150], ["o43", 2480], ["o53", 900]]);

describe("cementView", () => {
  it("is each cement unless the address says brand or type", () => {
    expect(cementView(undefined)).toBe("cement");
    expect(cementView("brand")).toBe("brand");
    expect(cementView("type")).toBe("type");
    expect(cementView("grade")).toBe("cement");
  });
});

describe("cementReport", () => {
  it("lists each cement, best seller first, and leaves out unused ones", () => {
    const { rows, total } = cementReport("cement", products, sales, bought, stock);
    expect(rows.map((r) => [r.label, r.soldBags, r.boughtBags, r.stockBags, r.share])).toEqual([
      ["Champion Plus", 65, 400, 6150, 100],
      ["OPC 43", 30, 200, 2480, 46],
      ["UltraTech OPC 43", 10, 0, 0, 15],
      ["OPC 53", 0, 0, 900, 0],
    ]);
    expect(rows[0].profitPerBagPaise).toBe(4500);
    expect(total.soldBags).toBe(105);
    expect(total.salesPaise).toBe(3770000);
    expect(total.stockBags).toBe(9530);
  });

  it("shows no profit for a cement whose cost is not known, and keeps it out of the profit a bag", () => {
    const { rows, total } = cementReport("cement", products, sales, bought, stock);
    const ut = rows.find((r) => r.key === "ut");
    expect(ut?.profitPaise).toBeNull();
    expect(ut?.profitPerBagPaise).toBeNull();
    expect(total.profitPaise).toBe(432365);
    // 4,32,365 paise over the 95 bags with a cost, not over all 105.
    expect(total.profitPerBagPaise).toBe(4551);
  });

  it("adds up by brand", () => {
    const { rows } = cementReport("brand", products, sales, bought, stock);
    expect(rows.map((r) => [r.label, r.soldBags, r.salesPaise, r.boughtBags, r.stockBags])).toEqual([
      ["Prism", 95, 3390000, 600, 9530],
      ["UltraTech", 10, 380000, 0, 0],
    ]);
    expect(rows[0].profitPaise).toBe(432365);
    expect(rows[1].profitPaise).toBeNull();
  });

  it("adds up by type, and every view has the same total", () => {
    const byType = cementReport("type", products, sales, bought, stock);
    expect(byType.rows.map((r) => [r.label, r.soldBags, r.stockBags])).toEqual([
      ["PPC", 65, 6150],
      ["OPC", 40, 3380],
    ]);
    expect(byType.total).toEqual(cementReport("cement", products, sales, bought, stock).total);
  });

  it("is empty with nothing sold, bought or in stock", () => {
    const { rows, total } = cementReport("cement", products, [], new Map(), new Map());
    expect(rows).toEqual([]);
    expect(total.soldBags).toBe(0);
    expect(total.profitPerBagPaise).toBeNull();
  });
});

describe("topSellers", () => {
  it("keeps only cements that sold, three at most", () => {
    const { rows } = cementReport("cement", products, sales, bought, stock);
    expect(topSellers(rows).map((r) => r.label)).toEqual(["Champion Plus", "OPC 43", "UltraTech OPC 43"]);
    expect(topSellers(rows, 1).map((r) => r.label)).toEqual(["Champion Plus"]);
  });
});
