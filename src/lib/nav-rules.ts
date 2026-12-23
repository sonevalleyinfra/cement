/**
 * Navigation rules as plain functions (no database, no request).
 * Owner decision (18 Nov 2026, PLAN-v3): the bottom bar has two items only, Home and More, for every
 * role. Every daily job is a button on Home; More lists every screen the role may open.
 */
import type { NavItem } from "@/components/app/bottom-nav";
import { can, type Action } from "./permissions";
import { hasAnyRole, hasRole, isAdmin, isRetailerOnly, type Role } from "./roles";

export function navFor(): NavItem[] {
  return [
    { href: "/dashboard", label: "Home", icon: "home" },
    { href: "/more", label: "More", icon: "more" },
  ];
}

/**
 * The list screens a role opens straight from Home (its daily work). Their back arrow goes Home.
 * A person with several roles gets all of them.
 */
export function homeScreens(role: string | null | undefined): string[] {
  const screens = new Set<string>(["/orders"]);
  if (isAdmin(role)) screens.add("/retailers");
  if (hasRole(role, "sales")) screens.add("/ledger");
  if (hasRole(role, "accounts")) for (const s of ["/approvals", "/receipts", "/wallet", "/ledger"]) screens.add(s);
  if (hasRole(role, "logistics")) for (const s of ["/dispatch", "/stock"]) screens.add(s);
  if (hasRole(role, "retailer")) screens.add("/ledger");
  return [...screens];
}

/** Where a list screen's back arrow goes: Home when the role opens it from Home, otherwise More. */
export function backFor(role: string | null | undefined, href: string): string {
  return homeScreens(role).includes(href) ? "/dashboard" : "/more";
}

/** `roles` is for a screen with no permission of its own (admin always passes). */
export type MoreRow = { href: string; label: string; permission?: Action; roles?: Role[]; adminOnly?: boolean };
export type MoreGroup = { title: string; rows: MoreRow[] };

const MORE_GROUPS: MoreGroup[] = [
  {
    title: "Orders and shops",
    rows: [
      { href: "/orders", label: "Orders" },
      { href: "/retailers", label: "Shops", permission: "viewRetailers" },
    ],
  },
  {
    title: "Money",
    rows: [
      { href: "/receipts", label: "Payments", permission: "viewReceipts" },
      { href: "/wallet", label: "Cash", permission: "useWallet" },
      { href: "/ledger", label: "Ledger", permission: "viewLedger" },
      { href: "/suppliers", label: "Suppliers", permission: "viewSuppliers" },
      { href: "/bank-accounts", label: "Bank accounts", permission: "manageBankAccounts" },
      { href: "/approvals", label: "Approvals", permission: "viewApprovals" },
    ],
  },
  {
    title: "Goods",
    rows: [
      { href: "/stock", label: "Stock", permission: "viewStock" },
      { href: "/dispatch", label: "Send goods", permission: "dispatch" },
      { href: "/godowns", label: "Godowns", permission: "viewStock" },
      { href: "/catalogue", label: "Catalogue", permission: "manageCatalogue" },
    ],
  },
  {
    title: "People",
    rows: [
      { href: "/users", label: "Users", permission: "manageUsers" },
      { href: "/areas", label: "Areas", permission: "editRetailers" },
    ],
  },
  {
    title: "Records",
    rows: [
      { href: "/reports", label: "Reports", permission: "viewReports" },
      { href: "/activity", label: "Activity", permission: "viewActivity" },
    ],
  },
  { title: "Account", rows: [{ href: "/account", label: "Change password" }] },
];

/** The More screen's groups with only the rows this role may see; empty groups are dropped. */
export function moreGroups(role: string | null | undefined): MoreGroup[] {
  // A shop owner has "My orders" and "My account" on Home, so More does not repeat them.
  const onHome = isRetailerOnly(role) ? homeScreens(role) : [];
  return MORE_GROUPS.map((g) => ({
    title: g.title,
    rows: g.rows.filter(
      (r) =>
        !onHome.includes(r.href) &&
        (!r.permission || can(role, r.permission)) &&
        (!r.roles || hasAnyRole(role, r.roles)) &&
        (!r.adminOnly || isAdmin(role)),
    ),
  })).filter((g) => g.rows.length > 0);
}

/** Screens outside the app (signing in). The back arrow never goes back to them, or past them. */
const OUTSIDE_APP = ["/", "/sign-in", "/sign-up", "/forgot-password", "/reset-password"];

/**
 * Owner decision (23 Dec 2026): the back arrow goes back to the screen the person actually came
 * from, one screen at a time, like the phone's own back. Given this tab's history (oldest first)
 * and where we are now, it returns the entry to go back to: the nearest earlier one on another
 * screen. Earlier entries on the same screen (a filter tab, a date range) are skipped, so one tap
 * always leaves the screen. Returns null when there is none inside the app (a link opened fresh,
 * just signed in): the arrow then goes to the screen's fixed parent (`back`, see backFor).
 */
export function previousScreenIndex(urls: readonly (string | null)[], currentIndex: number): number | null {
  const pathOf = (url: string | null | undefined) => {
    if (!url) return null;
    try {
      return new URL(url).pathname;
    } catch {
      return null;
    }
  };
  const here = pathOf(urls[currentIndex]);
  if (here === null) return null;
  for (let i = Math.min(currentIndex, urls.length) - 1; i >= 0; i--) {
    const path = pathOf(urls[i]);
    if (path === null || OUTSIDE_APP.includes(path)) return null;
    if (path !== here) return i;
  }
  return null;
}
