import { asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { cementTypes, dispatches, grades, orders, products, retailers } from "@/db/schema";
import { formatDayMonth, toISTDateKey } from "@/lib/datetime";
import { isBlockedShop } from "@/lib/dispatch-rules";
import { byRequiredBy, isPastRequiredBy } from "@/lib/order-delivery-rules";
import { remainingBags } from "@/lib/order-rules";
import { resolveDispatchOrigin } from "@/lib/sales-report";
import { cementLabel, cementTone } from "@/lib/send-goods-rules";
import { getBalances } from "@/lib/stock";
import { getPlaces } from "@/lib/stock-places";
import { getVehicleInflowOrigins } from "@/lib/truck-origins";
import { getTrucks } from "@/lib/trucks";

/** One cement on a truck. */
export type BoardLoad = { productId: string; label: string; tone: number; bags: number; source: string };
export type BoardTruck = {
  id: string;
  number: string;
  driverName: string;
  driverPhone: string;
  bags: number;
  loads: BoardLoad[];
};
/** An order ready to send (approved or partly sent), most urgent first. */
export type BoardOrder = {
  id: string;
  productId: string;
  label: string;
  tone: number;
  shop: string;
  /** Where it goes: the site address, or the shop's place. */
  place: string;
  left: number;
  /** "18 Nov", and whether that day has passed. */
  neededBy: string | null;
  late: boolean;
  blocked: boolean;
};
export type BoardGodown = { key: string; name: string; stock: Record<string, number> };
/** A truck with no bags on it now: it can carry bags from the godown or take a load from another truck. */
export type SpareTruck = { number: string; driverName: string; driverPhone: string };

export type SendBoard = {
  trucks: BoardTruck[];
  orders: BoardOrder[];
  godowns: BoardGodown[];
  spareTrucks: SpareTruck[];
  /** Orders still waiting for approval, by cement: shown greyed out, never sendable. */
  waiting: { id: string; productId: string; shop: string; bags: number }[];
};

/**
 * Server-only, read-only. Everything the Send goods screens show: loaded trucks first,
 * then the orders ready to send, the godowns and the trucks that are empty now.
 */
export async function getSendBoard(): Promise<SendBoard> {
  const [rows, balances, allTrucks, places, catalogue] = await Promise.all([
    db
      .select({
        id: orders.id,
        productId: orders.productId,
        bags: orders.bags,
        status: orders.status,
        deliverTo: orders.deliverTo,
        siteAddress: orders.siteAddress,
        requiredBy: orders.requiredBy,
        shop: retailers.name,
        shopPlace: retailers.place,
        shopAddress: retailers.address,
        creditStatus: retailers.creditStatus,
        sent: sql<number>`coalesce((select sum(${dispatches.bags}) from ${dispatches} where ${dispatches.orderId} = ${orders.id}), 0)`.mapWith(Number),
      })
      .from(orders)
      .innerJoin(retailers, eq(orders.retailerId, retailers.id))
      .where(inArray(orders.status, ["approved", "partly_dispatched", "placed"]))
      .orderBy(asc(orders.createdAt))
      .limit(200),
    getBalances(),
    getTrucks(),
    getPlaces(),
    db
      .select({ id: products.id, name: products.name, channel: products.channel, typeCode: cementTypes.code })
      .from(products)
      .innerJoin(grades, eq(products.gradeId, grades.id))
      .innerJoin(cementTypes, eq(grades.typeId, cementTypes.id)),
  ]);

  const cement = new Map(catalogue.map((p) => [p.id, { label: cementLabel(p), tone: cementTone(p.id) }]));
  const labelOf = (productId: string) => cement.get(productId) ?? { label: "Cement", tone: 0 };

  const loaded = allTrucks.filter((t) => t.active && t.bags > 0);
  const inflows = await getVehicleInflowOrigins(loaded.map((t) => t.id));
  const trucks: BoardTruck[] = loaded.map((t) => ({
    id: t.id,
    number: t.number,
    driverName: t.driverName,
    driverPhone: t.driverPhone,
    bags: t.bags,
    loads: (t.products ?? []).map((p) => ({
      productId: p.productId,
      ...labelOf(p.productId),
      bags: p.bags,
      source: resolveDispatchOrigin(
        { createdAt: new Date(), productId: p.productId, fromGodownId: null, fromVehicleId: t.id, godownName: null, vehicleNumber: t.number },
        inflows,
        new Map(),
      ).purchaseSource,
    })),
  }));

  const today = toISTDateKey(new Date());
  const ready = byRequiredBy(rows.filter((r) => r.status !== "placed"));
  const boardOrders: BoardOrder[] = ready
    .map((r) => ({
      id: r.id,
      productId: r.productId,
      ...labelOf(r.productId),
      shop: r.shop,
      place:
        r.deliverTo === "site" && r.siteAddress?.trim()
          ? `Site · ${r.siteAddress.trim()}`
          : [r.shopAddress?.trim(), r.shopPlace?.trim()].filter(Boolean).join(", "),
      left: remainingBags(r.bags, r.sent),
      neededBy: r.requiredBy ? formatDayMonth(r.requiredBy) : null,
      late: isPastRequiredBy(r.requiredBy, today),
      blocked: isBlockedShop(r.creditStatus),
    }))
    .filter((o) => o.left > 0);

  const godowns: BoardGodown[] = places
    .filter((p) => p.kind === "godown" && p.active)
    .map((p) => ({
      key: p.key,
      name: p.name,
      stock: Object.fromEntries(balances.filter((b) => b.placeKey === p.key && b.bags > 0).map((b) => [b.productId, b.bags])),
    }));

  return {
    trucks,
    orders: boardOrders,
    godowns,
    spareTrucks: allTrucks
      .filter((t) => t.active && t.bags <= 0)
      .map((t) => ({ number: t.number, driverName: t.driverName, driverPhone: t.driverPhone })),
    waiting: rows
      .filter((r) => r.status === "placed")
      .map((r) => ({ id: r.id, productId: r.productId, shop: r.shop, bags: r.bags })),
  };
}
