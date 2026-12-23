"use server";

import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { orders, retailers, user } from "@/db/schema";
import { writeAudit } from "@/lib/audit";
import { isUuid } from "@/lib/ids";
import { getBalance } from "@/lib/ledger";
import { duesFrom } from "@/lib/ledger-rules";
import { ORDER_STATUSES } from "@/lib/order-rules";
import { rolesFor } from "@/lib/permissions";
import { planRepShopChange, type RepShopChange } from "@/lib/rep-shops-rules";
import { movesWithSalesRep } from "@/lib/sales-rep-rules";
import { requireRole } from "@/lib/session";

export type RepShopResult = { ok: true } | { ok: false; error: string };

/**
 * Admin adds a shop to a sales person, or removes it from them (rules in rep-shops-rules.ts).
 * One transaction: the shop row is locked first, then the sales person's row (the same order as
 * saveShop), so two saves cannot interleave and the person cannot be deactivated meanwhile.
 * Adding also moves the shop's unfinished orders to them. Each change writes one activity row.
 */
export async function changeRepShop(repId: string, retailerId: string, change: RepShopChange): Promise<RepShopResult> {
  const { user: me } = await requireRole(...rolesFor("assignSalesRep"));
  if (typeof repId !== "string" || !repId) return { ok: false, error: "Sales person not found." };
  if (!isUuid(retailerId)) return { ok: false, error: "Shop not found." };
  if (change !== "add" && change !== "remove") return { ok: false, error: "Try again." };

  const res = await db.transaction(async (tx): Promise<RepShopResult> => {
    const [shop] = await tx
      .select({ salesRepId: retailers.salesRepId })
      .from(retailers)
      .where(eq(retailers.id, retailerId))
      .for("no key update");
    const [rep] = await tx
      .select({ id: user.id, role: user.role, banned: user.banned, deletedAt: user.deletedAt })
      .from(user)
      .where(eq(user.id, repId))
      .for("share");
    const plan = planRepShopChange(change, repId, shop, rep);
    if (!plan.ok) return plan;
    if (plan.unchanged) return { ok: true };

    const now = new Date();
    await tx.update(retailers).set({ salesRepId: plan.after, updatedAt: now }).where(eq(retailers.id, retailerId));
    const moved =
      plan.movesOrders && plan.after
        ? await tx
            .update(orders)
            .set({ salesRepId: plan.after, updatedAt: now })
            .where(and(eq(orders.retailerId, retailerId), inArray(orders.status, ORDER_STATUSES.filter(movesWithSalesRep))))
            .returning({ id: orders.id })
        : [];
    await writeAudit(tx, {
      actorId: me.id,
      entity: "retailer",
      entityId: retailerId,
      action: "assign_sales_rep",
      details: {
        salesRepId: { before: plan.before, after: plan.after },
        ordersMoved: moved.length,
        // The dues the shop owed at that moment (the new sales person collects them).
        duesPaise: duesFrom(await getBalance(retailerId, tx)),
      },
    });
    return { ok: true };
  });
  if (!res.ok) return res;
  revalidatePath(`/users/${repId}/shops`);
  revalidatePath("/users");
  revalidatePath("/retailers");
  revalidatePath("/orders");
  revalidatePath("/dashboard");
  return { ok: true };
}
