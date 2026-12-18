import { describe, expect, it } from "vitest";
import { purchaseButtonLabel, purchaseDefaults, rupeesBoxText, shortSources, splitSource, purchaseTotalText } from "./purchase-form-rules";

describe("purchaseDefaults", () => {
  it("keeps the newest cost of each cement and the newest source", () => {
    const d = purchaseDefaults([
      { productId: "a", unitCostPaise: 31000, reason: "Source: Satna Plant · urgent" },
      { productId: "b", unitCostPaise: 32500, reason: "Source: RLJ Chunar" },
      { productId: "a", unitCostPaise: 30000, reason: "Source: RLJ Chunar" },
    ]);
    expect(d.costByProduct).toEqual({ a: 31000, b: 32500 });
    expect(d.source).toBe("Satna Plant");
    expect(d.productId).toBe("a");
  });
  it("skips rows without a cost or a source", () => {
    const d = purchaseDefaults([
      { productId: "a", unitCostPaise: null, reason: "" },
      { productId: "a", unitCostPaise: 30000, reason: "Source: Harhua Depo" },
    ]);
    expect(d.costByProduct).toEqual({ a: 30000 });
    expect(d.source).toBe("Harhua Depo");
  });
  it("is empty when nothing was bought yet", () => {
    expect(purchaseDefaults([])).toEqual({ costByProduct: {}, source: null, productId: null });
  });
});

describe("splitSource", () => {
  it("starts at the first usual source when nothing is remembered", () => {
    expect(splitSource(null)).toEqual({ source: "RLJ Chunar", otherSource: "" });
  });
  it("picks a usual source, whatever the letter case", () => {
    expect(splitSource("satna plant")).toEqual({ source: "Satna Plant", otherSource: "" });
  });
  it("puts any other name under Other", () => {
    expect(splitSource("Maihar Plant")).toEqual({ source: "Other", otherSource: "Maihar Plant" });
    expect(splitSource("Other")).toEqual({ source: "Other", otherSource: "Other" });
  });
});

describe("shortSources", () => {
  it("shows the picked source first", () => {
    expect(shortSources("Harhua Depo")).toEqual(["Harhua Depo", "RLJ Chunar", "Satna Plant"]);
  });
  it("shows the first usual ones when Other is picked", () => {
    expect(shortSources("Other")).toEqual(["RLJ Chunar", "Satna Plant", "Jagatpur Depo"]);
  });
});

describe("rupeesBoxText", () => {
  it("writes whole rupees without paise", () => {
    expect(rupeesBoxText(31000)).toBe("310");
  });
  it("keeps two paise digits", () => {
    expect(rupeesBoxText(31050)).toBe("310.50");
    expect(rupeesBoxText(31005)).toBe("310.05");
  });
  it("is empty for no cost", () => {
    expect(rupeesBoxText(undefined)).toBe("");
    expect(rupeesBoxText(0)).toBe("");
  });
});

describe("purchaseButtonLabel", () => {
  it("says how many bags are added", () => {
    expect(purchaseButtonLabel(600)).toBe("Add 600 bags");
    expect(purchaseButtonLabel(1)).toBe("Add 1 bag");
    expect(purchaseButtonLabel(12000)).toBe("Add 12,000 bags");
  });
  it("is plain before bags are typed", () => {
    expect(purchaseButtonLabel(0)).toBe("Add purchase");
  });
});

describe("purchaseTotalText", () => {
  it("shows bags × cost = bill for one cement", () => {
    expect(purchaseTotalText([{ bags: 300, costPaise: 25500 }])).toBe("300 bags × ₹255 = ₹76,500");
  });
  it("adds up two cements, in paise", () => {
    expect(purchaseTotalText([{ bags: 500, costPaise: 26550 }, { bags: 200, costPaise: 25500 }])).toBe("Bill ₹1,83,750");
  });
  it("waits until every line has bags and a cost", () => {
    expect(purchaseTotalText([{ bags: 0, costPaise: 25500 }])).toBeNull();
    expect(purchaseTotalText([{ bags: 300, costPaise: null }])).toBeNull();
    expect(purchaseTotalText([])).toBeNull();
  });
});
