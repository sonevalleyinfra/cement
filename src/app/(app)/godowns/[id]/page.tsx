import { eq, sql } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { buttonVariants } from "@/components/ui/button";
import { db } from "@/db";
import { godowns, products, stockMovements } from "@/db/schema";
import { can, rolesFor } from "@/lib/permissions";
import { requireRole } from "@/lib/session";
import { godownCements } from "@/lib/shop-row-rules";
import { cn } from "@/lib/utils";
import { bagsText, formatCount } from "@/lib/words";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One godown: its bags, cement by cement (most first), and the button to unload a truck here. */
export default async function GodownPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireRole(...rolesFor("viewStock"));
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const [[godown], stock] = await Promise.all([
    db.select({ id: godowns.id, name: godowns.name, address: godowns.address, active: godowns.active }).from(godowns).where(eq(godowns.id, id)),
    db
      .select({ id: stockMovements.productId, name: products.name, bags: sql<number>`coalesce(sum(${stockMovements.bags}), 0)`.mapWith(Number) })
      .from(stockMovements)
      .innerJoin(products, eq(stockMovements.productId, products.id))
      .where(eq(stockMovements.godownId, id))
      .groupBy(stockMovements.productId, products.name),
  ]);
  if (!godown) notFound();
  const cements = godownCements(stock);
  const total = cements.reduce((n, c) => n + c.bags, 0);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={godown.name} back="/godowns" />
      <div className="flex flex-col gap-1 rounded-2xl bg-card p-4 shadow-card ring-1 ring-foreground/6">
        <span className="tabular text-2xl font-bold">{bagsText(total)}</span>
        <span className="text-sm text-muted-foreground">{[godown.address, godown.active ? "" : "Turned off"].filter(Boolean).join(" · ") || "In this godown now"}</span>
      </div>
      {godown.active && can(session.user.role, "manageStock") && (
        <Link href={`/stock/transfer?to=godown:${godown.id}`} className={cn(buttonVariants({ size: "lg" }), "w-full")}>
          Unload truck here
        </Link>
      )}
      {cements.length === 0 ? (
        <EmptyState title="Empty" />
      ) : (
        <ul className="flex flex-col divide-y divide-foreground/8 overflow-hidden rounded-2xl bg-card shadow-card ring-1 ring-foreground/6">
          {cements.map((c) => (
            <li key={c.id} className="flex min-h-12 items-center justify-between gap-3 px-4 py-2">
              <span className="min-w-0 text-base [overflow-wrap:anywhere]">{c.name}</span>
              <span className="tabular shrink-0 text-base font-bold">{formatCount(c.bags)}</span>
            </li>
          ))}
        </ul>
      )}
      {can(session.user.role, "manageStock") && (
        <Link href={`/godowns?edit=${godown.id}`} className="flex h-12 items-center justify-center text-sm font-semibold text-primary">
          Change name or turn off
        </Link>
      )}
    </div>
  );
}
