import { and, asc, count, desc, eq, gte, inArray, isNotNull, isNull, min, or, notExists, notInArray, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import {
  dispatches,
  ledgerEntries,
  orders,
  products,
  receipts,
  retailers,
  user,
  walletMovements,
} from "@/db/schema";
import {
  isOpenOrderStatus,
  istDayStart,
  LAST_PAYMENT_SKIPS,
  logisticsCounts,
  retailersWithDues,
  shopsWithoutSalesRep,
  totalDuesPaise,
  truckLoads,
} from "@/lib/home-rules";
import { ORDER_STATUSES } from "@/lib/order-rules";
import { toISTDateKey } from "@/lib/datetime";
import { getOverdueRows } from "@/lib/overdue";
import { collectToday, daysOfCover, monthStartIST } from "@/lib/overdue-rules";
import { getBalances } from "@/lib/stock";
import { stillHeldPaise, walletBalance } from "@/lib/wallet-rules";

/** Read-only numbers for the home screens. Server-only. */

const n = (v: number | undefined) => v ?? 0;

async function countOrders(where: SQL | undefined) {
  const [row] = await db.select({ c: count() }).from(orders).where(where);
  return n(row?.c);
}

/** Balance per retailer; `salesRepId` limits it to that sales person's shops. */
export async function dueRows(salesRepId?: string) {
  return db
    .select({
      retailerId: ledgerEntries.retailerId,
      amountPaise: sql<number>`coalesce(sum(${ledgerEntries.amountPaise}), 0)`.mapWith(Number),
    })
    .from(ledgerEntries)
    .innerJoin(retailers, eq(retailers.id, ledgerEntries.retailerId))
    .where(salesRepId ? eq(retailers.salesRepId, salesRepId) : undefined)
    .groupBy(ledgerEntries.retailerId);
}

/** Waiting for accounts: placed with the rate filled (isWaitingApproval in rate-rules). */
const waitingApproval = and(eq(orders.status, "placed"), isNotNull(orders.ratePaise));
/** Ready for logistics: approved or partly dispatched. */
const toDispatch = inArray(orders.status, ["approved", "partly_dispatched"]);

/** When the longest-waiting matching order last changed (null when none). */
async function oldestOrder(where: SQL | undefined) {
  const [row] = await db.select({ at: min(orders.updatedAt) }).from(orders).where(where);
  return row?.at ?? null;
}

/** Standing payments (not rejected or reversed) this person recorded, received on `fromKey` (India day) or later. */
async function receivedSince(userId: string, fromKey: string) {
  const [row] = await db
    .select({ p: sql<number>`coalesce(sum(${receipts.totalPaise}), 0)`.mapWith(Number) })
    .from(receipts)
    .where(and(eq(receipts.receivedBy, userId), notInArray(receipts.status, [...LAST_PAYMENT_SKIPS]), gte(receipts.receivedOn, fromKey)));
  return n(row?.p);
}

async function dispatchedBagsSince(since: Date, salesRepId?: string) {
  const [row] = await db
    .select({ b: sql<number>`coalesce(sum(${dispatches.bags}), 0)`.mapWith(Number) })
    .from(dispatches)
    .where(and(gte(dispatches.createdAt, since), salesRepId ? eq(dispatches.salesRepId, salesRepId) : undefined));
  return n(row?.b);
}

async function dispatchedTotalsSince(since: Date, salesRepId?: string) {
  const [row] = await db
    .select({
      b: sql<number>`coalesce(sum(${dispatches.bags}), 0)`.mapWith(Number),
      p: sql<number>`coalesce(sum(${dispatches.bags} * ${dispatches.ratePaise}), 0)`.mapWith(Number),
    })
    .from(dispatches)
    .where(and(gte(dispatches.createdAt, since), salesRepId ? eq(dispatches.salesRepId, salesRepId) : undefined));
  return { bags: n(row?.b), salesPaise: n(row?.p) };
}

export async function getSalesHome(userId: string, now = new Date()) {
  const month = monthStartIST(now);
  const [pendingRate, today, dues, collectedTodayPaise, collectedMonthPaise, dispatchedMonth, collect, recentOrders] = await Promise.all([
    // "Rate to fill": my shops' placed orders with no rate yet.
    countOrders(and(eq(orders.salesRepId, userId), eq(orders.status, "placed"), isNull(orders.ratePaise))),
    countOrders(and(eq(orders.salesRepId, userId), gte(orders.createdAt, istDayStart(now)))),
    dueRows(userId),
    receivedSince(userId, toISTDateKey(now)),
    receivedSince(userId, toISTDateKey(month)),
    dispatchedTotalsSince(month, userId),
    // null = the list failed to load; Home shows "Couldn't load" there and the rest still renders.
    getOverdueRows(now)
      .then((rows) => collectToday(rows, userId, 10))
      .catch(() => null),
    db
      .select({
        id: orders.id,
        retailerId: orders.retailerId,
        retailerName: retailers.name,
        retailerPlace: retailers.place,
        productName: products.name,
        bags: orders.bags,
        ratePaise: orders.ratePaise,
        status: orders.status,
        deliverTo: orders.deliverTo,
        siteAddress: orders.siteAddress,
        createdAt: orders.createdAt,
      })
      .from(orders)
      .innerJoin(retailers, eq(retailers.id, orders.retailerId))
      .innerJoin(products, eq(products.id, orders.productId))
      .where(eq(orders.salesRepId, userId))
      .orderBy(desc(orders.createdAt))
      .limit(3),
  ]);
  const duesMap = new Map(dues.map((d) => [d.retailerId, Math.max(0, d.amountPaise)]));
  let finalCollect = collect;
  const owingShopIds = dues.filter((d) => d.amountPaise > 0).map((d) => d.retailerId);
  if ((!finalCollect || finalCollect.length === 0) && owingShopIds.length > 0) {
    const shopDetails = await db
      .select({ id: retailers.id, name: retailers.name, place: retailers.place, phone: retailers.phone })
      .from(retailers)
      .where(inArray(retailers.id, owingShopIds));
    const shopMap = new Map(shopDetails.map((s) => [s.id, s]));
    finalCollect = dues
      .filter((d) => d.amountPaise > 0)
      .sort((a, b) => b.amountPaise - a.amountPaise)
      .map((d) => {
        const s = shopMap.get(d.retailerId);
        return {
          retailerId: d.retailerId,
          name: s?.name ?? "Retailer",
          place: s?.place ?? "",
          phone: s?.phone ?? "",
          active: true,
          salesRepId: userId,
          salesRepName: null,
          duePaise: d.amountPaise,
          overduePaise: 0,
          daysPastTerms: 0,
          lastPayment: null,
        };
      });
  }

  const recentOrdersWithDues = recentOrders.map((o) => ({
    ...o,
    duePaise: duesMap.get(o.retailerId) ?? 0,
  }));
  return {
    pendingRate,
    today,
    retailersWithDues: retailersWithDues(dues),
    duesPaise: totalDuesPaise(dues),
    collectedTodayPaise,
    collectedMonthPaise,
    bagsMonth: dispatchedMonth.bags,
    salesMonthPaise: dispatchedMonth.salesPaise,
    collect: finalCollect,
    recentOrders: recentOrdersWithDues,
  };
}

function unansweredHandoverWhere() {
  const answer = db
    .select({ one: sql`1` })
    .from(sql`${walletMovements} as a`)
    .where(
      and(
        sql`a.ref_id = ${walletMovements.id}`,
        inArray(sql`a.kind`, ["handover_confirmed", "handover_rejected"]),
      ),
    );
  return and(eq(walletMovements.kind, "handover_request"), notExists(answer));
}

/** Handover requests nobody has answered yet: how many, and how much cash. */
async function pendingHandovers() {
  const [row] = await db
    .select({
      c: count(),
      p: sql<number>`coalesce(sum(${walletMovements.amountPaise}), 0)`.mapWith(Number),
      oldest: min(walletMovements.createdAt),
    })
    .from(walletMovements)
    .where(unansweredHandoverWhere());
  return { count: n(row?.c), paise: n(row?.p), oldest: row?.oldest ?? null };
}

const unverifiedOnline = and(eq(receipts.mode, "online"), eq(receipts.status, "unverified"));

export async function getAccountsHome() {
  const [approvals, oldestApproval, online, handovers, pendingOrders, pendingOnline, pendingCash] = await Promise.all([
    countOrders(waitingApproval),
    oldestOrder(waitingApproval),
    db.select({ c: count(), oldest: min(receipts.createdAt) }).from(receipts).where(unverifiedOnline),
    pendingHandovers(),
    db
      .select({
        id: orders.id,
        retailerName: retailers.name,
        retailerPlace: retailers.place,
        productName: products.name,
        bags: orders.bags,
        ratePaise: orders.ratePaise,
      })
      .from(orders)
      .innerJoin(retailers, eq(retailers.id, orders.retailerId))
      .innerJoin(products, eq(products.id, orders.productId))
      .where(waitingApproval)
      .orderBy(desc(orders.updatedAt))
      .limit(3),
    db
      .select({
        id: receipts.id,
        retailerName: retailers.name,
        totalPaise: receipts.totalPaise,
        receivedOn: receipts.receivedOn,
      })
      .from(receipts)
      .innerJoin(retailers, eq(retailers.id, receipts.retailerId))
      .where(unverifiedOnline)
      .orderBy(desc(receipts.createdAt))
      .limit(3),
    db
      .select({
        id: walletMovements.id,
        collectorName: user.name,
        amountPaise: walletMovements.amountPaise,
      })
      .from(walletMovements)
      .innerJoin(user, eq(user.id, walletMovements.collectorId))
      .where(unansweredHandoverWhere())
      .orderBy(desc(walletMovements.createdAt))
      .limit(3),
  ]);
  return {
    approvals,
    unverifiedOnline: n(online[0]?.c),
    handoversToConfirm: handovers.count,
    cashToConfirmPaise: handovers.paise,
    /** When the oldest waiting item of each card arrived (null when nothing waits). */
    oldest: { approvals: oldestApproval, online: online[0]?.oldest ?? null, handovers: handovers.oldest },
    pendingOrders,
    pendingOnline,
    pendingCash,
  };
}

/** One staff member's cash: held now, and how much of it waits for accounts to confirm. */
export async function getMyCash(userId: string) {
  const rows = await db
    .select({ id: walletMovements.id, kind: walletMovements.kind, amountPaise: walletMovements.amountPaise, refId: walletMovements.refId })
    .from(walletMovements)
    .where(eq(walletMovements.collectorId, userId));
  const b = walletBalance(rows);
  // Cash already handed over and waiting for the office is not "to hand over" any more (owner, Dec 2026).
  return { heldPaise: b.balancePaise, pendingPaise: b.pendingPaise, toHandOverPaise: stillHeldPaise(b) };
}

/** Orders waiting for logistics (the same ones the dispatch list shows) and the bags on each truck now. */
export async function getLogisticsHome(now = new Date()) {
  const [open, oldestToDispatch, balances, names, dispatched14, topOrders] = await Promise.all([
    db.select({ status: orders.status }).from(orders).where(toDispatch),
    oldestOrder(toDispatch),
    getBalances(),
    db.select({ id: products.id, name: products.name }).from(products),
    dispatchedBagsSince(new Date(now.getTime() - 14 * 86_400_000)),
    db
      .select({
        id: orders.id,
        retailerName: retailers.name,
        retailerPlace: retailers.place,
        productName: products.name,
        bags: orders.bags,
        status: orders.status,
        deliverTo: orders.deliverTo,
        siteAddress: orders.siteAddress,
        createdAt: orders.createdAt,
        updatedAt: orders.updatedAt,
      })
      .from(orders)
      .innerJoin(retailers, eq(retailers.id, orders.retailerId))
      .innerJoin(products, eq(products.id, orders.productId))
      .where(toDispatch)
      .orderBy(desc(orders.updatedAt))
      .limit(3),
  ]);
  const sentRows =
    topOrders.length > 0
      ? await db
          .select({
            orderId: dispatches.orderId,
            sent: sql<number>`coalesce(sum(${dispatches.bags}), 0)`.mapWith(Number),
          })
          .from(dispatches)
          .where(inArray(dispatches.orderId, topOrders.map((o) => o.id)))
          .groupBy(dispatches.orderId)
      : [];
  const sentByOrder = new Map(sentRows.map((r) => [r.orderId, r.sent]));
  const currentOrders = topOrders.map((o) => ({
    ...o,
    remainingBags: Math.max(0, o.bags - (sentByOrder.get(o.id) ?? 0)),
  }));

  const productName = new Map(names.map((p) => [p.id, p.name]));
  const trucks = truckLoads(balances.map((b) => ({ ...b, productName: productName.get(b.productId) ?? "Product" })));
  // Bags in switched-on godowns, broken down by product and total.
  const godownMap = new Map<string, { productId: string; name: string; bags: number }>();
  let bags = 0;
  for (const b of balances) {
    if (b.kind !== "godown" || !b.placeActive || b.bags <= 0) continue;
    bags += b.bags;
    const prev = godownMap.get(b.productId);
    if (prev) prev.bags += b.bags;
    else godownMap.set(b.productId, { productId: b.productId, name: productName.get(b.productId) ?? "Product", bags: b.bags });
  }
  const godownProducts = [...godownMap.values()].sort((a, b) => b.bags - a.bags);

  return {
    ...logisticsCounts(open),
    oldestToDispatch,
    trucks,
    currentOrders,
    godown: { bags, coverDays: daysOfCover(bags, dispatched14), products: godownProducts },
  };
}

/**
 * Admin home "To do": what waits on someone, and when the oldest of each arrived. The other Owner Home
 * numbers are in `owner-home.ts`; each section loads on its own.
 */
export async function getAdminHome() {
  const [approvals, oldestApproval, dispatchable, oldestDispatch, online, shops, activePeople] = await Promise.all([
    countOrders(waitingApproval),
    oldestOrder(waitingApproval),
    countOrders(toDispatch),
    oldestOrder(toDispatch),
    db.select({ c: count(), oldest: min(receipts.createdAt) }).from(receipts).where(unverifiedOnline),
    db.select({ active: retailers.active, salesRepId: retailers.salesRepId }).from(retailers),
    db.select({ id: user.id }).from(user).where(and(or(isNull(user.banned), eq(user.banned, false)), isNull(user.deletedAt))),
  ]);
  return {
    approvals,
    toDispatch: dispatchable,
    unverifiedOnline: n(online[0]?.c),
    /** When the oldest waiting item of each card arrived (null when nothing waits). */
    oldest: { approvals: oldestApproval, dispatch: oldestDispatch, online: online[0]?.oldest ?? null },
    /** Switched-on shops with no sales person (admin should give them one). */
    shopsWithoutSalesRep: shopsWithoutSalesRep(shops, new Set(activePeople.map((u) => u.id))),
  };
}

/** A retailer login's own open orders and balance. Null if the login has no shop. */
export async function getRetailerHome(userId: string) {
  const [shop] = await db
    .select({ id: retailers.id, salesRepId: retailers.salesRepId })
    .from(retailers)
    .where(and(eq(retailers.userId, userId), isNotNull(retailers.userId)))
    .limit(1);
  if (!shop) return null;
  const [open] = await db
    .select({ c: count() })
    .from(orders)
    .where(and(eq(orders.retailerId, shop.id), inArray(orders.status, ORDER_STATUSES.filter(isOpenOrderStatus))));
  const [bal] = await db
    .select({ p: sql<number>`coalesce(sum(${ledgerEntries.amountPaise}), 0)`.mapWith(Number) })
    .from(ledgerEntries)
    .where(eq(ledgerEntries.retailerId, shop.id));
  // Own payments only: the newest one that still stands (not rejected or reversed), by the day it was received.
  const [last] = await db
    .select({ totalPaise: receipts.totalPaise, receivedOn: receipts.receivedOn })
    .from(receipts)
    .where(and(eq(receipts.retailerId, shop.id), notInArray(receipts.status, [...LAST_PAYMENT_SKIPS])))
    .orderBy(desc(receipts.receivedOn), desc(receipts.createdAt))
    .limit(1);
  // The newest order with the bags sent so far (sum of its loads; a reversal is a minus row).
  const [lastOrder] = await db
    .select({
      id: orders.id,
      productName: products.name,
      bags: orders.bags,
      status: orders.status,
      sentBags: sql<number>`coalesce((select sum(${dispatches.bags}) from ${dispatches} where ${dispatches.orderId} = ${orders.id}), 0)`.mapWith(Number),
    })
    .from(orders)
    .innerJoin(products, eq(products.id, orders.productId))
    .where(eq(orders.retailerId, shop.id))
    .orderBy(desc(orders.createdAt))
    .limit(1);
  const [rep] = shop.salesRepId
    ? await db.select({ name: user.name, phone: user.phone }).from(user).where(eq(user.id, shop.salesRepId)).limit(1)
    : [];
  return {
    openOrders: n(open?.c),
    balancePaise: n(bal?.p),
    lastPayment: last ?? null,
    lastOrder: lastOrder ?? null,
    /** The shop's sales person, to call. Null when none is set. */
    salesRep: rep ?? null,
  };
}
