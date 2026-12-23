import { describe, expect, it } from "vitest";
import { addNeedsConfirm, planRepShopChange, splitRepShops } from "./rep-shops-rules";

const ravi = { id: "ravi", role: "sales", banned: false, deletedAt: null };

describe("planRepShopChange: add", () => {
  it("gives a shop with nobody to the sales person and moves its unfinished orders", () => {
    expect(planRepShopChange("add", "ravi", { salesRepId: null }, ravi)).toEqual({
      ok: true,
      unchanged: false,
      before: null,
      after: "ravi",
      movesOrders: true,
    });
  });

  it("moves a shop from another sales person", () => {
    expect(planRepShopChange("add", "ravi", { salesRepId: "suresh" }, ravi)).toMatchObject({
      ok: true,
      before: "suresh",
      after: "ravi",
      movesOrders: true,
    });
  });

  it("does nothing when the shop is already with them", () => {
    expect(planRepShopChange("add", "ravi", { salesRepId: "ravi" }, ravi)).toMatchObject({ ok: true, unchanged: true });
  });

  it("refuses a person who is not an active sales person", () => {
    const shop = { salesRepId: null };
    expect(planRepShopChange("add", "ravi", shop, { ...ravi, banned: true })).toEqual({
      ok: false,
      error: "Pick an active sales person.",
    });
    expect(planRepShopChange("add", "ravi", shop, { ...ravi, role: "accounts" }).ok).toBe(false);
    expect(planRepShopChange("add", "ravi", shop, { ...ravi, deletedAt: new Date() }).ok).toBe(false);
    expect(planRepShopChange("add", "ravi", shop, undefined).ok).toBe(false);
  });

  it("refuses a shop that does not exist", () => {
    expect(planRepShopChange("add", "ravi", undefined, ravi)).toEqual({ ok: false, error: "Shop not found." });
  });
});

describe("planRepShopChange: remove", () => {
  it("leaves the shop with nobody and keeps its orders where they are", () => {
    expect(planRepShopChange("remove", "ravi", { salesRepId: "ravi" }, ravi)).toEqual({
      ok: true,
      unchanged: false,
      before: "ravi",
      after: null,
      movesOrders: false,
    });
  });

  it("works for someone who has left, so admin can clear their shops", () => {
    expect(planRepShopChange("remove", "ravi", { salesRepId: "ravi" }, { ...ravi, banned: true }).ok).toBe(true);
    expect(planRepShopChange("remove", "ravi", { salesRepId: "ravi" }, undefined).ok).toBe(true);
  });

  it("refuses when the shop has moved to someone else since the screen opened", () => {
    expect(planRepShopChange("remove", "ravi", { salesRepId: "suresh" }, ravi)).toEqual({
      ok: false,
      error: "This shop is with someone else now.",
    });
  });

  it("does nothing when the shop already has nobody", () => {
    expect(planRepShopChange("remove", "ravi", { salesRepId: null }, ravi)).toMatchObject({ ok: true, unchanged: true });
  });
});

describe("addNeedsConfirm", () => {
  it("asks only when the shop is with another sales person", () => {
    expect(addNeedsConfirm("suresh", "ravi")).toBe(true);
    expect(addNeedsConfirm(null, "ravi")).toBe(false);
    expect(addNeedsConfirm("ravi", "ravi")).toBe(false);
  });
});

describe("splitRepShops", () => {
  const shop = (id: string, name: string, salesRepId: string | null, active = true, place = "") => ({
    id,
    name,
    place,
    phone: "9876543210",
    salesRepId,
    active,
  });
  const shops = [
    shop("1", "sharma Traders", "ravi"),
    shop("2", "Gupta Cement", "ravi", false),
    shop("3", "Mehta Build", "suresh", true, "Kota"),
    shop("4", "Verma Hardware", null),
    shop("5", "Old Shop", null, false),
  ];

  it("puts this person's shops first (switched-off ones too), A to Z", () => {
    expect(splitRepShops(shops, "ravi", "").mine.map((s) => s.id)).toEqual(["2", "1"]);
  });

  it("lists other switched-on shops, A to Z", () => {
    expect(splitRepShops(shops, "ravi", "").other.map((s) => s.id)).toEqual(["3", "4"]);
  });

  it("the search narrows only the other shops", () => {
    const res = splitRepShops(shops, "ravi", "kota");
    expect(res.other.map((s) => s.id)).toEqual(["3"]);
    expect(res.mine).toHaveLength(2);
  });
});
