import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { stockMovements } from "@/db/schema";
import { getProducts } from "@/lib/catalogue";
import { purchaseDefaults } from "@/lib/purchase-form-rules";
import { cementLabel, cementTone } from "@/lib/send-goods-rules";
import { getTrucks } from "@/lib/trucks";

export type PurchaseCement = {
  id: string;
  label: string;
  tone: number;
  brandId: string;
  channel: string;
  typeId: string;
  gradeId: string;
};

/** Everything the New purchase screen shows: cements, trucks, and what was used last time. */
export async function getPurchaseForm() {
  const [products, allTrucks, past] = await Promise.all([
    getProducts({ activeOnly: true }),
    getTrucks(),
    db
      .select({ productId: stockMovements.productId, unitCostPaise: stockMovements.unitCostPaise, reason: stockMovements.reason })
      .from(stockMovements)
      .where(eq(stockMovements.type, "purchase"))
      .orderBy(desc(stockMovements.createdAt))
      .limit(200),
  ]);
  const cements: PurchaseCement[] = products.map((p) => ({
    id: p.id,
    label: cementLabel(p),
    tone: cementTone(p.id),
    brandId: p.brandId,
    channel: p.channel,
    typeId: p.typeId,
    gradeId: p.gradeId,
  }));
  // Every switched-on truck: an empty one can take the purchase, a loaded one must be emptied first.
  const trucks = allTrucks
    .filter((t) => t.active)
    .map((t) => ({ number: t.number, driverName: t.driverName, driverPhone: t.driverPhone, bags: t.bags }));
  return { cements, trucks, defaults: purchaseDefaults(past) };
}
