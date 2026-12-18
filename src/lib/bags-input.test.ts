import { describe, expect, it } from "vitest";
import { cleanBagsText, readBags } from "./bags-input";

describe("cleanBagsText", () => {
  it("keeps the decimal point so 10.5 is never read as 105", () => {
    expect(cleanBagsText("10.5")).toBe("10.5");
    expect(readBags(cleanBagsText("10.5"))).toBeNull();
  });

  it("drops commas, spaces, signs and letters", () => {
    expect(cleanBagsText("1,500")).toBe("1500");
    expect(cleanBagsText(" 2 00 bags")).toBe("200");
    expect(cleanBagsText("-50")).toBe("50");
  });

  it("keeps at most the allowed number of digits", () => {
    expect(cleanBagsText("12345678")).toBe("123456");
    expect(cleanBagsText("123", 2)).toBe("12");
  });
});

describe("readBags", () => {
  it("reads an empty box as 0", () => {
    expect(readBags("")).toBe(0);
  });

  it("reads whole numbers", () => {
    expect(readBags("0")).toBe(0);
    expect(readBags("250")).toBe(250);
  });

  it("refuses anything with a decimal point", () => {
    expect(readBags("10.")).toBeNull();
    expect(readBags("10.0")).toBeNull();
    expect(readBags(".5")).toBeNull();
    expect(readBags(".")).toBeNull();
  });
});
