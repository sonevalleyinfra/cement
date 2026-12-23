import { describe, expect, it } from "vitest";
import { backFor, homeScreens, moreGroups, navFor, previousScreenIndex } from "./nav-rules";

describe("navFor", () => {
  it("is Home and More only, for everyone", () => {
    expect(navFor().map((n) => n.href)).toEqual(["/dashboard", "/more"]);
  });
});

describe("homeScreens", () => {
  it("lists what each role opens straight from Home", () => {
    expect(homeScreens("sales")).toEqual(["/orders", "/ledger"]);
    expect(homeScreens("accounts")).toEqual(["/orders", "/approvals", "/receipts", "/wallet", "/ledger"]);
    expect(homeScreens("logistics")).toEqual(["/orders", "/dispatch", "/stock"]);
    expect(homeScreens("retailer")).toEqual(["/orders", "/ledger"]);
    expect(homeScreens("admin")).toEqual(["/orders", "/retailers"]);
    expect(homeScreens(null)).toEqual(["/orders"]);
  });
  it("joins the lists of a person with several roles", () => {
    expect(homeScreens("accounts,logistics")).toEqual(["/orders", "/approvals", "/receipts", "/wallet", "/ledger", "/dispatch", "/stock"]);
  });
});

describe("backFor", () => {
  it("goes Home from a screen the role opens from Home", () => {
    expect(backFor("sales", "/orders")).toBe("/dashboard");
    expect(backFor("sales", "/ledger")).toBe("/dashboard");
    expect(backFor("accounts", "/receipts")).toBe("/dashboard");
    expect(backFor("accounts", "/approvals")).toBe("/dashboard");
    expect(backFor("accounts", "/wallet")).toBe("/dashboard");
    expect(backFor("sales", "/wallet")).toBe("/more");
    expect(backFor("logistics", "/stock")).toBe("/dashboard");
    expect(backFor("retailer", "/ledger")).toBe("/dashboard");
  });
  it("goes to More from every other screen", () => {
    expect(backFor("sales", "/retailers")).toBe("/more");
    expect(backFor("admin", "/stock")).toBe("/more");
    expect(backFor("sales", "/receipts")).toBe("/more");
    expect(backFor("logistics", "/dispatch")).toBe("/dashboard");
    expect(backFor("accounts", "/dispatch")).toBe("/more");
  });
});

describe("moreGroups", () => {
  const titles = (role: string) => moreGroups(role).map((g) => g.title);
  const hrefs = (role: string) => moreGroups(role).flatMap((g) => g.rows.map((r) => r.href));

  it("gives admin every group under Records", () => {
    expect(titles("admin")).toEqual(["Orders and shops", "Money", "Goods", "People", "Records", "Account"]);
    const records = moreGroups("admin").find((g) => g.title === "Records");
    expect(records?.rows.map((r) => r.href)).toEqual(["/reports", "/activity"]);
  });
  it("lists Areas under People for admin only", () => {
    const people = moreGroups("admin").find((g) => g.title === "People");
    expect(people?.rows).toContainEqual({ href: "/areas", label: "Areas", permission: "editRetailers" });
    for (const role of ["sales", "accounts", "logistics", "retailer"]) expect(hrefs(role)).not.toContain("/areas");
  });
  it("lists Bank accounts under Money for admin only", () => {
    const money = moreGroups("admin").find((g) => g.title === "Money");
    expect(money?.rows).toContainEqual({ href: "/bank-accounts", label: "Bank accounts", permission: "manageBankAccounts" });
    for (const role of ["sales", "accounts", "logistics", "retailer"]) expect(hrefs(role)).not.toContain("/bank-accounts");
  });
  it("does not list Books check", () => {
    expect(hrefs("admin")).not.toContain("/reports/books");
    expect(hrefs("accounts")).not.toContain("/reports/books");
    expect(hrefs("sales")).not.toContain("/reports/books");
  });
  it("drops empty groups and lists every screen the role may open", () => {
    expect(titles("retailer")).toEqual(["Account"]);
    expect(hrefs("retailer")).toEqual(["/account"]);

    expect(titles("accounts")).toEqual(["Orders and shops", "Money", "Goods", "Records", "Account"]);
    expect(hrefs("accounts")).toContain("/receipts");
    expect(hrefs("accounts")).not.toContain("/trucks");
    expect(hrefs("accounts")).toContain("/reports");
    expect(hrefs("accounts")).not.toContain("/activity");

    expect(titles("logistics")).toEqual(["Orders and shops", "Money", "Goods", "Account"]);
    expect(hrefs("logistics")).toContain("/stock");
    expect(hrefs("logistics")).toContain("/dispatch");
    expect(hrefs("sales")).not.toContain("/trucks");
  });
  it("never returns a group without rows", () => {
    for (const role of ["admin", "sales", "accounts", "logistics", "retailer", "accounts,logistics"]) {
      expect(moreGroups(role).every((g) => g.rows.length > 0)).toBe(true);
    }
  });
});

describe("previousScreenIndex", () => {
  const u = (path: string) => `https://cement.example${path}`;

  it("goes back to the screen the person came from, not a fixed parent", () => {
    const urls = [u("/dashboard"), u("/orders"), u("/orders/abc")];
    expect(previousScreenIndex(urls, 2)).toBe(1);
    expect(previousScreenIndex([u("/dashboard"), u("/ledger"), u("/orders/abc")], 2)).toBe(1);
  });

  it("goes one screen at a time through the whole stack", () => {
    const urls = [u("/dashboard"), u("/more"), u("/users"), u("/users/x/shops")];
    expect(previousScreenIndex(urls, 3)).toBe(2);
    expect(previousScreenIndex(urls, 2)).toBe(1);
    expect(previousScreenIndex(urls, 1)).toBe(0);
  });

  it("skips earlier entries on the same screen (filters, dates)", () => {
    const urls = [u("/dashboard"), u("/orders"), u("/orders?show=rate"), u("/orders?show=approved")];
    expect(previousScreenIndex(urls, 3)).toBe(0);
  });

  it("works from the middle of the history (after the phone's own back)", () => {
    const urls = [u("/dashboard"), u("/orders"), u("/orders/abc"), u("/dispatch")];
    expect(previousScreenIndex(urls, 2)).toBe(1);
  });

  it("has nothing to go back to on the first screen, or a link opened fresh", () => {
    expect(previousScreenIndex([u("/orders/abc")], 0)).toBeNull();
    expect(previousScreenIndex([u("/orders"), u("/orders?show=rate")], 1)).toBeNull();
  });

  it("never goes back to, or past, signing in", () => {
    expect(previousScreenIndex([u("/orders"), u("/sign-in"), u("/dashboard")], 2)).toBeNull();
    expect(previousScreenIndex([u("/"), u("/dashboard")], 1)).toBeNull();
  });

  it("stops at an entry it cannot read", () => {
    expect(previousScreenIndex([u("/orders"), null, u("/dashboard")], 2)).toBeNull();
    expect(previousScreenIndex([u("/orders")], 3)).toBeNull();
  });
});
