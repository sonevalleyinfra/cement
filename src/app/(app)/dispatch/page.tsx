import { Building2, CircleCheck, Truck } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { isUuid } from "@/lib/ids";
import { backFor } from "@/lib/nav-rules";
import { rolesFor } from "@/lib/permissions";
import { getSendBoard } from "@/lib/send-goods";
import { cementPlace, needText, ordersForTruck, totalBags } from "@/lib/send-goods-rules";
import { requireRole } from "@/lib/session";
import { cn } from "@/lib/utils";
import { cleanTruckLabel } from "@/lib/vehicle-rules";
import { bagsText } from "@/lib/words";
import { BigBags, CementTag } from "@/components/app/cement-tag";

const CARD = "flex flex-col gap-2 rounded-2xl bg-card p-4 shadow-sm ring-1 ring-foreground/5 transition-transform duration-150 ease-out active:scale-[0.99]";

/** Send goods: loaded trucks first (most go straight to shops), then the orders ready to send. */
export default async function SendGoodsPage({
  searchParams,
}: {
  searchParams?: Promise<{ orderId?: string; truck?: string; vehicle?: string; sent?: string; shops?: string; moved?: string }>;
}) {
  const { user } = await requireRole(...rolesFor("dispatch"));
  const sp = searchParams ? await searchParams : {};
  const board = await getSendBoard();

  // Old links: an order, or a truck by its number.
  if (sp.orderId && isUuid(sp.orderId)) redirect(`/dispatch/order/${sp.orderId}`);
  const asked = cleanTruckLabel(sp.truck || sp.vehicle);
  if (asked) {
    const truck = board.trucks.find((t) => cleanTruckLabel(t.number) === asked);
    if (truck) redirect(`/dispatch/truck/${truck.id}`);
  }

  const sent = Number(sp.sent);
  const shops = Number(sp.shops);
  const moved = Number(sp.moved);
  const done = [
    Number.isInteger(sent) && sent > 0 ? `Sent ${bagsText(sent)}${shops > 1 ? ` to ${shops} shops` : ""}` : "",
    Number.isInteger(moved) && moved > 0 ? `Moved ${bagsText(moved)}` : "",
  ]
    .filter(Boolean)
    .join(" · ");

  const onTrucks = new Map<string, number>();
  for (const t of board.trucks) for (const l of t.loads) onTrucks.set(l.productId, (onTrucks.get(l.productId) ?? 0) + l.bags);
  const inGodowns = new Map<string, number>();
  for (const g of board.godowns) for (const [id, bags] of Object.entries(g.stock)) inGodowns.set(id, (inGodowns.get(id) ?? 0) + bags);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Send goods" back={backFor(user.role, "/dispatch")} />
      {done && (
        <p role="status" className="flex items-center gap-2 rounded-xl bg-good-soft px-3 py-2 text-sm font-semibold text-good-foreground">
          <CircleCheck aria-hidden className="size-4 shrink-0" />
          {done}
        </p>
      )}

      {board.trucks.length > 0 && (
        <section className="flex flex-col gap-2.5">
          <Caption left={`Loaded trucks · ${board.trucks.length}`} right={bagsText(totalBags(board.trucks))} />
          {board.trucks.map((t) => {
            const need = ordersForTruck(t.loads, board.orders).length;
            return (
              <Link key={t.id} href={`/dispatch/truck/${t.id}`} className={CARD}>
                <div className="flex items-center justify-between gap-3">
                  <span className="flex min-w-0 items-center gap-2 text-base font-bold">
                    <Truck aria-hidden className="size-5 shrink-0 text-muted-foreground" />
                    <span className="truncate">{t.number}</span>
                  </span>
                  <BigBags bags={t.bags} />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {t.loads.map((l) => (
                    <CementTag key={l.productId} label={l.label} tone={l.tone} bags={t.loads.length > 1 ? l.bags : undefined} />
                  ))}
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className={cn("text-sm font-medium", need > 0 ? "text-good-foreground" : "text-muted-foreground")}>{needText(need)}</span>
                  <span className="rounded-lg bg-primary/10 px-3 py-1 text-sm font-semibold text-primary">{need > 0 ? "Send" : "Unload"}</span>
                </div>
              </Link>
            );
          })}
        </section>
      )}

      <section className="flex flex-col gap-2.5">
        {board.orders.length > 0 && <Caption left={`Orders to send · ${board.orders.length}`} right={bagsText(board.orders.reduce((s, o) => s + o.left, 0))} />}
        {board.orders.length === 0 ? (
          <EmptyState title="No orders to send" icon={Truck} tone="blue" />
        ) : (
          board.orders.map((o) => {
            const where = cementPlace(o.left, onTrucks.get(o.productId) ?? 0, inGodowns.get(o.productId) ?? 0);
            const Icon = where.where === "godown" ? Building2 : Truck;
            return (
              <Link key={o.id} href={`/dispatch/order/${o.id}`} className={CARD}>
                <div className="flex items-center justify-between gap-3">
                  <span className="min-w-0 truncate text-base font-bold">{o.shop}</span>
                  <BigBags bags={o.left} />
                </div>
                <div>
                  <CementTag label={o.label} tone={o.tone} />
                </div>
                <div className="flex items-start justify-between gap-3 text-sm">
                  <span className={cn("min-w-0 [overflow-wrap:anywhere]", o.late ? "font-medium text-risk-foreground" : "text-muted-foreground")}>
                    {[o.place, o.neededBy ? `needed ${o.neededBy}` : ""].filter(Boolean).join(" · ")}
                  </span>
                  <span
                    className={cn(
                      "flex shrink-0 items-center gap-1 font-medium",
                      where.where === "none" ? "text-risk-foreground" : "text-muted-foreground",
                    )}
                  >
                    {where.where !== "none" && <Icon aria-hidden className="size-4" />}
                    {where.text}
                  </span>
                </div>
                {o.blocked && <p className="text-sm font-medium text-risk-foreground">Shop is blocked · owner will be told</p>}
              </Link>
            );
          })
        )}
      </section>
    </div>
  );
}

function Caption({ left, right }: { left: string; right: string }) {
  return (
    <div className="flex items-baseline justify-between px-1 text-xs font-semibold text-muted-foreground">
      <h2>{left}</h2>
      <span className="tabular">{right}</span>
    </div>
  );
}
