"use server";

import { eq, inArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { dispatches, orders, stockMovements, vehicles } from "@/db/schema";
import { saveOnce } from "@/lib/form-submissions";
import { checkDispatchFields } from "@/lib/dispatch-rules";
import { dispatchInTx } from "@/lib/dispatch-save";
import { isUuid } from "@/lib/ids";
import { rolesFor } from "@/lib/permissions";
import { checkRequestId } from "@/lib/request-rules";
import { requireRole } from "@/lib/session";
import { checkTruckSend, type RestInput } from "@/lib/send-goods-rules";
import { moveBagsInTx } from "@/lib/stock-moves";
import { atPlace, lockPlace, truckByNumber } from "@/lib/stock-places";
import { parsePlaceKey, type PlaceRef } from "@/lib/stock-rules";

export type DispatchResult = { ok: true } | { ok: false; error: string };

/**
 * One truck load: stock out, one ledger debit (bags x the order's rate now), order status,
 * history and notification, all in one transaction. Any logistics person (or admin).
 * The order's sales person is saved on the dispatch, so the sales report keeps it.
 * `requestId` is the sheet's one-time id: a second tap dispatches nothing more (request-rules.ts).
 */
export async function dispatchOrder(input: {
  orderId: string;
  bags: number;
  /** The truck number as typed; trucks are hired, so none are saved. */
  vehicleNumber: string;
  /** Where the bags come from: a place key ("godown:<id>" / "vehicle:<id>"). */
  fromPlace: string | null;
  driverName: string;
  driverPhone: string;
  requestId: string;
}): Promise<DispatchResult> {
  const { user: me } = await requireRole(...rolesFor("dispatch"));
  if (!isUuid(input.orderId)) return { ok: false, error: "Order not found." };
  const request = checkRequestId(input.requestId);
  if (!request.ok) return request;

  const fields = checkDispatchFields({
    vehicleNumber: String(input.vehicleNumber ?? ""),
    fromPlace: typeof input.fromPlace === "string" ? input.fromPlace : null,
    driverName: String(input.driverName ?? ""),
    driverPhone: String(input.driverPhone ?? ""),
  });
  if (!fields.ok) return fields;

  const result = await saveOnce({ id: request.id, kind: "dispatch", actorId: me.id }, (tx) =>
    dispatchInTx(tx, me, { orderId: input.orderId, bags: input.bags, vehicleNumber: input.vehicleNumber }, fields),
  );
  if (!result.ok) return result;
  revalidatePath("/dispatch");
  revalidatePath("/orders");
  revalidatePath(`/orders/${input.orderId}`);
  revalidatePath("/notifications");
  return { ok: true };
}

/**
 * One loaded truck, sent in one go: bags to one or several shops (one dispatch per order, exactly
 * like `dispatchOrder`), and the bags left either stay on the truck or move to a godown or another
 * truck. All in one transaction: everything is saved or nothing. Any logistics person (or admin).
 * Rules in send-goods-rules.ts (`checkTruckSend`); each drop is checked again by `planDispatch`.
 */
export async function sendTruck(input: {
  vehicleId: string;
  drops: { orderId: string; bags: number }[];
  rest: RestInput;
  /** The driver as shown on the screen (the truck's last known driver). */
  driverName: string;
  driverPhone: string;
  requestId: string;
}): Promise<DispatchResult> {
  const { user: me } = await requireRole(...rolesFor("dispatch"));
  const request = checkRequestId(input.requestId);
  if (!request.ok) return request;
  if (!isUuid(input.vehicleId)) return { ok: false, error: "Truck not found." };
  const asked = Array.isArray(input.drops) ? input.drops.slice(0, 50) : [];
  const drops = asked.map((d) => ({ orderId: String(d?.orderId ?? ""), bags: Number(d?.bags) }));
  if (drops.some((d) => !isUuid(d.orderId))) return { ok: false, error: "Order not found." };
  const restInput: RestInput =
    input.rest?.kind === "godown"
      ? { kind: "godown", placeKey: String(input.rest.placeKey ?? "") }
      : input.rest?.kind === "truck"
        ? {
            kind: "truck",
            number: String(input.rest.number ?? ""),
            driverName: String(input.rest.driverName ?? ""),
            driverPhone: String(input.rest.driverPhone ?? ""),
          }
        : { kind: "stay" };
  const from: PlaceRef = { kind: "vehicle", id: input.vehicleId };

  const result = await saveOnce({ id: request.id, kind: "dispatch", actorId: me.id }, async (tx) => {
    const [truck] = await tx
      .select({ number: vehicles.number, driverName: vehicles.driverName, driverPhone: vehicles.driverPhone })
      .from(vehicles)
      .where(eq(vehicles.id, input.vehicleId));
    if (!truck) return { ok: false, error: "Truck not found." };
    // Nobody else takes the same bags while this is saved.
    const place = await lockPlace(tx, from);
    if (!place.ok) return { ok: false, error: "This truck is switched off." };

    const loads = await tx
      .select({ productId: stockMovements.productId, bags: sql<number>`coalesce(sum(${stockMovements.bags}), 0)`.mapWith(Number) })
      .from(stockMovements)
      .where(atPlace(from))
      .groupBy(stockMovements.productId);
    const ids = drops.map((d) => d.orderId);
    const open = ids.length
      ? await tx
          .select({
            id: orders.id,
            productId: orders.productId,
            bags: orders.bags,
            sent: sql<number>`coalesce((select sum(${dispatches.bags}) from ${dispatches} where ${dispatches.orderId} = ${orders.id}), 0)`.mapWith(Number),
          })
          .from(orders)
          .where(inArray(orders.id, ids))
      : [];
    const plan = checkTruckSend({
      loads,
      orders: open.map((o) => ({ id: o.id, productId: o.productId, left: Math.max(o.bags - o.sent, 0) })),
      drops,
      rest: restInput,
      truckNumber: truck.number,
    });
    if (!plan.ok) return plan;

    let resultId: string | null = null;
    if (plan.drops.length > 0) {
      const fields = checkDispatchFields({
        vehicleNumber: truck.number,
        fromPlace: `vehicle:${input.vehicleId}`,
        driverName: String(input.driverName ?? "").trim() || truck.driverName,
        driverPhone: String(input.driverPhone ?? "").trim() || truck.driverPhone,
      });
      if (!fields.ok) return fields;
      for (const drop of plan.drops) {
        const saved = await dispatchInTx(tx, me, { orderId: drop.orderId, bags: drop.bags, vehicleNumber: truck.number }, fields);
        if (!saved.ok) return saved;
        resultId ??= saved.resultId;
      }
    }

    if (plan.rest.kind !== "stay") {
      let to: PlaceRef | null;
      let truckNumber: string | undefined;
      if (plan.rest.kind === "godown") {
        to = parsePlaceKey(plan.rest.placeKey);
      } else {
        truckNumber = plan.rest.truck.number;
        const id = await truckByNumber(tx, truckNumber, me.id, {
          name: plan.rest.truck.driverName,
          phone: plan.rest.truck.driverPhone,
        });
        to = { kind: "vehicle", id };
      }
      if (!to) return { ok: false, error: "Pick a godown." };
      for (const left of plan.leftover) {
        const moved = await moveBagsInTx(tx, me.id, {
          productId: left.productId,
          from,
          to,
          bags: left.bags,
          note: `From truck ${truck.number}`,
          truckNumber,
        });
        if (!moved.ok) return moved;
        resultId ??= moved.resultId;
      }
    }
    return resultId ? { ok: true, resultId } : { ok: false, error: "Pick a shop." };
  });
  if (!result.ok) return result;
  revalidatePath("/dispatch");
  revalidatePath("/orders");
  for (const d of drops) revalidatePath(`/orders/${d.orderId}`);
  revalidatePath("/stock");
  revalidatePath("/trucks");
  revalidatePath("/dashboard");
  revalidatePath("/notifications");
  return { ok: true };
}
