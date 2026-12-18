import { and, desc, eq, sql } from "drizzle-orm";
import { dispatches, orderEvents, orders, purchases, retailers, stockMovements } from "@/db/schema";
import { writeAudit } from "@/lib/audit";
import { isBlockedShop, planDispatch } from "@/lib/dispatch-rules";
import { postEntry } from "@/lib/ledger";
import { dispatchEntry } from "@/lib/ledger-rules";
import { notify, notifyBlockedDispatch, notifyDispatchAlert } from "@/lib/notify";
import { atPlace, lockPlace, truckByNumber, type Tx } from "@/lib/stock-places";
import { placeColumns, placeKey, type PlaceRef } from "@/lib/stock-rules";
import { generateTrackingId } from "@/lib/tracking-id";

/** The checked form fields of one dispatch (see `checkDispatchFields`). */
export type DispatchFields = { from: PlaceRef; vehicleNumber: string; driverName: string; driverPhone: string };

/**
 * Server-only. Saves one dispatch inside an open transaction: stock out, one ledger debit
 * (bags x the order's rate now), order status, history, activity log and notifications.
 * Used for one order (`dispatchOrder`) and for a truck going to several shops (`sendTruck`).
 * The caller checks who is asking; this checks the order, its rate and the stock again.
 */
export async function dispatchInTx(
  tx: Tx,
  me: { id: string; name: string },
  input: { orderId: string; bags: number; vehicleNumber: string },
  fields: DispatchFields,
): Promise<{ ok: true; resultId: string } | { ok: false; error: string }> {
  // Lock the order (its rate cannot change meanwhile) and the stock place (nobody else takes the same bags).
  const [order] = await tx.select().from(orders).where(eq(orders.id, input.orderId)).for("no key update");
  if (!order) return { ok: false, error: "Order not found." };
  const place = await lockPlace(tx, fields.from);
  if (!place.ok) return { ok: false, error: "Pick an active stock place." };

  const [sent] = await tx
    .select({ bags: sql<number>`coalesce(sum(${dispatches.bags}), 0)`.mapWith(Number) })
    .from(dispatches)
    .where(eq(dispatches.orderId, order.id));
  const [stock] = await tx
    .select({ bags: sql<number>`coalesce(sum(${stockMovements.bags}), 0)`.mapWith(Number) })
    .from(stockMovements)
    .where(and(eq(stockMovements.productId, order.productId), atPlace(fields.from)));

  const plan = planDispatch({
    status: order.status,
    orderedBags: order.bags,
    alreadyDispatchedBags: sent?.bags ?? 0,
    bags: input.bags,
    ratePaise: order.ratePaise,
    stockBalance: stock?.bags ?? 0,
  });
  if (!plan.ok) return plan;
  const debit = dispatchEntry(order, input.bags, plan.ratePaise);
  if (!debit.ok) return debit;
  // A blocked shop still gets its bags, but it is logged and people are told (see below).
  const [shop] = await tx
    .select({ name: retailers.name, creditStatus: retailers.creditStatus })
    .from(retailers)
    .where(eq(retailers.id, order.retailerId));
  const shopBlocked = isBlockedShop(shop?.creditStatus);

  // The truck is found (or made) by its number; keeps the driver on both vehicle and dispatch.
  const vehicleId = await truckByNumber(tx, fields.vehicleNumber, me.id, {
    name: fields.driverName,
    phone: fields.driverPhone,
  });
  const load = `${input.bags} bags in ${fields.vehicleNumber}`;
  const source = placeColumns(placeKey(fields.from));
  let trackingId: string | null = null;
  if (source.vehicleId) {
    const [activePurchase] = await tx
      .select({ trackingId: purchases.trackingId })
      .from(purchases)
      .innerJoin(stockMovements, eq(purchases.stockMovementId, stockMovements.id))
      .where(
        and(
          eq(stockMovements.vehicleId, source.vehicleId),
          eq(stockMovements.productId, order.productId),
          eq(stockMovements.type, "purchase"),
        ),
      )
      .orderBy(desc(stockMovements.createdAt), desc(stockMovements.id))
      .limit(1);
    trackingId = activePurchase?.trackingId ?? null;
  }
  if (!trackingId) trackingId = generateTrackingId("DSP");
  const [sentRow] = await tx.insert(dispatches).values({
    orderId: order.id,
    trackingId,
    bags: input.bags,
    vehicleId,
    driverName: fields.driverName,
    driverPhone: fields.driverPhone,
    fromGodownId: source.godownId,
    fromVehicleId: source.vehicleId,
    ratePaise: plan.ratePaise,
    salesRepId: order.salesRepId,
    dispatchedBy: me.id,
  }).returning({ id: dispatches.id });
  await tx.insert(stockMovements).values({
    productId: order.productId,
    ...source,
    type: "dispatch",
    bags: -input.bags,
    orderId: order.id,
    reason: `Truck ${fields.vehicleNumber}`,
    actorId: me.id,
  });
  await postEntry(tx, debit.entry, me.id, load);
  await writeAudit(tx, {
    actorId: me.id,
    entity: "dispatch",
    entityId: sentRow.id,
    action: "create",
    details: {
      orderId: order.id,
      trackingId,
      retailerId: order.retailerId,
      productId: order.productId,
      bags: input.bags,
      ratePaise: plan.ratePaise,
      amountPaise: debit.entry.amountPaise,
      from: placeKey(fields.from),
      truck: fields.vehicleNumber,
      ...(shopBlocked ? { shopBlocked: true } : {}),
    },
  });
  await tx.insert(orderEvents).values({
    orderId: order.id,
    fromStatus: order.status,
    toStatus: plan.newStatus,
    actorId: me.id,
    reason: load,
  });
  await tx.update(orders).set({ status: plan.newStatus, updatedAt: new Date() }).where(eq(orders.id, order.id));
  await notify(tx, order.id, "dispatched", me.id, input.bags);
  await notifyDispatchAlert(tx, {
    orderId: order.id,
    bags: input.bags,
    vehicleNumber: input.vehicleNumber,
    actorId: me.id,
  });
  if (shopBlocked) {
    await notifyBlockedDispatch(tx, {
      orderId: order.id,
      retailerName: shop?.name ?? "",
      bags: input.bags,
      actorName: me.name,
      salesRepId: order.salesRepId,
      actorId: me.id,
    });
  }
  return { ok: true, resultId: sentRow.id };
}
