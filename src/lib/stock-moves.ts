import { and, eq } from "drizzle-orm";
import { products, stockMovements } from "@/db/schema";
import { writeAudit } from "@/lib/audit";
import { notifyTransfer } from "@/lib/notify";
import { atPlace, lockPlace, type Tx } from "@/lib/stock-places";
import { placeColumns, placeKey, transferMovements, type Movement, type PlaceRef, type StockKey } from "@/lib/stock-rules";

/**
 * Server-only. Moves bags of one product between two places inside an open transaction
 * (truck to godown, godown to truck, truck to truck): two stock rows, the activity log and a notification.
 * Used by the move-stock form and by a truck send that unloads what is left.
 * The caller checks who is asking; this locks both places and checks the stock again.
 */
export async function moveBagsInTx(
  tx: Tx,
  actorId: string,
  input: { productId: string; from: PlaceRef; to: PlaceRef; bags: number; note?: string; truckNumber?: string },
): Promise<{ ok: true; resultId: string } | { ok: false; error: string }> {
  const { from, to } = input;
  const note = input.note ?? "";
  if (placeKey(from) === placeKey(to)) return { ok: false, error: "Pick two different places." };
  // Lock both places in a fixed order (sorted keys) so two moves cannot wait on each other.
  // The names (truck number, godown name) go in the notification people read.
  const names = new Map<string, string>();
  for (const place of [from, to].sort((a, b) => placeKey(a).localeCompare(placeKey(b)))) {
    const locked = await lockPlace(tx, place);
    if (!locked.ok) return { ok: false, error: "Pick two active places." };
    names.set(placeKey(place), locked.name);
  }
  const [product] = await tx.select().from(products).where(eq(products.id, input.productId)).for("share");
  if (!product || !product.active) return { ok: false, error: "Pick an active product." };
  const fromKey: StockKey = { productId: input.productId, placeKey: placeKey(from) };
  // Only the rows for this exact product + place, as plain movements for the rules.
  const rows = await tx
    .select({ type: stockMovements.type, bags: stockMovements.bags })
    .from(stockMovements)
    .where(and(eq(stockMovements.productId, input.productId), atPlace(from)));
  const now: Movement[] = rows.map((r) => ({ ...fromKey, type: r.type as Movement["type"], bags: r.bags }));
  const plan = transferMovements(now, fromKey, placeKey(to), input.bags, note);
  if (!plan.ok) return plan;
  const [out] = await tx
    .insert(stockMovements)
    .values(
      plan.movements.map((m) => ({
        productId: m.productId,
        ...placeColumns(m.placeKey),
        type: m.type,
        bags: m.bags,
        orderId: m.orderId ?? null,
        reason: m.reason ?? "",
        reasonCode: m.reasonCode ?? null,
        actorId,
      })),
    )
    .returning({ id: stockMovements.id });
  await writeAudit(tx, {
    actorId,
    entity: "stock",
    entityId: out.id,
    action: "transfer",
    details: {
      productId: input.productId,
      bags: input.bags,
      from: fromKey.placeKey,
      to: placeKey(to),
      ...(input.truckNumber ? { truck: input.truckNumber } : {}),
      ...(note ? { reason: note } : {}),
    },
  });
  await notifyTransfer(tx, {
    bags: input.bags,
    productName: product.name,
    fromName: names.get(fromKey.placeKey) ?? "truck",
    toName: names.get(placeKey(to)) ?? "godown",
    actorId,
  });
  return { ok: true, resultId: out.id };
}
