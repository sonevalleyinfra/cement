import { and, desc, eq, ne, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { dispatches, godowns, orders, retailers, stockMovements, user, vehicles } from "@/db/schema";
import { getProducts } from "@/lib/catalogue";
import { parsePurchaseSource } from "@/lib/purchase-rules";
import { cementLabel, cementTone } from "@/lib/send-goods-rules";
import { truckPastLines, type TruckPastLine, type TruckPastRow } from "@/lib/truck-history-rules";
import { getTrucks } from "@/lib/trucks";

export type TruckPage = {
  id: string;
  number: string;
  driverName: string;
  driverPhone: string;
  bags: number;
  loads: { productId: string; label: string; tone: number; bags: number }[];
  /** Where its bags went, newest first (the last 100 of each kind). */
  past: TruckPastLine[];
};

/** Server-only, read-only. One truck: what is on it now and where its bags came from and went. */
export async function getTruckPage(vehicleId: string): Promise<TruckPage | null> {
  const [v] = await db
    .select({ id: vehicles.id, number: vehicles.number, driverName: vehicles.driverName, driverPhone: vehicles.driverPhone })
    .from(vehicles)
    .where(eq(vehicles.id, vehicleId));
  if (!v) return null;

  // A move writes two rows in one save (same moment, same cement, opposite bags): the other row says where.
  const other = alias(stockMovements, "other");
  const otherTruck = alias(vehicles, "other_truck");
  const [catalogue, balances, moves, sent] = await Promise.all([
    getProducts({ activeOnly: false }),
    db
      .select({ productId: stockMovements.productId, bags: sql<number>`coalesce(sum(${stockMovements.bags}), 0)`.mapWith(Number) })
      .from(stockMovements)
      .where(eq(stockMovements.vehicleId, vehicleId))
      .groupBy(stockMovements.productId),
    db
      .select({
        id: stockMovements.id,
        at: stockMovements.createdAt,
        type: stockMovements.type,
        bags: stockMovements.bags,
        reason: stockMovements.reason,
        godown: godowns.name,
        otherTruck: otherTruck.number,
        by: user.name,
      })
      .from(stockMovements)
      .leftJoin(
        other,
        and(
          eq(stockMovements.type, "transfer"),
          eq(other.type, "transfer"),
          eq(other.createdAt, stockMovements.createdAt),
          eq(other.productId, stockMovements.productId),
          sql`${other.bags} = -${stockMovements.bags}`,
          ne(other.id, stockMovements.id),
        ),
      )
      .leftJoin(godowns, eq(other.godownId, godowns.id))
      .leftJoin(otherTruck, eq(other.vehicleId, otherTruck.id))
      .leftJoin(user, eq(stockMovements.actorId, user.id))
      .where(eq(stockMovements.vehicleId, vehicleId))
      .orderBy(desc(stockMovements.createdAt))
      .limit(100),
    db
      .select({
        id: dispatches.id,
        at: dispatches.createdAt,
        bags: dispatches.bags,
        shop: retailers.name,
        godown: godowns.name,
        by: user.name,
      })
      .from(dispatches)
      .leftJoin(orders, eq(dispatches.orderId, orders.id))
      .leftJoin(retailers, eq(orders.retailerId, retailers.id))
      .leftJoin(godowns, eq(dispatches.fromGodownId, godowns.id))
      .leftJoin(user, eq(dispatches.dispatchedBy, user.id))
      .where(or(eq(dispatches.vehicleId, vehicleId), eq(dispatches.fromVehicleId, vehicleId)))
      .orderBy(desc(dispatches.createdAt))
      .limit(100),
  ]);

  const look = new Map(catalogue.map((p) => [p.id, { label: cementLabel(p), tone: cementTone(p.id) }]));
  const loads = balances
    .filter((b) => b.bags > 0)
    .map((b) => ({ productId: b.productId, ...(look.get(b.productId) ?? { label: "Cement", tone: 0 }), bags: b.bags }))
    .sort((a, b) => b.bags - a.bags || a.label.localeCompare(b.label));

  const rows: TruckPastRow[] = [
    ...moves.map((m) => ({
      id: m.id,
      at: m.at,
      type: m.type as TruckPastRow["type"],
      bags: m.bags,
      source: m.type === "purchase" ? parsePurchaseSource(m.reason) : null,
      godown: m.godown,
      otherTruck: m.otherTruck,
      by: m.by,
    })),
    ...sent.map((d) => ({ id: d.id, at: d.at, type: "delivery" as const, bags: d.bags, shop: d.shop, godown: d.godown, by: d.by })),
  ];

  return { ...v, bags: loads.reduce((sum, l) => sum + l.bags, 0), loads, past: truckPastLines(rows) };
}

export type EmptiedTruck = { id: string; number: string; driverName: string; lastUsed: Date | null };

/** Server-only, read-only. Trucks with no bags on them now, the one used last first (at most 200). */
export async function getEmptiedTrucks(): Promise<EmptiedTruck[]> {
  const [trucks, moved, carried] = await Promise.all([
    getTrucks(),
    db
      .select({ id: stockMovements.vehicleId, last: sql<Date>`max(${stockMovements.createdAt})`.mapWith(stockMovements.createdAt) })
      .from(stockMovements)
      .groupBy(stockMovements.vehicleId),
    db
      .select({ id: dispatches.vehicleId, last: sql<Date>`max(${dispatches.createdAt})`.mapWith(dispatches.createdAt) })
      .from(dispatches)
      .groupBy(dispatches.vehicleId),
  ]);
  const last = new Map<string, Date>();
  for (const r of [...moved, ...carried]) {
    if (!r.id || !r.last) continue;
    const now = last.get(r.id);
    if (!now || r.last > now) last.set(r.id, r.last);
  }
  return trucks
    .filter((t) => t.bags <= 0)
    .map((t) => ({ id: t.id, number: t.number, driverName: t.driverName, lastUsed: last.get(t.id) ?? null }))
    .sort((a, b) => (b.lastUsed?.getTime() ?? 0) - (a.lastUsed?.getTime() ?? 0) || a.number.localeCompare(b.number))
    .slice(0, 200);
}
